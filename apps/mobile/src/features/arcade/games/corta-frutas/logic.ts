/**
 * "Chef Corta Frutas": swipe to slice fruits tossed from the bottom. Deterministic fixed-step
 * simulation (pure TS, no React). World: W × H units, origin top-left, y grows downward.
 *
 * - `stepCut(state, dt)` moves fruits, halves and juice stains, spawns waves and runs the clocks.
 * - `slice(state, x0, y0, x1, y1)` tests one blade segment against every live fruit.
 * - `endSwipe(state)` closes the current chain (3+ fruits in one swipe = combo bonus).
 * All of them mutate the state and push `events` for the UI (sounds, particles, banners).
 */
import { Rng } from '../../rng';
import type { Difficulty } from '../../types';

export const W = 160;
export const H = 120;
export const MAX_FRUITS = 14;
export const MAX_HALVES = 16;
export const MAX_STAINS = 8;
export const TIME_LIMIT = 60;
/** Ice fruit: how long and how slow the world gets. */
export const FREEZE_TIME = 5;
export const FREEZE_SCALE = 0.4;
export const FRENZY_TIME = 2.6;
/** Seconds after the last cut in which the next cut still counts for the same combo. */
export const CHAIN_WINDOW = 0.3;
export const HALF_LIFE = 1.6;
export const STAIN_LIFE = 3.5;
export const BOMB_PENALTY = 30;

/** Fruit kinds (index = art index). 0–7 are normal fruits. */
export const K = {
  sandia: 0,
  naranja: 1,
  kiwi: 2,
  frutilla: 3,
  pina: 4,
  manzana: 5,
  platano: 6,
  coco: 7,
  dorada: 8,
  hielo: 9,
  arcoiris: 10,
  bomba: 11,
} as const;
export const NORMAL_KINDS = 8;
export const KINDS = 12;
/** Hit radius in world units. */
export const FRUIT_R = [9, 6.5, 5.6, 5.6, 7.6, 6.5, 7, 7, 6.6, 6.2, 7, 6.6] as const;
export const FRUIT_VALUE = [10, 10, 10, 10, 10, 10, 10, 10, 50, 10, 10, 0] as const;

export type Mode = 'clasico' | 'contrarreloj';

export const DIFF = {
  facil: { g: 70, bomb: 0.07, lives: 5, gap: [1.6, 2.3], wave: 3, bombEnds: false },
  normal: { g: 88, bomb: 0.13, lives: 3, gap: [1.2, 1.85], wave: 4, bombEnds: false },
  dificil: { g: 108, bomb: 0.2, lives: 3, gap: [0.85, 1.4], wave: 6, bombEnds: true },
} as const;

export interface Fruit {
  active: boolean;
  kind: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  rot: number;
  spin: number;
  /** Seconds before it is thrown (staggered waves). */
  wait: number;
  /** Falling without being cut costs nothing (frenzy fruits). */
  free: boolean;
}
export interface Half {
  active: boolean;
  kind: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  rot: number;
  spin: number;
  life: number;
}
export interface Stain {
  active: boolean;
  kind: number;
  x: number;
  y: number;
  rot: number;
  size: number;
  age: number;
}

export type CutEventType = 'slice' | 'combo' | 'bomb' | 'miss' | 'golden' | 'freeze' | 'thaw' | 'frenzy' | 'levelup' | 'over';
export interface CutEvent {
  type: CutEventType;
  x: number;
  y: number;
  kind?: number;
  /** Points won (or lost, negative) by this event. */
  value?: number;
  /** Combo size / new level. */
  n?: number;
  /** Blade angle (rad). */
  angle?: number;
}

export interface CutState {
  seed: number;
  difficulty: Difficulty;
  mode: Mode;
  /** World time (slowed by ice). */
  t: number;
  /** Real play time (drives the Contrarreloj timer and levels). */
  clock: number;
  score: number;
  lives: number;
  maxLives: number;
  level: number;
  sliced: number;
  missed: number;
  bombs: number;
  bestCombo: number;
  chain: { n: number; at: number; x: number; y: number };
  freeze: number;
  frenzy: number;
  frenzyIn: number;
  spawnIn: number;
  fruits: Fruit[];
  halves: Half[];
  stains: Stain[];
  stainCursor: number;
  events: CutEvent[];
  over: boolean;
  overReason: 'lives' | 'bomb' | 'time' | null;
}

export function initCut(seed: number, difficulty: Difficulty, mode: Mode = 'clasico'): CutState {
  const d = DIFF[difficulty];
  return {
    seed,
    difficulty,
    mode,
    t: 0,
    clock: 0,
    score: 0,
    lives: mode === 'clasico' ? d.lives : 0,
    maxLives: mode === 'clasico' ? d.lives : 0,
    level: 1,
    sliced: 0,
    missed: 0,
    bombs: 0,
    bestCombo: 0,
    chain: { n: 0, at: 0, x: 0, y: 0 },
    freeze: 0,
    frenzy: 0,
    frenzyIn: 0,
    spawnIn: 0.8,
    fruits: Array.from({ length: MAX_FRUITS }, () => ({ active: false, kind: 0, x: 0, y: 0, vx: 0, vy: 0, rot: 0, spin: 0, wait: 0, free: false })),
    halves: Array.from({ length: MAX_HALVES }, () => ({ active: false, kind: 0, x: 0, y: 0, vx: 0, vy: 0, rot: 0, spin: 0, life: 0 })),
    stains: Array.from({ length: MAX_STAINS }, () => ({ active: false, kind: 0, x: 0, y: 0, rot: 0, size: 1, age: 0 })),
    stainCursor: 0,
    events: [],
    over: false,
    overReason: null,
  };
}

/** Gravity right now (ramps up a little with the level). */
export function gravity(s: CutState) {
  return DIFF[s.difficulty].g * Math.min(1.45, 1 + 0.06 * (s.level - 1));
}

const isBomb = (k: number) => k === K.bomba;

function freeFruit(s: CutState): Fruit | undefined {
  return s.fruits.find((f) => !f.active);
}

/** Throws a fruit from below so its apex lands at `apexY` and it drifts toward `toX`. */
function launch(s: CutState, f: Fruit, kind: number, x0: number, apexY: number, toX: number, rng: Rng, wait = 0) {
  const g = gravity(s);
  const r = FRUIT_R[kind];
  const y0 = H + r + 2;
  const vy = -Math.sqrt(2 * g * (y0 - apexY));
  const T = (2 * -vy) / g;
  f.active = true;
  f.kind = kind;
  f.x = x0;
  f.y = y0;
  f.vx = (toX - x0) / T;
  f.vy = vy;
  f.rot = rng.next() * Math.PI * 2;
  f.spin = (rng.next() - 0.5) * 6;
  f.wait = wait;
  f.free = false;
}

function pickKind(s: CutState, rng: Rng, allowBomb: boolean): number {
  const d = DIFF[s.difficulty];
  const bombChance = Math.min(0.32, d.bomb + 0.015 * (s.level - 1));
  const r = rng.next();
  if (allowBomb && s.clock > 3 && r < bombChance) return K.bomba;
  const sp = rng.next();
  if (sp < 0.035) return K.dorada;
  if (sp < 0.065 && s.freeze <= 0 && !s.fruits.some((f) => f.active && f.kind === K.hielo)) return K.hielo;
  if (sp < 0.09 && s.level >= 2 && s.frenzy <= 0 && !s.fruits.some((f) => f.active && f.kind === K.arcoiris)) return K.arcoiris;
  return rng.int(NORMAL_KINDS);
}

function spawnWave(s: CutState, rng: Rng) {
  const d = DIFF[s.difficulty];
  const most = Math.min(d.wave, 1 + Math.floor((s.level + 1) / 2));
  const count = 1 + rng.int(most);
  const stagger = rng.next() < 0.5;
  let bombs = 0;
  for (let i = 0; i < count; i++) {
    const f = freeFruit(s);
    if (!f) return;
    const kind = pickKind(s, rng, bombs < 2 && !(count === 1 && s.clock < 6));
    if (isBomb(kind)) bombs++;
    const x0 = 18 + rng.next() * (W - 36);
    const toX = W / 2 + (rng.next() - 0.5) * W * 0.5;
    const apex = H * (0.12 + rng.next() * 0.33);
    launch(s, f, kind, x0, apex, toX, rng, stagger ? i * 0.22 : rng.next() * 0.08);
  }
}

/** Frenzy fruits come in from the sides and never cost a life. */
function spawnSide(s: CutState, rng: Rng) {
  const f = freeFruit(s);
  if (!f) return;
  const kind = rng.int(NORMAL_KINDS);
  const left = rng.next() < 0.5;
  const r = FRUIT_R[kind];
  const g = gravity(s);
  f.active = true;
  f.kind = kind;
  f.x = left ? -r : W + r;
  f.y = H * (0.45 + rng.next() * 0.3);
  f.vx = (left ? 1 : -1) * (55 + rng.next() * 30);
  f.vy = -(g * (0.55 + rng.next() * 0.35));
  f.rot = rng.next() * Math.PI * 2;
  f.spin = (rng.next() - 0.5) * 7;
  f.wait = 0;
  f.free = true;
}

function closeChain(s: CutState) {
  const c = s.chain;
  if (c.n >= 3) {
    const value = c.n * 10;
    s.score += value;
    s.bestCombo = Math.max(s.bestCombo, c.n);
    s.events.push({ type: 'combo', x: c.x, y: c.y, n: c.n, value });
  }
  c.n = 0;
}

function endRun(s: CutState, reason: 'lives' | 'bomb' | 'time') {
  if (s.over) return;
  closeChain(s);
  s.over = true;
  s.overReason = reason;
  s.events.push({ type: 'over', x: W / 2, y: H / 2 });
}

function addStain(s: CutState, kind: number, x: number, y: number, rng: Rng) {
  const st = s.stains[s.stainCursor % MAX_STAINS];
  s.stainCursor = (s.stainCursor + 1) % MAX_STAINS;
  st.active = true;
  st.kind = kind;
  st.x = x;
  st.y = y;
  st.rot = rng.next() * Math.PI * 2;
  st.size = 0.8 + rng.next() * 0.5;
  st.age = 0;
}

function addHalves(s: CutState, f: Fruit, angle: number) {
  // the half's flat side lies on its local x axis; its dome points to local -y
  const nx = Math.sin(angle);
  const ny = -Math.cos(angle);
  for (let side = 0; side < 2; side++) {
    let h = s.halves.find((q) => !q.active);
    if (!h) h = s.halves.reduce((a, b) => (b.life < a.life ? b : a));
    const dir = side === 0 ? 1 : -1;
    h.active = true;
    h.kind = f.kind;
    h.x = f.x + nx * 1.5 * dir;
    h.y = f.y + ny * 1.5 * dir;
    h.vx = f.vx * 0.5 + nx * 22 * dir;
    h.vy = Math.min(f.vy * 0.5, 10) + ny * 22 * dir;
    h.rot = angle + (side === 0 ? 0 : Math.PI);
    h.spin = (side === 0 ? -1 : 1) * (1.5 + Math.abs(f.spin) * 0.3);
    h.life = HALF_LIFE;
  }
}

/** Distance from (px,py) to segment a→b. */
export function segDist(px: number, py: number, ax: number, ay: number, bx: number, by: number) {
  const dx = bx - ax;
  const dy = by - ay;
  const l2 = dx * dx + dy * dy;
  const t = l2 > 0 ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / l2)) : 0;
  const cx = ax + dx * t - px;
  const cy = ay + dy * t - py;
  return Math.sqrt(cx * cx + cy * cy);
}

/** One blade segment. Returns how many things it cut. */
export function slice(s: CutState, x0: number, y0: number, x1: number, y1: number): number {
  if (s.over) return 0;
  const rng = new Rng(s.seed);
  const angle = Math.atan2(y1 - y0, x1 - x0);
  let cut = 0;
  if (s.chain.n > 0 && s.clock - s.chain.at > CHAIN_WINDOW) closeChain(s);
  for (const f of s.fruits) {
    if (!f.active || f.wait > 0 || s.over) continue;
    if (segDist(f.x, f.y, x0, y0, x1, y1) > FRUIT_R[f.kind] + 0.8) continue;
    f.active = false;
    cut++;
    if (isBomb(f.kind)) {
      s.bombs++;
      s.chain.n = 0;
      if (s.mode === 'contrarreloj') {
        const lost = Math.min(s.score, BOMB_PENALTY);
        s.score -= lost;
        s.events.push({ type: 'bomb', x: f.x, y: f.y, kind: f.kind, value: -lost });
      } else {
        s.lives = DIFF[s.difficulty].bombEnds ? 0 : s.lives - 1;
        s.events.push({ type: 'bomb', x: f.x, y: f.y, kind: f.kind });
        if (s.lives <= 0) endRun(s, DIFF[s.difficulty].bombEnds ? 'bomb' : 'lives');
      }
      continue;
    }
    const value = FRUIT_VALUE[f.kind];
    s.score += value;
    s.sliced++;
    s.chain.n++;
    s.chain.at = s.clock;
    s.chain.x = f.x;
    s.chain.y = f.y;
    s.events.push({ type: 'slice', x: f.x, y: f.y, kind: f.kind, value, angle });
    addHalves(s, f, angle);
    addStain(s, f.kind, f.x, f.y, rng);
    if (f.kind === K.dorada) s.events.push({ type: 'golden', x: f.x, y: f.y, value });
    if (f.kind === K.hielo) {
      if (s.freeze <= 0) s.events.push({ type: 'freeze', x: f.x, y: f.y });
      s.freeze = FREEZE_TIME;
    }
    if (f.kind === K.arcoiris) {
      s.frenzy = FRENZY_TIME;
      s.frenzyIn = 0.15;
      s.events.push({ type: 'frenzy', x: f.x, y: f.y });
    }
  }
  s.seed = rng.seed;
  return cut;
}

/** Finger lifted: closes the combo chain. */
export function endSwipe(s: CutState) {
  closeChain(s);
}

export function stepCut(s: CutState, dt: number): CutState {
  const rng = new Rng(s.seed);
  const slow = s.freeze > 0 ? FREEZE_SCALE : 1;
  const wdt = dt * slow;
  s.t += wdt;
  const g = gravity(s);

  // halves and stains keep moving even after the run ends
  for (const h of s.halves) {
    if (!h.active) continue;
    h.life -= dt;
    h.vy += g * wdt;
    h.x += h.vx * wdt;
    h.y += h.vy * wdt;
    h.rot += h.spin * wdt;
    if (h.life <= 0 || h.y > H + 14) h.active = false;
  }
  for (const st of s.stains) {
    if (!st.active) continue;
    st.age += dt;
    if (st.age >= STAIN_LIFE) st.active = false;
  }

  if (!s.over) {
    s.clock += dt;
    if (s.chain.n > 0 && s.clock - s.chain.at > CHAIN_WINDOW) closeChain(s);
    if (s.freeze > 0) {
      s.freeze -= dt;
      if (s.freeze <= 0) {
        s.freeze = 0;
        s.events.push({ type: 'thaw', x: W / 2, y: H / 2 });
      }
    }
    const level = Math.min(8, 1 + Math.floor(s.clock / 15));
    if (level > s.level) {
      s.level = level;
      s.events.push({ type: 'levelup', x: W / 2, y: H / 2, n: level });
    }
    if (s.mode === 'contrarreloj' && s.clock >= TIME_LIMIT) endRun(s, 'time');
  }

  if (!s.over) {
    if (s.frenzy > 0) {
      s.frenzy -= dt;
      s.frenzyIn -= wdt;
      if (s.frenzyIn <= 0) {
        spawnSide(s, rng);
        s.frenzyIn = 0.13;
      }
    } else {
      s.spawnIn -= wdt;
      if (s.spawnIn <= 0) {
        spawnWave(s, rng);
        const d = DIFF[s.difficulty];
        const k = Math.max(0.6, 1 - 0.05 * (s.level - 1));
        s.spawnIn = (d.gap[0] + rng.next() * (d.gap[1] - d.gap[0])) * k;
      }
    }
  }

  for (const f of s.fruits) {
    if (!f.active) continue;
    if (f.wait > 0) {
      f.wait -= wdt;
      continue;
    }
    f.vy += g * wdt;
    f.x += f.vx * wdt;
    f.y += f.vy * wdt;
    f.rot += f.spin * wdt;
    const r = FRUIT_R[f.kind];
    const gone = (f.vy > 0 && f.y > H + r + 3) || f.x < -r - 24 || f.x > W + r + 24;
    if (!gone) continue;
    f.active = false;
    if (s.over || f.free || f.kind >= NORMAL_KINDS) continue;
    s.missed++;
    if (s.mode === 'clasico') {
      s.lives--;
      s.events.push({ type: 'miss', x: Math.max(8, Math.min(W - 8, f.x)), y: H - 6, kind: f.kind });
      if (s.lives <= 0) endRun(s, 'lives');
    }
  }
  s.seed = rng.seed;
  return s;
}

export const finalScore = (s: CutState) => Math.max(0, Math.floor(s.score));
export const timeLeft = (s: CutState) => Math.max(0, TIME_LIMIT - s.clock);
