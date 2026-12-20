/**
 * "Suma 10" logic (pure). A 9-column grid of digits. Remove two digits that are equal or
 * add up to 10 when they are connected:
 * - next to each other horizontally, vertically or diagonally with only cleared cells between, or
 * - consecutive in reading order (end of a row continues at the start of the next one).
 * Rows that become empty disappear. "Agregar números" copies the remaining digits to the end.
 */
import { Rng } from '../../rng';
import type { Difficulty } from '../../types';

export const COLS = 9;
const MAX_CELLS = 540;

export interface Suma10State {
  /** Digits 1–9; 0 = cleared. Length need not be a multiple of COLS (last row may be partial). */
  cells: number[];
  stage: number;
  score: number;
  addsLeft: number;
  hintsLeft: number;
  seed: number;
  difficulty: Difficulty;
  pairs: number;
  /** Last removal gain (for the "+12" pop) and rows cleared. */
  lastGain: number;
  lastRows: number;
  status: 'playing' | 'over';
}

const ADDS: Record<Difficulty, number> = { facil: 6, normal: 5, dificil: 3 };
const HINTS: Record<Difficulty, number> = { facil: 5, normal: 3, dificil: 2 };

export const matches = (a: number, b: number) => a > 0 && b > 0 && (a === b || a + b === 10);

function stageCells(stage: number, rng: Rng): number[] {
  const count = Math.min(27 + (stage - 1) * 9, 54);
  const out: number[] = [];
  for (let i = 0; i < count; i++) {
    // Sprinkle easy pairs: ~30% of the time copy/complement the previous digit.
    const prev = out[i - 1];
    if (prev && rng.next() < 0.3) out.push(rng.next() < 0.5 ? prev : 10 - prev);
    else out.push(1 + rng.int(9));
  }
  return out;
}

export function newGame(difficulty: Difficulty, seed: number): Suma10State {
  const rng = new Rng(seed);
  const cells = stageCells(1, rng);
  return { cells, stage: 1, score: 0, addsLeft: ADDS[difficulty], hintsLeft: HINTS[difficulty], seed: rng.seed, difficulty, pairs: 0, lastGain: 0, lastRows: 0, status: 'playing' };
}

const rowOf = (i: number) => Math.floor(i / COLS);
const colOf = (i: number) => i % COLS;

function clearBetween(cells: number[], a: number, b: number, step: number): boolean {
  for (let k = a + step; k < b; k += step) if (cells[k]) return false;
  return true;
}

/** Are cells a and b connected (ignoring values)? */
export function connected(cells: number[], a: number, b: number): boolean {
  if (a === b || a < 0 || b < 0 || a >= cells.length || b >= cells.length) return false;
  if (a > b) [a, b] = [b, a];
  // reading order (covers same row + row wrap)
  if (clearBetween(cells, a, b, 1)) return true;
  const dr = rowOf(b) - rowOf(a);
  const dc = colOf(b) - colOf(a);
  if (dr === 0) return false;
  if (dc === 0) return clearBetween(cells, a, b, COLS);
  if (dc === dr) return clearBetween(cells, a, b, COLS + 1);
  if (dc === -dr) return clearBetween(cells, a, b, COLS - 1);
  return false;
}

export function canRemove(s: Suma10State, a: number, b: number): boolean {
  return s.status === 'playing' && matches(s.cells[a], s.cells[b]) && connected(s.cells, a, b);
}

/** First valid pair in reading order, or null. Only checks the nearest live neighbor in each direction. */
export function findPair(cells: number[]): [number, number] | null {
  for (let a = 0; a < cells.length; a++) {
    if (!cells[a]) continue;
    for (const step of [1, COLS - 1, COLS, COLS + 1]) {
      let b = a + step;
      while (b < cells.length) {
        if (step !== 1) {
          // diagonals must stay on the same diagonal line
          const dr = rowOf(b) - rowOf(a);
          const dc = colOf(b) - colOf(a);
          if ((step === COLS + 1 && dc !== dr) || (step === COLS - 1 && dc !== -dr)) break;
        }
        if (cells[b]) {
          if (matches(cells[a], cells[b])) return [a, b];
          break;
        }
        b += step;
      }
    }
  }
  return null;
}

/** Removes empty full rows; returns [cells, rowsRemoved]. */
function collapse(cells: number[]): [number[], number] {
  const out: number[] = [];
  let removed = 0;
  for (let r = 0; r * COLS < cells.length; r++) {
    const row = cells.slice(r * COLS, r * COLS + COLS);
    if (row.every((v) => !v)) removed++;
    else out.push(...row);
  }
  // drop trailing zeros so the last partial row stays tight
  while (out.length && !out[out.length - 1]) out.pop();
  return [out, removed];
}

function finishCheck(s: Suma10State): Suma10State {
  if (s.cells.length === 0) {
    const rng = new Rng(s.seed);
    const stage = s.stage + 1;
    return { ...s, stage, cells: stageCells(stage, rng), seed: rng.seed, score: s.score + 100 * s.stage, addsLeft: ADDS[s.difficulty], hintsLeft: s.hintsLeft + 1 };
  }
  if (!findPair(s.cells) && (s.addsLeft <= 0 || s.cells.filter(Boolean).length * 2 > MAX_CELLS)) return { ...s, status: 'over' };
  return s;
}

export function remove(s: Suma10State, a: number, b: number): Suma10State {
  if (!canRemove(s, a, b)) return s;
  const cells = s.cells.slice();
  const far = Math.abs(rowOf(a) - rowOf(b)) > 1 || (Math.abs(a - b) > 1 && rowOf(a) === rowOf(b));
  const gain = (cells[a] === cells[b] ? 10 : 12) + (far ? 4 : 0);
  cells[a] = 0;
  cells[b] = 0;
  const [collapsed, rows] = collapse(cells);
  const total = gain + rows * 20;
  return finishCheck({ ...s, cells: collapsed, score: s.score + total, pairs: s.pairs + 1, lastGain: total, lastRows: rows });
}

/** Appends every remaining digit (in reading order) to the end. */
export function addNumbers(s: Suma10State): Suma10State {
  if (s.status !== 'playing' || s.addsLeft <= 0) return s;
  const left = s.cells.filter(Boolean);
  if (!left.length || s.cells.length + left.length > MAX_CELLS) return s;
  return finishCheck({ ...s, cells: [...s.cells, ...left], addsLeft: s.addsLeft - 1, lastGain: 0, lastRows: 0 });
}

export function takeHint(s: Suma10State): { state: Suma10State; pair: [number, number] | null } {
  if (s.status !== 'playing' || s.hintsLeft <= 0) return { state: s, pair: null };
  const pair = findPair(s.cells);
  if (!pair) return { state: s, pair: null };
  return { state: { ...s, hintsLeft: s.hintsLeft - 1 }, pair };
}

export function isSuma10State(x: unknown): x is Suma10State {
  const s = x as Suma10State;
  return !!s && typeof s === 'object' && Array.isArray(s.cells) && typeof s.stage === 'number' && s.status === 'playing';
}

export function starsFor(s: Suma10State): number {
  return s.stage >= 4 ? 3 : s.stage >= 3 ? 2 : s.stage >= 2 ? 1 : 0;
}
