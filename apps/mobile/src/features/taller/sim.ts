/**
 * Taller de juegos: the data-driven engine. Pure logic (no React), fixed-step, seeded RNG.
 *
 * One world (100 × 130 units, portrait) and four original mechanics driven by a `GameSpec`:
 *   atrapa   things fall, the hero slides along the bottom
 *   esquiva  things cross the field from every side, the hero moves freely
 *   salta    the hero runs on the ground and jumps (double jump), things scroll in from the right
 *   toca     things pop up and fade, the kid taps them
 * `stepSim` advances the world and pushes `events` that the renderer turns into sound and juice.
 */
import { Rng } from '@/features/arcade/rng';
import type { Effect, GameSpec, Mechanic } from './spec';

export const W = 100;
export const H = 130;
export const HERO = 17;
export const ITEM = 11;
export const GROUND_Y = H - 20;
/** Max simultaneous entities of the same kind (= sprite slots per kind). */
export const PER_KIND = 4;

export type Cls = 'good' | 'bad' | 'power';
export interface Kind {
  cls: Cls;
  emoji: string;
  points: number;
  effect: Effect | null;
}

export interface Ent {
  active: boolean;
  kind: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  rot: number;
  vr: number;
  age: number;
  /** toca: seconds it stays on screen */
  ttl: number;
  /** render scale (pop in / out) */
  s: number;
}

export interface SimInput {
  /** Pointer target in world units (null = not touching). */
  tx: number | null;
  ty: number | null;
  /** Keyboard direction (-1..1). */
  dx: number;
  dy: number;
  /** Edge-triggered: a new press happened (jump / tap) at (px, py). */
  press: boolean;
  px: number;
  py: number;
}
export const newInput = (): SimInput => ({ tx: null, ty: null, dx: 0, dy: 0, press: false, px: 0, py: 0 });

export type SimEvent =
  | { type: 'good'; x: number; y: number; points: number; combo: number; emoji: string }
  | { type: 'bad'; x: number; y: number; lives: number }
  | { type: 'shield'; x: number; y: number }
  | { type: 'power'; x: number; y: number; effect: Effect }
  | { type: 'miss' }
  | { type: 'jump'; double: boolean }
  | { type: 'land' }
  | { type: 'over'; won: boolean };

export interface Sim {
  mechanic: Mechanic;
  kinds: Kind[];
  goods: number[];
  bads: number[];
  powers: number[];
  rng: Rng;
  t: number;
  score: number;
  lives: number;
  maxLives: number;
  combo: number;
  bestCombo: number;
  caught: number;
  hero: { x: number; y: number; vy: number; grounded: boolean; jumps: number; face: number };
  hurt: number;
  slow: number;
  shield: number;
  double: number;
  ents: Ent[];
  spawnIn: number;
  sincePower: number;
  over: boolean;
  won: boolean;
  events: SimEvent[];
  // tuning derived from the spec
  speedK: number;
  every: number;
  fallG: number;
  jumpV: number;
  jumpG: number;
  goalType: GameSpec['goal']['type'];
  goalValue: number;
}

const SPEED = [0.62, 0.8, 1, 1.25, 1.55];
const EVERY = [1.5, 1.15, 0.9, 0.7, 0.54];
const EFFECT_SEC: Record<Effect, number> = { vida: 0, lento: 5, escudo: 9, doble: 8 };

const heroHome = (m: Mechanic) => (m === 'atrapa' ? { x: W / 2, y: H - 15 } : m === 'salta' ? { x: 22, y: GROUND_Y - HERO / 2 + 1 } : m === 'esquiva' ? { x: W / 2, y: H * 0.62 } : { x: W / 2, y: H - 11 });

export function initSim(spec: GameSpec, seed: number): Sim {
  const kinds: Kind[] = [
    ...spec.good.map((g): Kind => ({ cls: 'good', emoji: g.emoji, points: g.points, effect: null })),
    ...spec.bad.map((b): Kind => ({ cls: 'bad', emoji: b.emoji, points: 0, effect: null })),
    ...spec.powerups.map((p): Kind => ({ cls: 'power', emoji: p.emoji, points: 0, effect: p.effect })),
  ];
  const idx = (cls: Cls) => kinds.map((k, i) => (k.cls === cls ? i : -1)).filter((i) => i >= 0);
  const home = heroHome(spec.mechanic);
  const g = spec.gravity;
  return {
    mechanic: spec.mechanic,
    kinds,
    goods: idx('good'),
    bads: idx('bad'),
    powers: idx('power'),
    rng: new Rng(seed || 1),
    t: 0,
    score: 0,
    lives: spec.lives,
    maxLives: Math.max(spec.lives, 5),
    combo: 0,
    bestCombo: 0,
    caught: 0,
    hero: { x: home.x, y: home.y, vy: 0, grounded: true, jumps: 0, face: 1 },
    hurt: 0,
    slow: 0,
    shield: 0,
    double: 0,
    ents: Array.from({ length: kinds.length * PER_KIND }, (): Ent => ({ active: false, kind: 0, x: 0, y: 0, vx: 0, vy: 0, rot: 0, vr: 0, age: 0, ttl: 0, s: 1 })),
    spawnIn: 0.6,
    sincePower: 0,
    over: false,
    won: false,
    events: [],
    speedK: SPEED[spec.speed - 1] ?? 1,
    every: EVERY[spec.amount - 1] ?? 0.9,
    fallG: [0, 16, 34][3 - g] ?? 16, // lunar = no acceleration, pesado = fast drop
    jumpV: [150, 140, 116][g - 1] ?? 140,
    jumpG: [430, 330, 205][g - 1] ?? 330,
    goalType: spec.goal.type,
    goalValue: spec.goal.value,
  };
}

/** 0..1 progress toward the goal (libre: always 0). */
export function progress(s: Sim): number {
  if (s.goalType === 'puntos') return Math.min(1, s.score / Math.max(1, s.goalValue));
  if (s.goalType === 'tiempo') return Math.min(1, s.t / Math.max(1, s.goalValue));
  return 0;
}

/** 0–3 stars for a finished run. */
export function starsOf(s: Sim, startLives: number): number {
  if (s.goalType === 'libre') return s.score >= 600 ? 3 : s.score >= 300 ? 2 : s.score >= 100 ? 1 : 0;
  if (!s.won) return s.score > 0 && progress(s) >= 0.6 ? 1 : 0;
  // "aguanta N segundos" where nothing chases you (toca, atrapa): stars come from how much you scored meanwhile
  if (s.goalType === 'tiempo' && (s.mechanic === 'toca' || s.mechanic === 'atrapa')) return s.score >= s.goalValue * 8 ? 3 : s.score >= s.goalValue * 4 ? 2 : 1;
  return s.lives >= startLives ? 3 : s.lives >= Math.ceil(startLives / 2) ? 2 : 1;
}

function countKind(s: Sim, kind: number) {
  let n = 0;
  for (const e of s.ents) if (e.active && e.kind === kind) n++;
  return n;
}

function pickKind(s: Sim): number {
  const r = s.rng.next();
  const badShare = s.bads.length ? (s.mechanic === 'esquiva' ? 0.42 : s.mechanic === 'salta' ? 0.45 : 0.3) + Math.min(0.12, s.t / 400) : 0;
  if (s.powers.length && s.sincePower > 9 && r < 0.16) {
    s.sincePower = 0;
    return s.rng.pick(s.powers);
  }
  if (s.rng.next() < badShare) return s.rng.pick(s.bads);
  // cheaper goods appear more often than the valuable ones
  const weights = s.goods.map((i) => 1 / Math.sqrt(Math.max(1, s.kinds[i]!.points)));
  let roll = s.rng.next() * weights.reduce((a, b) => a + b, 0);
  for (let i = 0; i < s.goods.length; i++) {
    roll -= weights[i]!;
    if (roll <= 0) return s.goods[i]!;
  }
  return s.goods[0]!;
}

function spawn(s: Sim, ramp: number) {
  const kind = pickKind(s);
  if (countKind(s, kind) >= PER_KIND) return;
  const e = s.ents.find((x) => !x.active);
  if (!e) return;
  const k = s.kinds[kind]!;
  const v = s.speedK * ramp;
  const r = s.rng;
  e.active = true;
  e.kind = kind;
  e.age = 0;
  e.rot = 0;
  e.s = 1;
  e.ttl = 0;
  e.vr = r.range(-1.6, 1.6);
  if (s.mechanic === 'atrapa') {
    e.x = r.range(9, W - 9);
    e.y = -ITEM;
    e.vx = r.range(-4, 4);
    e.vy = 36 * v * r.range(0.85, 1.15);
  } else if (s.mechanic === 'esquiva') {
    const side = r.int(4);
    const sp = 26 * v * r.range(0.85, 1.2);
    // aim loosely at the hero so standing still is never safe
    const ax = s.hero.x + r.range(-38, 38);
    const ay = s.hero.y + r.range(-38, 38);
    if (side === 0) (e.x = r.range(6, W - 6)), (e.y = -ITEM);
    else if (side === 1) (e.x = W + ITEM), (e.y = r.range(6, H - 6));
    else if (side === 2) (e.x = r.range(6, W - 6)), (e.y = H + ITEM);
    else (e.x = -ITEM), (e.y = r.range(6, H - 6));
    const d = Math.hypot(ax - e.x, ay - e.y) || 1;
    e.vx = ((ax - e.x) / d) * sp;
    e.vy = ((ay - e.y) / d) * sp;
  } else if (s.mechanic === 'salta') {
    e.x = W + ITEM;
    e.vx = -46 * v;
    e.vy = 0;
    e.vr = 0;
    const base = GROUND_Y - ITEM / 2 + 1;
    if (k.cls === 'bad') e.y = r.next() < 0.75 ? base : base - 27; // mostly on the ground, sometimes flying (don't jump!)
    else e.y = base - [0, 17, 31][r.int(3)]!;
  } else {
    // toca: pop up somewhere free
    let x = 0;
    let y = 0;
    for (let tries = 0; tries < 8; tries++) {
      x = r.range(10, W - 10);
      y = r.range(12, H - 30);
      if (!s.ents.some((o) => o.active && Math.hypot(o.x - x, o.y - y) < ITEM * 1.5)) break;
    }
    e.x = x;
    e.y = y;
    e.vx = 0;
    e.vy = 0;
    e.vr = 0;
    e.s = 0.01;
    e.ttl = (k.cls === 'bad' ? 2.5 : k.cls === 'power' ? 1.6 : 2.0) / Math.sqrt(v);
  }
}

function hurt(s: Sim, x: number, y: number) {
  if (s.shield > 0) {
    s.shield = 0;
    s.hurt = 0.6;
    s.events.push({ type: 'shield', x, y });
    return;
  }
  s.lives--;
  s.combo = 0;
  s.hurt = s.mechanic === 'toca' ? 0.35 : 1.1;
  s.events.push({ type: 'bad', x, y, lives: s.lives });
}

function collect(s: Sim, e: Ent) {
  const k = s.kinds[e.kind]!;
  e.active = false;
  if (k.cls === 'good') {
    s.combo++;
    s.caught++;
    if (s.combo > s.bestCombo) s.bestCombo = s.combo;
    const mult = (1 + Math.min(4, Math.floor(s.combo / 5)) * 0.25) * (s.double > 0 ? 2 : 1);
    const points = Math.round(k.points * mult);
    s.score += points;
    s.events.push({ type: 'good', x: e.x, y: e.y, points, combo: s.combo, emoji: k.emoji });
  } else if (k.cls === 'bad') {
    hurt(s, e.x, e.y);
  } else if (k.effect) {
    if (k.effect === 'vida') s.lives = Math.min(s.maxLives, s.lives + 1);
    else if (k.effect === 'lento') s.slow = EFFECT_SEC.lento;
    else if (k.effect === 'escudo') s.shield = EFFECT_SEC.escudo;
    else s.double = EFFECT_SEC.doble;
    s.events.push({ type: 'power', x: e.x, y: e.y, effect: k.effect });
  }
}

const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);

function moveHero(s: Sim, input: SimInput, dt: number) {
  const h = s.hero;
  if (s.mechanic === 'atrapa' || s.mechanic === 'esquiva') {
    const free = s.mechanic === 'esquiva';
    const sp = free ? 150 : 170;
    let mx = input.dx * sp * dt;
    let my = free ? input.dy * sp * dt : 0;
    if (input.tx !== null && input.ty !== null) {
      const ddx = input.tx - h.x;
      const ddy = free ? input.ty - 9 - h.y : 0; // sit a bit above the finger so the kid can see the hero
      const d = Math.hypot(ddx, ddy);
      const step = Math.min(d, sp * 1.6 * dt);
      if (d > 0.01) {
        mx = (ddx / d) * step;
        my = (ddy / d) * step;
      }
    }
    if (Math.abs(mx) > 0.02) h.face = mx > 0 ? 1 : -1;
    h.x = clamp(h.x + mx, HERO / 2, W - HERO / 2);
    if (free) h.y = clamp(h.y + my, HERO / 2, H - HERO / 2);
  } else if (s.mechanic === 'salta') {
    if (input.press && h.jumps < 2) {
      h.vy = -s.jumpV * (h.jumps === 1 ? 0.88 : 1);
      h.jumps++;
      h.grounded = false;
      s.events.push({ type: 'jump', double: h.jumps === 2 });
    }
    if (!h.grounded) {
      h.vy += s.jumpG * dt;
      h.y += h.vy * dt;
      const floor = GROUND_Y - HERO / 2 + 1;
      if (h.y >= floor) {
        h.y = floor;
        h.vy = 0;
        h.grounded = true;
        h.jumps = 0;
        s.events.push({ type: 'land' });
      }
    }
  }
}

export function stepSim(s: Sim, input: SimInput, dt: number): Sim {
  if (s.over) return s;
  s.t += dt;
  s.sincePower += dt;
  s.hurt = Math.max(0, s.hurt - dt);
  s.slow = Math.max(0, s.slow - dt);
  s.shield = Math.max(0, s.shield - dt);
  s.double = Math.max(0, s.double - dt);
  const ramp = 1 + Math.min(0.55, s.t / 100);
  const k = s.slow > 0 ? 0.5 : 1;
  const edt = dt * k;

  moveHero(s, input, dt);

  s.spawnIn -= edt;
  if (s.spawnIn <= 0) {
    spawn(s, ramp);
    const base = s.mechanic === 'salta' ? s.every * 1.25 : s.mechanic === 'toca' ? s.every * 0.85 : s.every;
    s.spawnIn = (base / Math.sqrt(ramp)) * s.rng.range(0.7, 1.3);
  }

  const h = s.hero;
  const reach = s.mechanic === 'salta' ? 10.5 : 11.5;
  for (const e of s.ents) {
    if (!e.active) continue;
    e.age += edt;
    if (s.mechanic === 'toca') {
      const out = e.ttl - e.age;
      e.s = e.age < 0.16 ? Math.max(0.01, e.age / 0.16) * 1.12 : out < 0.25 ? Math.max(0.01, out / 0.25) : 1 + Math.sin(e.age * 7) * 0.05;
      e.rot = Math.sin(e.age * 5) * 0.14;
      if (e.age >= e.ttl) {
        e.active = false;
        if (s.kinds[e.kind]!.cls === 'good') {
          s.combo = 0;
          s.events.push({ type: 'miss' });
        }
      }
      continue;
    }
    if (s.mechanic === 'atrapa') e.vy += s.fallG * edt;
    e.x += e.vx * edt;
    e.y += e.vy * edt;
    e.rot += e.vr * edt;
    if (s.mechanic === 'salta') e.rot = Math.sin(e.age * 6) * 0.12;
    const cls = s.kinds[e.kind]!.cls;
    const dx = e.x - h.x;
    const dy = e.y - h.y;
    // bad things have a slightly smaller hit box: near misses feel fair
    const r = cls === 'bad' ? reach - 2.5 : reach + 1.5;
    if (dx * dx + dy * dy < r * r) {
      if (cls === 'bad' && s.hurt > 0) continue;
      collect(s, e);
      continue;
    }
    if (e.y > H + ITEM * 1.5 || e.y < -ITEM * 2 || e.x < -ITEM * 2 || e.x > W + ITEM * 2) {
      // only count as gone once it has been on screen for a moment (esquiva spawns outside)
      if (e.age > 0.4) {
        e.active = false;
        if (s.mechanic === 'atrapa' && cls === 'good' && s.combo > 0) {
          s.combo = 0;
          s.events.push({ type: 'miss' });
        }
      }
    }
  }

  if (s.mechanic === 'toca' && input.press) {
    let best: Ent | null = null;
    let bd = (ITEM * 0.95) ** 2;
    for (const e of s.ents) {
      if (!e.active) continue;
      const d = (e.x - input.px) ** 2 + (e.y - input.py) ** 2;
      if (d < bd) {
        bd = d;
        best = e;
      }
    }
    if (best) collect(s, best);
  }
  input.press = false;

  if (s.lives <= 0) {
    s.over = true;
    s.won = s.goalType === 'libre' && s.score > 0;
  } else if (s.goalType === 'puntos' && s.score >= s.goalValue) {
    s.over = true;
    s.won = true;
  } else if (s.goalType === 'tiempo' && s.t >= s.goalValue) {
    s.over = true;
    s.won = s.score > 0; // standing still for the whole time doesn't count
  }
  if (s.over) s.events.push({ type: 'over', won: s.won });
  return s;
}
