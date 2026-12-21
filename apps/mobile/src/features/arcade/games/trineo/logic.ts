/**
 * "Trineo Loco": one-touch sled physics over endless snowy hills. Pure TS, deterministic, no React.
 *
 * World units, y grows DOWN. The view is W × H; Pandi is drawn at screen x PANDI_SX and the camera
 * follows. The hills are a sum of sines derived from the seed (`makeTerrain` / `groundY`), so they are
 * infinite and the same seed always gives the same mountain. Everything placed on the hills (rocks,
 * snowmen, pines, snowflakes, ice, flags) is generated per chunk of CH units from the seed too
 * (`chunkContent`), so `step` needs no RNG at all.
 *
 * Controls: `holding` = finger down / Space.
 * - On the ground, holding makes Pandi heavier: faster on downhills, slower on uphills, and he sticks to
 *   the snow over the crests. Releasing on an uphill lets the speed throw him into the air.
 * - In the air, a quick tap (< TAP_T) starts a flip; holding longer dives down faster.
 * - Landing with the velocity parallel to the slope is an "aterrizaje perfecto" (speed boost);
 *   landing in the middle of a flip is a bad landing (slows down).
 * A friendly snowstorm follows from behind; passing a checkpoint flag pushes it back.
 */
import { Rng } from '../../rng';
import type { Difficulty } from '../../types';

export const W = 160;
export const H = 90;
/** Screen x where Pandi rides. */
export const PANDI_SX = 46;
/** Chunk width (content generation + rendering). */
export const CH = 160;
/** Average downhill trend of the mountain (dy/dx). */
export const TREND = 0.09;
/** World units per "day phase" step (sky colors), see `skyPhase`. */
export const DAY_UNITS = 2500;

export const G = 150;
/** Gravity in the air (a bit floaty so big jumps can clear a valley). */
export const G_AIR = 105;
const HOLD_G = 2.4;
const DIVE_G = 2.1;
const DRAG = 0.0008;
const FRIC = 3;
export const MINV = 16;
export const MAXV = 280;
const ICE_ACC = 45;
export const TAP_T = 0.2;
const FLIP_T = 0.5;
export const PERFECT_ANG = 0.42;
/** Landing errors above this (rad, sled rotation vs slope) are bad landings. */
const BAD_ANG = 0.75;
/** Shorter hops land silently (no "perfect" spam over little bumps). */
const MIN_AIR = 0.3;
const BIG_AIR = 38;
const TAU = Math.PI * 2;

/** 0 rock, 1 snowman, 2 pine. */
export const OBS = [
  { w: 10, h: 6 },
  { w: 8, h: 12 },
  { w: 8, h: 16 },
] as const;

export const DIFF = {
  facil: { storm: 30, ramp: 0.12, stormMax: 70, gap: 170, maxGap: 320, bonus: 4.5, check: 800, obst: 0.18 },
  normal: { storm: 40, ramp: 0.18, stormMax: 92, gap: 145, maxGap: 280, bonus: 3.5, check: 1000, obst: 0.38 },
  dificil: { storm: 50, ramp: 0.26, stormMax: 112, gap: 120, maxGap: 240, bonus: 3, check: 1200, obst: 0.6 },
} as const;

/* ───────────────────────── terrain ───────────────────────── */

export interface Terrain {
  p1: number;
  p2: number;
  p3: number;
  p4: number;
  k1: number;
  k2: number;
  k3: number;
}

export function makeTerrain(seed: number): Terrain {
  const r = new Rng((seed ^ 0x5f3759df) | 0);
  return {
    p1: r.next() * TAU,
    p2: r.next() * TAU,
    p3: r.next() * TAU,
    p4: r.next() * TAU,
    k1: TAU / r.range(135, 165),
    k2: TAU / r.range(380, 460),
    k3: TAU / r.range(62, 76),
  };
}

/** Ground height (y down) at world x. Hills grow a bit as you go. */
export function groundY(t: Terrain, x: number): number {
  const grow = 1 + 0.45 * Math.min(1, Math.max(0, x) / 5000);
  const mod = 1 + 0.25 * Math.sin(x * 0.0017 + t.p4);
  return 60 + x * TREND + grow * mod * 15 * Math.sin(t.k1 * x + t.p1) + grow * 9 * Math.sin(t.k2 * x + t.p2) + 0.8 * Math.sin(t.k3 * x + t.p3);
}

/** dy/dx (positive = downhill to the right). */
export function slopeAt(t: Terrain, x: number): number {
  return (groundY(t, x + 0.5) - groundY(t, x - 0.5)) / 1;
}

function curveAt(t: Terrain, x: number): number {
  return groundY(t, x + 1) - 2 * groundY(t, x) + groundY(t, x - 1);
}

/** Hilltops (local minima of y with some prominence) in [x0, x1). */
export function crestsIn(t: Terrain, x0: number, x1: number): number[] {
  const out: number[] = [];
  const a = Math.floor(x0 / 2) * 2;
  for (let x = a; x < x1; x += 2) {
    if (x < x0) continue;
    if (slopeAt(t, x - 1) < 0 && slopeAt(t, x + 1) >= 0) {
      const y = groundY(t, x);
      if (y < groundY(t, x - 26) - 2 && y < groundY(t, x + 26) - 2) out.push(x);
    }
  }
  return out;
}

function nextCrest(t: Terrain, x: number): number {
  for (let k = x + 30; k < x + 700; k += 2) {
    if (slopeAt(t, k - 1) < 0 && slopeAt(t, k + 1) >= 0) {
      const y = groundY(t, k);
      if (y < groundY(t, k - 26) - 2 && y < groundY(t, k + 26) - 2) return k;
    }
  }
  return x + 160;
}

/** Start just after the first hilltop so the run begins going downhill. */
export function startOf(t: Terrain): number {
  const c = crestsIn(t, 0, 400);
  return (c[0] ?? 0) + 3;
}

/* ───────────────────────── chunk content ───────────────────────── */

export interface Obstacle {
  id: number;
  kind: 0 | 1 | 2;
  x: number;
  y: number;
}
export interface Pick {
  id: number;
  gold: boolean;
  x: number;
  y: number;
}
export interface Ice {
  x0: number;
  x1: number;
}
export interface Flag {
  n: number;
  x: number;
  y: number;
}
export interface Chunk {
  c: number;
  obstacles: Obstacle[];
  picks: Pick[];
  ice: Ice[];
  flags: Flag[];
}

const cache = new Map<string, Chunk>();

/** Everything placed in chunk `c` (deterministic from seed + difficulty). Cached. */
export function chunkContent(seed: number, difficulty: Difficulty, c: number, t: Terrain = makeTerrain(seed)): Chunk {
  const key = `${seed}|${difficulty}|${c}`;
  const hit = cache.get(key);
  if (hit) return hit;
  const d = DIFF[difficulty];
  const start = startOf(t);
  const x0 = c * CH;
  const x1 = x0 + CH;
  const r = new Rng((seed ^ Math.imul(c + 7, 0x9e3779b1)) | 0);
  const flags: Flag[] = [];
  const firstN = Math.max(1, Math.ceil((x0 - start) / d.check));
  for (let n = firstN; start + n * d.check < x1; n++) {
    const fx = start + n * d.check;
    if (fx >= x0) flags.push({ n, x: fx, y: groundY(t, fx) });
  }
  const obstacles: Obstacle[] = [];
  const picks: Pick[] = [];
  const ice: Ice[] = [];
  let oi = 0;
  let pi = 0;
  for (const cx of crestsIn(t, x0, x1)) {
    const nx = nextCrest(t, cx);
    const span = nx - cx;
    const nearFlag = flags.some((f) => Math.abs(f.x - cx) < 40);
    // obstacle right at the hilltop: you clear it by taking off before (enough speed!)
    if (cx > start + 350 && !nearFlag && r.next() < d.obst) {
      const k = r.next();
      const kind: 0 | 1 | 2 = k < 0.36 ? 0 : k < 0.76 ? 1 : 2;
      const ox = cx + r.range(-2, 5);
      obstacles.push({ id: c * 64 + oi++, kind, x: ox, y: groundY(t, ox) });
    }
    // an arc of snowflakes over the valley (where a good jump flies)
    if (r.next() < 0.68) {
      const n = 4 + r.int(3);
      const ya = groundY(t, cx);
      const yb = groundY(t, nx);
      for (let i = 0; i < n; i++) {
        const f = 0.18 + (0.6 * i) / (n - 1);
        const px = cx + span * f;
        const py = ya + (yb - ya) * f - 9 - 18 * Math.sin(Math.PI * f);
        picks.push({ id: c * 64 + 32 + pi++, gold: false, x: px, y: Math.min(py, groundY(t, px) - 8) });
      }
      if (r.next() < 0.28) {
        const px = cx + span * 0.5;
        picks.push({ id: c * 64 + 32 + pi++, gold: true, x: px, y: (ya + yb) / 2 - 42 });
      }
    }
    // ice on the downhill side
    if (cx > start + 150 && r.next() < 0.3) ice.push({ x0: cx + span * 0.12, x1: cx + span * 0.42 });
  }
  const out = { c, obstacles, picks, ice, flags };
  cache.set(key, out);
  if (cache.size > 48) cache.delete(cache.keys().next().value as string);
  return out;
}

/* ───────────────────────── state ───────────────────────── */

export type SledEventType = 'launch' | 'land' | 'perfect' | 'flip' | 'flipStart' | 'bad' | 'star' | 'gold' | 'checkpoint' | 'crash' | 'ice' | 'bigair' | 'near' | 'over';
export interface SledEvent {
  type: SledEventType;
  x: number;
  y: number;
  value?: number;
}

export interface SledState {
  seed: number;
  difficulty: Difficulty;
  terrain: Terrain;
  start: number;
  t: number;
  x: number;
  y: number;
  /** Speed along the slope while on the ground. */
  v: number;
  vx: number;
  vy: number;
  onGround: boolean;
  /** Sled angle (rad, clockwise) without the flip rotation. */
  ang: number;
  hold: boolean;
  pressT: number;
  flipRot: number;
  flipTarget: number;
  air: number;
  bigAir: boolean;
  invuln: number;
  onIce: boolean;
  stormX: number;
  near: boolean;
  checks: number;
  score: number;
  flakes: number;
  golds: number;
  flips: number;
  perfects: number;
  streak: number;
  crashes: number;
  /** Ids of picked snowflakes and smashed obstacles. */
  gone: number[];
  events: SledEvent[];
  over: boolean;
}

export function initSled(seed: number, difficulty: Difficulty): SledState {
  const terrain = makeTerrain(seed);
  const start = startOf(terrain);
  const d = DIFF[difficulty];
  return {
    seed,
    difficulty,
    terrain,
    start,
    t: 0,
    x: start,
    y: groundY(terrain, start),
    v: 45,
    vx: 0,
    vy: 0,
    onGround: true,
    ang: Math.atan(slopeAt(terrain, start)),
    hold: false,
    pressT: 0,
    flipRot: 0,
    flipTarget: 0,
    air: 0,
    bigAir: false,
    invuln: 0,
    onIce: false,
    stormX: start - d.gap,
    near: false,
    checks: 0,
    score: 0,
    flakes: 0,
    golds: 0,
    flips: 0,
    perfects: 0,
    streak: 0,
    crashes: 0,
    gone: [],
    events: [],
    over: false,
  };
}

export const stormSpeed = (s: SledState) => {
  const d = DIFF[s.difficulty];
  return Math.min(d.stormMax, d.storm + d.ramp * s.t);
};
/** Distance between Pandi and the storm front. */
export const stormGap = (s: SledState) => s.x - s.stormX;
export const meters = (s: SledState) => Math.max(0, Math.floor((s.x - s.start) / 10));
export const finalScore = (s: SledState) => Math.floor(s.score);
/** Horizontal speed (for effects). */
export const speedOf = (s: SledState) => (s.onGround ? s.v * Math.cos(Math.atan(slopeAt(s.terrain, s.x))) : s.vx);
/** Sky phase 0..6 (0 day, 1 golden, 1.7 sunset, 2.3 dusk, 2.8–4.6 night, 5.3 dawn, 6 = day again). */
export const skyPhase = (s: SledState) => (((s.x - s.start) / DAY_UNITS) % 6 + 6) % 6;
/** Next checkpoint x. */
export const nextFlagX = (s: SledState) => s.start + (s.checks + 1) * DIFF[s.difficulty].check;

const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);

function startFlip(s: SledState) {
  s.flipTarget += TAU;
  s.events.push({ type: 'flipStart', x: s.x, y: s.y });
}

function land(s: SledState) {
  const t = s.terrain;
  const sl = slopeAt(t, s.x);
  const th = Math.atan(sl);
  const phi = Math.atan2(s.vy, s.vx);
  s.y = groundY(t, s.x);
  const sp = Math.hypot(s.vx, s.vy);
  // project on the slope, but a clumsy landing never stops Pandi completely
  let v = Math.max(s.vx * Math.cos(th) + s.vy * Math.sin(th), sp * 0.6);
  const off = ((s.flipRot % TAU) + TAU) % TAU;
  const err = Math.min(off, TAU - off);
  const airT = s.air;
  if (err > BAD_ANG) {
    v *= 0.5;
    s.streak = 0;
    s.events.push({ type: 'bad', x: s.x, y: s.y });
  } else if (airT >= MIN_AIR) {
    const flips = Math.floor((s.flipRot + BAD_ANG) / TAU);
    if (flips > 0) {
      s.score += 100 * flips;
      s.flips += flips;
      v += 12 * flips;
      s.events.push({ type: 'flip', x: s.x, y: s.y, value: flips });
    }
    if (Math.abs(phi - th) < PERFECT_ANG) {
      s.streak++;
      s.perfects++;
      v = v * 1.1 + 14;
      s.score += 25 + 5 * Math.min(10, s.streak);
      s.events.push({ type: 'perfect', x: s.x, y: s.y, value: s.streak });
    } else {
      s.streak = 0;
      s.events.push({ type: 'land', x: s.x, y: s.y, value: Math.abs(phi - th) });
    }
  }
  s.v = clamp(v, MINV, MAXV);
  s.onGround = true;
  s.flipRot = 0;
  s.flipTarget = 0;
  s.air = 0;
  s.bigAir = false;
  s.ang = th;
  s.vx = 0;
  s.vy = 0;
}

function iceAt(s: SledState, x: number): boolean {
  const c = Math.floor(x / CH);
  for (let k = c - 1; k <= c; k++) {
    for (const p of chunkContent(s.seed, s.difficulty, k, s.terrain).ice) if (x >= p.x0 && x <= p.x1) return true;
  }
  return false;
}

/** One fixed step. `holding` = finger down / Space. Mutates and returns the state. */
export function step(s: SledState, dt: number, holding: boolean): SledState {
  if (s.over) return s;
  const d = DIFF[s.difficulty];
  const t = s.terrain;
  s.t += dt;

  // input edges: a quick tap in the air is a flip
  if (holding && !s.hold) s.pressT = 0;
  if (holding) s.pressT += dt;
  if (!holding && s.hold) {
    if (!s.onGround && s.pressT <= TAP_T) startFlip(s);
    s.pressT = 0;
  }
  s.hold = holding;
  if (s.invuln > 0) s.invuln -= dt;

  const x0 = s.x;
  if (s.onGround) {
    const g = G * (holding ? HOLD_G : 1);
    const sl = slopeAt(t, s.x);
    const th = Math.atan(sl);
    const ice = iceAt(s, s.x);
    if (ice && !s.onIce) s.events.push({ type: 'ice', x: s.x, y: s.y });
    s.onIce = ice;
    const acc = g * Math.sin(th) - DRAG * s.v * s.v - (ice ? 0 : FRIC * Math.cos(th)) + (ice ? ICE_ACC : 0);
    s.v = clamp(s.v + acc * dt, MINV, MAXV);
    s.x += s.v * Math.cos(th) * dt;
    s.y = groundY(t, s.x);
    s.ang += (Math.atan(slopeAt(t, s.x)) - s.ang) * Math.min(1, dt * 20);
    // takeoff: the hill curves away faster than gravity can pull Pandi down
    const sl2 = slopeAt(t, s.x);
    const th2 = Math.atan(sl2);
    const kappa = curveAt(t, s.x) / Math.pow(1 + sl2 * sl2, 1.5);
    if (kappa > 0 && s.v * s.v * kappa > g * Math.cos(th2)) {
      s.onGround = false;
      s.onIce = false;
      s.vx = s.v * Math.cos(th2);
      s.vy = s.v * Math.sin(th2);
      s.y -= 0.02;
      s.air = 0;
      s.events.push({ type: 'launch', x: s.x, y: s.y, value: s.v });
    }
  } else {
    const dive = holding && s.pressT > TAP_T;
    s.vy += G_AIR * (dive ? DIVE_G : 1) * dt;
    const sp = Math.hypot(s.vx, s.vy);
    s.vx -= DRAG * 0.5 * s.vx * sp * dt;
    s.vx = Math.max(MINV * 0.8, s.vx);
    s.x += s.vx * dt;
    s.y += s.vy * dt;
    s.air += dt;
    if (s.flipRot < s.flipTarget) s.flipRot = Math.min(s.flipTarget, s.flipRot + (TAU / FLIP_T) * dt);
    const target = Math.atan2(s.vy, s.vx);
    s.ang += (target - s.ang) * Math.min(1, dt * 4);
    const gy = groundY(t, s.x);
    if (!s.bigAir && gy - s.y > BIG_AIR) {
      s.bigAir = true;
      s.score += 50;
      s.events.push({ type: 'bigair', x: s.x, y: s.y });
    }
    if (s.y >= gy) land(s);
  }
  s.score += Math.max(0, s.x - x0) * 0.1;

  // things on the hills
  const c = Math.floor(s.x / CH);
  for (let k = c - 1; k <= c + 1; k++) {
    const ch = chunkContent(s.seed, s.difficulty, k, t);
    for (const o of ch.obstacles) {
      if (Math.abs(o.x - s.x) > 12 || s.gone.includes(o.id)) continue;
      const sz = OBS[o.kind];
      if (Math.abs(o.x - s.x) < sz.w / 2 + 2.5 && s.y > o.y - sz.h + 1.5) {
        s.gone.push(o.id);
        if (s.invuln > 0) continue;
        s.invuln = 0.6;
        s.crashes++;
        s.streak = 0;
        if (s.onGround) s.v = Math.max(MINV, s.v * 0.45);
        else {
          s.vx = Math.max(MINV, s.vx * 0.45);
          s.vy *= 0.45;
        }
        s.events.push({ type: 'crash', x: o.x, y: o.y - sz.h / 2, value: o.kind });
      }
    }
    for (const p of ch.picks) {
      if (Math.abs(p.x - s.x) > 9) continue;
      if (Math.hypot(p.x - s.x, p.y - (s.y - 6)) < 7.5 && !s.gone.includes(p.id)) {
        s.gone.push(p.id);
        const value = p.gold ? 30 : 10;
        s.score += value;
        if (p.gold) s.golds++;
        else s.flakes++;
        s.events.push({ type: p.gold ? 'gold' : 'star', x: p.x, y: p.y, value });
      }
    }
  }
  if (s.gone.length > 160) {
    const min = (c - 2) * 64;
    s.gone = s.gone.filter((id) => id >= min);
  }

  // checkpoints push the storm back
  const fx = nextFlagX(s);
  if (s.x >= fx) {
    s.checks++;
    s.score += 100;
    s.stormX -= d.bonus * stormSpeed(s);
    s.events.push({ type: 'checkpoint', x: fx, y: groundY(t, fx), value: d.bonus });
  }

  // the storm
  s.stormX += stormSpeed(s) * dt;
  s.stormX = Math.max(s.stormX, s.x - d.maxGap);
  const gap = s.x - s.stormX;
  if (gap < 45 && !s.near) {
    s.near = true;
    s.events.push({ type: 'near', x: s.x, y: s.y });
  } else if (gap > 75) s.near = false;
  if (gap <= 0) {
    s.over = true;
    s.events.push({ type: 'over', x: s.x, y: s.y });
  }
  return s;
}
