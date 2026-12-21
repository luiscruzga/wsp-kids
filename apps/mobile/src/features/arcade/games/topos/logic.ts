/**
 * "Topos traviesos": pure, deterministic whack-a-critter simulation (no React, no clocks).
 * One `ToposBoard` per player; boards built from the same seed get the same critters, so a
 * 2-player split screen is fair. `stepBoard` mutates and returns the board.
 */
import { Rng } from '../../rng';
import type { Difficulty } from '../../types';

export const HOLES = 9;
export const ROUND = 60;

/** -1 empty · 0 Topito · 1 Topito dorado · 2 Pinchito (¡no lo toques!) */
export type Kind = -1 | 0 | 1 | 2;
export const TOPITO = 0;
export const ORO = 1;
export const PINCHITO = 2;
export const POINTS = [10, 50, -20] as const;

export type HolePhase = 'empty' | 'up' | 'bonked' | 'hiding';

export interface Hole {
  kind: Kind;
  phase: HolePhase;
  /** Seconds left in the current phase. */
  t: number;
  /** Increments on every new critter (UI keys animations on it). */
  gen: number;
}

export type ToposEvent =
  | { type: 'pop'; hole: number; kind: Kind }
  | { type: 'hit'; hole: number; kind: Kind; points: number; combo: number }
  | { type: 'escape'; hole: number; kind: Kind }
  | { type: 'miss'; hole: number };

export interface ToposBoard {
  seed: number;
  difficulty: Difficulty;
  time: number;
  holes: Hole[];
  spawnIn: number;
  score: number;
  combo: number;
  bestCombo: number;
  hits: number;
  bonks: number;
  events: ToposEvent[];
  over: boolean;
}

export const DIFF = {
  facil: { up: 1.8, every: 0.95, spike: 0.06, gold: 0.08 },
  normal: { up: 1.3, every: 0.75, spike: 0.12, gold: 0.07 },
  dificil: { up: 0.95, every: 0.55, spike: 0.18, gold: 0.06 },
} as const;

export function initBoard(seed: number, difficulty: Difficulty): ToposBoard {
  return {
    seed,
    difficulty,
    time: ROUND,
    holes: Array.from({ length: HOLES }, () => ({ kind: -1 as Kind, phase: 'empty' as HolePhase, t: 0, gen: 0 })),
    spawnIn: 0.8,
    score: 0,
    combo: 0,
    bestCombo: 0,
    hits: 0,
    bonks: 0,
    events: [],
    over: false,
  };
}

/** Pace ramps up a bit toward the end (×1 → ×0.8). */
const pace = (b: ToposBoard) => 0.8 + 0.2 * (b.time / ROUND);

function spawn(b: ToposBoard) {
  const rng = new Rng(b.seed);
  const free = b.holes.map((h, i) => (h.phase === 'empty' ? i : -1)).filter((i) => i >= 0);
  if (free.length) {
    const i = rng.pick(free);
    const d = DIFF[b.difficulty];
    const r = rng.next();
    const kind: Kind = r < d.spike ? PINCHITO : r < d.spike + d.gold ? ORO : TOPITO;
    const h = b.holes[i];
    h.kind = kind;
    h.phase = 'up';
    h.t = d.up * pace(b) * (kind === ORO ? 0.75 : kind === PINCHITO ? 1.2 : 1);
    h.gen += 1;
    b.events.push({ type: 'pop', hole: i, kind });
  }
  // Two at once sometimes (more often later)
  const extra = rng.next() < 0.25 + 0.25 * (1 - b.time / ROUND);
  b.spawnIn = DIFF[b.difficulty].every * pace(b) * (extra ? 0.45 : 1) * (0.8 + rng.next() * 0.4);
  b.seed = rng.seed;
}

export function stepBoard(b: ToposBoard, dt: number): ToposBoard {
  if (b.over) return b;
  b.time = Math.max(0, b.time - dt);
  for (let i = 0; i < HOLES; i++) {
    const h = b.holes[i];
    if (h.phase === 'empty') continue;
    h.t -= dt;
    if (h.t > 0) continue;
    if (h.phase === 'up') {
      if (h.kind !== PINCHITO) {
        b.events.push({ type: 'escape', hole: i, kind: h.kind });
        if (h.kind === TOPITO) b.combo = 0;
      }
      h.phase = 'hiding';
      h.t = 0.22;
    } else {
      h.phase = 'empty';
      h.kind = -1;
    }
  }
  if (b.time > 0.6) {
    b.spawnIn -= dt;
    if (b.spawnIn <= 0) spawn(b);
  }
  if (b.time <= 0) {
    b.over = true;
  }
  return b;
}

/** A tap on hole `i`. */
export function whack(b: ToposBoard, i: number): ToposBoard {
  if (b.over || i < 0 || i >= HOLES) return b;
  const h = b.holes[i];
  if (h.phase !== 'up') {
    b.events.push({ type: 'miss', hole: i });
    return b;
  }
  const kind = h.kind;
  let points: number;
  if (kind === PINCHITO) {
    b.combo = 0;
    b.bonks += 1;
    points = POINTS[PINCHITO];
  } else {
    b.combo += 1;
    b.bestCombo = Math.max(b.bestCombo, b.combo);
    b.hits += 1;
    points = POINTS[kind as 0 | 1] * (1 + Math.floor(b.combo / 5));
  }
  b.score = Math.max(0, b.score + points);
  h.phase = 'bonked';
  h.t = 0.55;
  b.events.push({ type: 'hit', hole: i, kind, points, combo: b.combo });
  return b;
}

/** Bot reaction (seconds after a critter pops) and its chance to bonk a Pinchito by mistake. */
export const BOT = { facil: { react: 1.1, oops: 0.2, skip: 0.5 }, normal: { react: 0.8, oops: 0.12, skip: 0.35 }, dificil: { react: 0.5, oops: 0.06, skip: 0.15 } } as const;

/** Deterministic hash in [0,1) for bot decisions. */
export function noise(a: number, b: number): number {
  let h = (Math.imul(a | 0, 374761393) + Math.imul(b | 0, 668265263)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/** Holes the bot whacks this step (pure: decided from hole gen + elapsed up time). */
export function botWhacks(b: ToposBoard, difficulty: Difficulty): number[] {
  const cfg = BOT[difficulty];
  const out: number[] = [];
  const upTime = DIFF[b.difficulty].up;
  b.holes.forEach((h, i) => {
    if (h.phase !== 'up') return;
    const elapsed = upTime * pace(b) - h.t;
    const r = noise(h.gen * 31 + i, 7919);
    const react = cfg.react * (0.7 + r * 0.6);
    if (elapsed < react) return;
    if (h.kind === PINCHITO) {
      if (r < cfg.oops) out.push(i);
      return;
    }
    if (r > cfg.skip || h.kind === ORO) out.push(i);
  });
  return out;
}

export function starsFor(score: number): number {
  return score >= 900 ? 3 : score >= 500 ? 2 : score >= 200 ? 1 : 0;
}
