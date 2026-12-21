/**
 * "Atrapa la fruta": deterministic fixed-step simulation (pure TS, no React).
 * World: 100 × 140 units, origin top-left. `stepCatch` mutates and returns the state.
 */
import { Rng } from '../../rng';
import type { Difficulty } from '../../types';

export const W = 100;
export const H = 140;
export const BASKET_Y = 126;
export const BASKET_W = 18;
export const MAX_ITEMS = 12;
export const MAX_PARTICLES = 24;

/** 0–5 fruits, 6 golden star, 7 rock, 8 cactus. */
export const ITEM_EMOJI = ['🍎', '🍊', '🍓', '🍉', '🍇', '🍌', '⭐', '🪨', '🌵'] as const;
export const STAR = 6;
export const isBad = (kind: number) => kind >= 7;
export const KINDS = ITEM_EMOJI.length;

export interface Item {
  active: boolean;
  kind: number;
  x: number;
  y: number;
  vy: number;
  rot: number;
  vr: number;
}
export interface Spark {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  tint: number;
}
export type CatchEvent = 'catch' | 'star' | 'hit' | 'miss' | 'over';

export interface CatchState {
  seed: number;
  difficulty: Difficulty;
  t: number;
  basketX: number;
  lives: number;
  score: number;
  combo: number;
  bestCombo: number;
  caught: number;
  spawnIn: number;
  items: Item[];
  sparks: Spark[];
  events: CatchEvent[];
  over: boolean;
  /** Seconds the basket flashes after a hit. */
  hurt: number;
}

export interface CatchInput {
  /** Keyboard direction -1, 0, 1. */
  dir: number;
  /** Drag target x in world units (wins over dir). */
  target: number | null;
}

const DIFF = { facil: { speed: 21, spawn: 1.35, bad: 0.6 }, normal: { speed: 34, spawn: 1, bad: 1 }, dificil: { speed: 44, spawn: 0.85, bad: 1.3 } } as const;

export function initCatch(seed: number, difficulty: Difficulty): CatchState {
  return {
    seed,
    difficulty,
    t: 0,
    basketX: W / 2,
    lives: 3,
    score: 0,
    combo: 0,
    bestCombo: 0,
    caught: 0,
    spawnIn: 0.6,
    items: Array.from({ length: MAX_ITEMS }, () => ({ active: false, kind: 0, x: 0, y: 0, vy: 0, rot: 0, vr: 0 })),
    sparks: Array.from({ length: MAX_PARTICLES }, () => ({ x: 0, y: 0, vx: 0, vy: 0, life: 0, tint: 0 })),
    events: [],
    over: false,
    hurt: 0,
  };
}

/** Points for a caught fruit with the current combo. */
export function fruitPoints(combo: number) {
  return 10 * (1 + Math.floor(combo / 5));
}

function burst(s: CatchState, rng: Rng, x: number, y: number, tint: number, n = 8) {
  let made = 0;
  for (const p of s.sparks) {
    if (made >= n) break;
    if (p.life > 0) continue;
    const a = rng.next() * Math.PI * 2;
    const v = 20 + rng.next() * 30;
    p.x = x;
    p.y = y;
    p.vx = Math.cos(a) * v;
    p.vy = Math.sin(a) * v - 15;
    p.life = 0.45 + rng.next() * 0.25;
    p.tint = tint;
    made++;
  }
}

function spawn(s: CatchState, rng: Rng) {
  const slot = s.items.find((i) => !i.active);
  if (!slot) return;
  const d = DIFF[s.difficulty];
  const badChance = Math.min(0.4, (0.12 + s.t * 0.004) * d.bad);
  const r = rng.next();
  slot.kind = r < 0.05 ? STAR : r < 0.05 + badChance ? 7 + rng.int(2) : rng.int(6);
  slot.x = 8 + rng.next() * (W - 16);
  slot.y = -6;
  slot.vy = Math.min(95, d.speed * (1 + s.t / 50)) * (0.85 + rng.next() * 0.3);
  slot.rot = 0;
  slot.vr = (rng.next() - 0.5) * 4;
  slot.active = true;
}

export function stepCatch(s: CatchState, input: CatchInput, dt: number): CatchState {
  if (s.over) return s;
  const rng = new Rng(s.seed);
  s.t += dt;
  s.hurt = Math.max(0, s.hurt - dt);

  // basket
  const half = BASKET_W / 2;
  if (input.target !== null) {
    const dx = input.target - s.basketX;
    const max = 170 * dt;
    s.basketX += Math.abs(dx) <= max ? dx : Math.sign(dx) * max;
  } else {
    s.basketX += input.dir * 95 * dt;
  }
  s.basketX = Math.min(W - half, Math.max(half, s.basketX));

  // spawning
  s.spawnIn -= dt;
  if (s.spawnIn <= 0) {
    spawn(s, rng);
    s.spawnIn = Math.max(0.32, 1 - s.t * 0.012) * DIFF[s.difficulty].spawn;
  }

  // items
  for (const it of s.items) {
    if (!it.active) continue;
    it.y += it.vy * dt;
    it.rot += it.vr * dt;
    if (it.y >= BASKET_Y - 7 && it.y <= BASKET_Y + 3 && Math.abs(it.x - s.basketX) <= half + 2) {
      it.active = false;
      if (isBad(it.kind)) {
        s.lives -= 1;
        s.combo = 0;
        s.hurt = 0.6;
        s.events.push('hit');
        burst(s, rng, it.x, it.y, 8, 10);
        if (s.lives <= 0) {
          s.over = true;
          s.events.push('over');
        }
      } else if (it.kind === STAR) {
        s.score += 50;
        s.combo += 1;
        s.caught += 1;
        s.events.push('star');
        burst(s, rng, it.x, it.y, 4, 12);
      } else {
        s.combo += 1;
        s.score += fruitPoints(s.combo);
        s.caught += 1;
        s.events.push('catch');
        burst(s, rng, it.x, it.y, it.kind % 4, 7);
      }
      s.bestCombo = Math.max(s.bestCombo, s.combo);
      continue;
    }
    if (it.y > H + 6) {
      it.active = false;
      if (!isBad(it.kind)) {
        s.combo = 0;
        s.events.push('miss');
      }
    }
  }

  // sparks
  for (const p of s.sparks) {
    if (p.life <= 0) continue;
    p.life -= dt;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.vy += 60 * dt;
  }

  s.seed = rng.seed;
  return s;
}
