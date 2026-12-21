/**
 * "Gotitas": bubble-shooter-like color matcher. Pure and deterministic.
 *
 * Grid: offset hex rows. Even rows have COLS cells, odd rows COLS-1 and are shifted right by
 * one radius. Units: bubble radius = 1, world width = 2 × COLS. Row r is drawn at
 * y = 1 + (r + drop) × ROW_H, where `drop` grows when the ceiling lowers.
 */
import { Rng } from '../../rng';
import type { Difficulty } from '../../types';

export const COLS = 8;
export const ROWS = 14;
export const W = COLS * 2;
export const ROW_H = Math.sqrt(3);
/** A bubble reaching this row (after drop) ends the game. */
export const DANGER_ROW = 11;
export const H = 1 + DANGER_ROW * ROW_H + 4.2;
export const SHOOTER = { x: W / 2, y: H - 1.6 };

export const DIFF = {
  facil: { colors: 4, rows: 4, every: 8, preview: 40 },
  normal: { colors: 5, rows: 5, every: 6, preview: 16 },
  dificil: { colors: 6, rows: 6, every: 5, preview: 9 },
} as const;

export interface GotitasState {
  seed: number;
  difficulty: Difficulty;
  /** grid[r][c] color index or -1. Odd rows ignore the last column. */
  grid: number[][];
  drop: number;
  current: number;
  next: number;
  shots: number;
  /** Shots since the last pop (the ceiling lowers when it reaches `every`). */
  dry: number;
  score: number;
  popped: number;
  over: boolean;
  won: boolean;
}

export const rowLen = (r: number) => (r % 2 === 0 ? COLS : COLS - 1);
export const inGrid = (r: number, c: number) => r >= 0 && r < ROWS && c >= 0 && c < rowLen(r);

export function cellCenter(r: number, c: number, drop: number): { x: number; y: number } {
  return { x: 1 + 2 * c + (r % 2 === 1 ? 1 : 0), y: 1 + (r + drop) * ROW_H };
}

export function neighbors(r: number, c: number): [number, number][] {
  const odd = r % 2 === 1;
  const list: [number, number][] = odd
    ? [
        [r, c - 1],
        [r, c + 1],
        [r - 1, c],
        [r - 1, c + 1],
        [r + 1, c],
        [r + 1, c + 1],
      ]
    : [
        [r, c - 1],
        [r, c + 1],
        [r - 1, c - 1],
        [r - 1, c],
        [r + 1, c - 1],
        [r + 1, c],
      ];
  return list.filter(([a, b]) => inGrid(a, b));
}

function colorsOnBoard(grid: number[][]): number[] {
  const set = new Set<number>();
  grid.forEach((row, r) => row.forEach((v, c) => c < rowLen(r) && v >= 0 && set.add(v)));
  return [...set].sort((a, b) => a - b);
}

function pickColor(rng: Rng, grid: number[][], n: number): number {
  const on = colorsOnBoard(grid);
  return on.length ? rng.pick(on) : rng.int(n);
}

export function initGotitas(seed: number, difficulty: Difficulty): GotitasState {
  const cfg = DIFF[difficulty];
  const rng = new Rng(seed);
  const grid = Array.from({ length: ROWS }, (_, r) =>
    Array.from({ length: COLS }, (_, c) => {
      if (r >= cfg.rows || c >= rowLen(r)) return -1;
      // small same-color clumps so early pops happen
      if (c > 0 && rng.next() < 0.35) return -2;
      return rng.int(cfg.colors);
    }),
  );
  // resolve "same as left" markers
  for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) if (grid[r][c] === -2) grid[r][c] = grid[r][c - 1];
  const current = pickColor(rng, grid, cfg.colors);
  const next = pickColor(rng, grid, cfg.colors);
  return { seed: rng.seed, difficulty, grid, drop: 0, current, next, shots: 0, dry: 0, score: 0, popped: 0, over: false, won: false };
}

/** Clamps an aim angle (radians, 0 = straight up, negative = left) to a playable cone. */
export const MAX_AIM = (80 * Math.PI) / 180;
export const clampAim = (a: number) => Math.max(-MAX_AIM, Math.min(MAX_AIM, a));

export interface ShotPath {
  points: { x: number; y: number }[];
  /** Where it snaps, or null if the shot found no spot (shouldn't happen). */
  cell: { r: number; c: number } | null;
  length: number;
}

/** Marches the shot from the shooter with wall bounces until it touches a bubble or the ceiling. */
export function tracePath(s: GotitasState, aim: number): ShotPath {
  const a = clampAim(aim);
  let x = SHOOTER.x;
  let y = SHOOTER.y;
  let dx = Math.sin(a);
  let dy = -Math.cos(a);
  const pts = [{ x, y }];
  const stepLen = 0.1;
  const ceiling = 1 + s.drop * ROW_H;
  let length = 0;
  for (let i = 0; i < 4000; i++) {
    x += dx * stepLen;
    y += dy * stepLen;
    length += stepLen;
    if (x < 1) {
      x = 2 - x;
      dx = -dx;
      pts.push({ x: 1, y });
    } else if (x > W - 1) {
      x = 2 * (W - 1) - x;
      dx = -dx;
      pts.push({ x: W - 1, y });
    }
    if (y <= ceiling) {
      pts.push({ x, y: ceiling });
      return { points: pts, cell: snap(s, x, ceiling), length };
    }
    if (hits(s, x, y)) {
      pts.push({ x, y });
      return { points: pts, cell: snap(s, x, y), length };
    }
  }
  return { points: pts, cell: null, length };
}

function hits(s: GotitasState, x: number, y: number): boolean {
  for (let r = 0; r < ROWS; r++)
    for (let c = 0; c < rowLen(r); c++) {
      if (s.grid[r][c] < 0) continue;
      const p = cellCenter(r, c, s.drop);
      const dx = p.x - x;
      const dy = p.y - y;
      if (dx * dx + dy * dy < 1.75 * 1.75) return true;
    }
  return false;
}

/** Nearest empty cell that is attached (top row or next to a bubble). */
export function snap(s: GotitasState, x: number, y: number): { r: number; c: number } | null {
  let best: { r: number; c: number } | null = null;
  let bestD = Infinity;
  for (let r = 0; r < ROWS; r++)
    for (let c = 0; c < rowLen(r); c++) {
      if (s.grid[r][c] >= 0) continue;
      const attached = r === 0 || neighbors(r, c).some(([a, b]) => s.grid[a][b] >= 0);
      if (!attached) continue;
      const p = cellCenter(r, c, s.drop);
      const d = (p.x - x) ** 2 + (p.y - y) ** 2;
      if (d < bestD) {
        bestD = d;
        best = { r, c };
      }
    }
  return best;
}

function cluster(grid: number[][], r: number, c: number): [number, number][] {
  const color = grid[r][c];
  const seen = new Set<string>([`${r},${c}`]);
  const out: [number, number][] = [[r, c]];
  for (let i = 0; i < out.length; i++) {
    for (const [a, b] of neighbors(out[i][0], out[i][1])) {
      const k = `${a},${b}`;
      if (seen.has(k) || grid[a][b] !== color) continue;
      seen.add(k);
      out.push([a, b]);
    }
  }
  return out;
}

/** Bubbles not connected to the top row. */
export function floating(grid: number[][]): [number, number][] {
  const seen = new Set<string>();
  const stack: [number, number][] = [];
  for (let c = 0; c < rowLen(0); c++)
    if (grid[0][c] >= 0) {
      seen.add(`0,${c}`);
      stack.push([0, c]);
    }
  while (stack.length) {
    const [r, c] = stack.pop()!;
    for (const [a, b] of neighbors(r, c)) {
      const k = `${a},${b}`;
      if (seen.has(k) || grid[a][b] < 0) continue;
      seen.add(k);
      stack.push([a, b]);
    }
  }
  const out: [number, number][] = [];
  for (let r = 0; r < ROWS; r++) for (let c = 0; c < rowLen(r); c++) if (grid[r][c] >= 0 && !seen.has(`${r},${c}`)) out.push([r, c]);
  return out;
}

export interface ShotResult {
  state: GotitasState;
  placed: { r: number; c: number; color: number } | null;
  popped: { r: number; c: number; color: number }[];
  dropped: { r: number; c: number; color: number }[];
  /** The ceiling came down one row. */
  lowered: boolean;
  points: number;
}

/** Fires the current bubble at `aim`. Pure: returns a new state. */
export function shoot(s: GotitasState, aim: number): ShotResult {
  if (s.over) return { state: s, placed: null, popped: [], dropped: [], lowered: false, points: 0 };
  const path = tracePath(s, aim);
  return placeAt(s, path.cell);
}

export function placeAt(s: GotitasState, cell: { r: number; c: number } | null): ShotResult {
  const cfg = DIFF[s.difficulty];
  const grid = s.grid.map((row) => row.slice());
  const rng = new Rng(s.seed);
  let popped: ShotResult['popped'] = [];
  let dropped: ShotResult['dropped'] = [];
  let placed: ShotResult['placed'] = null;
  if (cell) {
    grid[cell.r][cell.c] = s.current;
    placed = { ...cell, color: s.current };
    const cl = cluster(grid, cell.r, cell.c);
    if (cl.length >= 3) {
      popped = cl.map(([r, c]) => ({ r, c, color: grid[r][c] }));
      cl.forEach(([r, c]) => (grid[r][c] = -1));
      dropped = floating(grid).map(([r, c]) => ({ r, c, color: grid[r][c] }));
      dropped.forEach(({ r, c }) => (grid[r][c] = -1));
    }
  }
  const points = popped.length * 10 + dropped.length * 20 + (popped.length >= 5 ? 30 : 0);
  const shots = s.shots + 1;
  let dry = popped.length ? 0 : s.dry + 1;
  let drop = s.drop;
  let lowered = false;
  if (dry >= cfg.every) {
    drop += 1;
    dry = 0;
    lowered = true;
  }
  const remaining = colorsOnBoard(grid);
  const won = remaining.length === 0;
  let lowest = -1;
  for (let r = 0; r < ROWS; r++) for (let c = 0; c < rowLen(r); c++) if (grid[r][c] >= 0) lowest = r;
  const lost = !won && (lowest + drop >= DANGER_ROW || (cell === null && !won));
  const current = remaining.includes(s.next) || won ? s.next : pickColor(rng, grid, cfg.colors);
  const next = pickColor(rng, grid, cfg.colors);
  const state: GotitasState = {
    ...s,
    seed: rng.seed,
    grid,
    drop,
    current,
    next,
    shots,
    dry,
    score: s.score + points + (won ? 200 : 0),
    popped: s.popped + popped.length + dropped.length,
    over: won || lost,
    won,
  };
  return { state, placed, popped, dropped, lowered, points };
}

/** Swap current and next (free). */
export function swap(s: GotitasState): GotitasState {
  return s.over ? s : { ...s, current: s.next, next: s.current };
}

export function countBubbles(s: GotitasState): number {
  let n = 0;
  for (let r = 0; r < ROWS; r++) for (let c = 0; c < rowLen(r); c++) if (s.grid[r][c] >= 0) n++;
  return n;
}

export function starsFor(s: GotitasState): number {
  if (!s.won) return s.popped >= 20 ? 1 : 0;
  return s.shots <= 30 ? 3 : s.shots <= 50 ? 2 : 1;
}
