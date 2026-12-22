/**
 * "Torre Altísima": stacking game. A block slides side to side; dropping it trims the part
 * that hangs over the tower. Perfect drops keep the width (and three in a row make it grow).
 * Solo: build until you miss. Turnos (2–4): players alternate one drop each; whoever misses
 * keeps their tower; the tallest tower wins. Pure and deterministic (no RNG needed besides
 * colors, which come from the seed).
 */
import { Rng } from '../../rng';
import type { Difficulty } from '../../types';

export const TW = 100;
export const BH = 8;
export const MAX_FLOORS = 40;
/** How far the sliding block goes past the tower edges (so kids see the whole block). */
export const SLIDE_PAST = 6;

export interface Block {
  x: number; // center
  w: number;
  color: number;
}
export interface Tower {
  blocks: Block[];
  out: boolean;
  score: number;
  combo: number;
  bestCombo: number;
  perfects: number;
}

export type TowerEventType = 'perfect' | 'trim' | 'grow' | 'miss' | 'milestone' | 'turn' | 'over';
export interface TowerEvent {
  type: TowerEventType;
  player: number;
  /** Cut piece / block center and width. */
  x: number;
  w: number;
  floor: number;
  value?: number;
}

export interface TowerState {
  seed: number;
  difficulty: Difficulty;
  towers: Tower[];
  current: number;
  /** Moving block. */
  mx: number;
  mw: number;
  dir: 1 | -1;
  over: boolean;
  events: TowerEvent[];
}

export const DIFF = {
  facil: { base: 48, speed: 26, ramp: 0.012, perfect: 3.2 },
  normal: { base: 40, speed: 38, ramp: 0.02, perfect: 2.2 },
  dificil: { base: 34, speed: 50, ramp: 0.025, perfect: 1.5 },
} as const;

export const COLOR_COUNT = 6;

export function initTower(players: number, seed: number, difficulty: Difficulty): TowerState {
  const d = DIFF[difficulty];
  const rng = new Rng(seed);
  const towers: Tower[] = Array.from({ length: Math.max(1, Math.min(4, players)) }, () => ({
    blocks: [{ x: TW / 2, w: d.base, color: rng.int(COLOR_COUNT) }],
    out: false,
    score: 0,
    combo: 0,
    bestCombo: 0,
    perfects: 0,
  }));
  const s: TowerState = { seed: rng.seed, difficulty, towers, current: 0, mx: 0, mw: d.base, dir: 1, over: false, events: [] };
  spawnMoving(s);
  return s;
}

export const floors = (t: Tower) => t.blocks.length - 1;
export const topOf = (t: Tower) => t.blocks[t.blocks.length - 1];

export function slideSpeed(s: TowerState): number {
  const d = DIFF[s.difficulty];
  const t = s.towers[s.current];
  return d.speed * (1 + Math.min(1.2, floors(t) * d.ramp * 4));
}

function spawnMoving(s: TowerState) {
  const t = s.towers[s.current];
  const top = topOf(t);
  s.mw = top.w;
  const fromLeft = floors(t) % 2 === 0;
  s.mx = fromLeft ? s.mw / 2 : TW - s.mw / 2;
  s.dir = fromLeft ? 1 : -1;
}

export function stepTower(s: TowerState, dt: number): TowerState {
  if (s.over) return s;
  const v = slideSpeed(s);
  s.mx += s.dir * v * dt;
  const half = s.mw / 2;
  // slide a bit past the edges so kids see the whole block
  const lo = half - SLIDE_PAST;
  const hi = TW - half + SLIDE_PAST;
  if (s.mx > hi) {
    s.mx = hi;
    s.dir = -1;
  } else if (s.mx < lo) {
    s.mx = lo;
    s.dir = 1;
  }
  return s;
}

function nextTurn(s: TowerState) {
  const n = s.towers.length;
  for (let k = 1; k <= n; k++) {
    const i = (s.current + k) % n;
    if (!s.towers[i].out) {
      const changed = i !== s.current;
      s.current = i;
      spawnMoving(s);
      if (changed) s.events.push({ type: 'turn', player: i, x: 0, w: 0, floor: floors(s.towers[i]) });
      return;
    }
  }
  s.over = true;
  s.events.push({ type: 'over', player: s.current, x: 0, w: 0, floor: 0 });
}

/** Drop the moving block. */
export function drop(s: TowerState): TowerState {
  if (s.over) return s;
  const d = DIFF[s.difficulty];
  const p = s.current;
  const t = s.towers[p];
  const top = topOf(t);
  const floor = floors(t) + 1;
  const rng = new Rng(s.seed);
  const color = rng.int(COLOR_COUNT);
  s.seed = rng.seed;
  const l = Math.max(s.mx - s.mw / 2, top.x - top.w / 2);
  const r = Math.min(s.mx + s.mw / 2, top.x + top.w / 2);
  const overlap = r - l;
  if (overlap <= 0.5) {
    t.out = true;
    t.combo = 0;
    s.events.push({ type: 'miss', player: p, x: s.mx, w: s.mw, floor });
    nextTurn(s);
    return s;
  }
  if (Math.abs(s.mx - top.x) <= d.perfect) {
    t.combo += 1;
    t.perfects += 1;
    t.bestCombo = Math.max(t.bestCombo, t.combo);
    let w = top.w;
    if (t.combo % 3 === 0 && w < d.base) {
      w = Math.min(d.base, w + 4);
      s.events.push({ type: 'grow', player: p, x: top.x, w, floor });
    }
    t.blocks.push({ x: top.x, w, color });
    const bonus = 15 * t.combo;
    t.score += 10 + bonus;
    s.events.push({ type: 'perfect', player: p, x: top.x, w, floor, value: 10 + bonus });
  } else {
    t.combo = 0;
    const cx = (l + r) / 2;
    t.blocks.push({ x: cx, w: overlap, color });
    t.score += 10;
    // the cut piece
    const cutL = s.mx - s.mw / 2 < l;
    const cw = s.mw - overlap;
    const cutX = cutL ? l - cw / 2 : r + cw / 2;
    s.events.push({ type: 'trim', player: p, x: cutX, w: cw, floor, value: 10 });
  }
  if (floor % 10 === 0) s.events.push({ type: 'milestone', player: p, x: 0, w: 0, floor });
  if (floor >= MAX_FLOORS) t.out = true;
  nextTurn(s);
  return s;
}

export function towerRanking(s: TowerState): number[] {
  return s.towers.map((_, i) => i).sort((a, b) => floors(s.towers[b]) - floors(s.towers[a]) || s.towers[b].score - s.towers[a].score);
}
