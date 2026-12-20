/**
 * Sudoku logic (pure). Sizes 4×4 (2×2 boxes), 6×6 (2×3 boxes) and 9×9 (3×3 boxes).
 * Generator: random full grid by backtracking, then removes clues while the puzzle keeps
 * a unique solution (solver counts up to 2). Attempts are bounded (one pass over cells).
 */
import { Rng } from '../../rng';
import type { Difficulty } from '../../types';

export type SudokuSize = 4 | 6 | 9;

export interface SudokuState {
  n: SudokuSize;
  /** Box rows × box cols. */
  br: number;
  bc: number;
  difficulty: Difficulty;
  /** Givens (0 = empty). */
  puzzle: number[];
  solution: number[];
  /** Current values (givens included). */
  values: number[];
  /** Pencil marks as bitmask (bit v = note v). */
  notes: number[];
  mistakes: number;
  hintsLeft: number;
  /** Elapsed seconds (stored for auto-save). */
  time: number;
  status: 'playing' | 'won' | 'lost';
}

export function boxDims(n: SudokuSize): [number, number] {
  return n === 4 ? [2, 2] : n === 6 ? [2, 3] : [3, 3];
}

const CLUES: Record<SudokuSize, Record<Difficulty, number>> = {
  4: { facil: 10, normal: 8, dificil: 6 },
  6: { facil: 22, normal: 17, dificil: 14 },
  9: { facil: 40, normal: 32, dificil: 26 },
};

export const MAX_MISTAKES = 3;

/** Peers (row, column, box) of every cell, excluding the cell. Cached per size. */
const peerCache = new Map<number, number[][]>();
export function peers(n: SudokuSize): number[][] {
  const cached = peerCache.get(n);
  if (cached) return cached;
  const [br, bc] = boxDims(n);
  const out: number[][] = [];
  for (let i = 0; i < n * n; i++) {
    const r = Math.floor(i / n);
    const c = i % n;
    const set = new Set<number>();
    for (let k = 0; k < n; k++) {
      set.add(r * n + k);
      set.add(k * n + c);
    }
    const r0 = Math.floor(r / br) * br;
    const c0 = Math.floor(c / bc) * bc;
    for (let y = 0; y < br; y++) for (let x = 0; x < bc; x++) set.add((r0 + y) * n + c0 + x);
    set.delete(i);
    out.push([...set]);
  }
  peerCache.set(n, out);
  return out;
}

function candidates(grid: number[], i: number, n: SudokuSize): number {
  let used = 0;
  for (const p of peers(n)[i]) if (grid[p]) used |= 1 << grid[p];
  let mask = 0;
  for (let v = 1; v <= n; v++) if (!(used & (1 << v))) mask |= 1 << v;
  return mask;
}

const bitCount = (m: number) => {
  let c = 0;
  while (m) {
    m &= m - 1;
    c++;
  }
  return c;
};

/** Counts solutions up to `limit` (MRV backtracking). Mutates and restores `grid`. */
export function countSolutions(grid: number[], n: SudokuSize, limit = 2): number {
  let best = -1;
  let bestMask = 0;
  let bestCount = 99;
  for (let i = 0; i < grid.length; i++) {
    if (grid[i]) continue;
    const m = candidates(grid, i, n);
    const c = bitCount(m);
    if (c === 0) return 0;
    if (c < bestCount) {
      best = i;
      bestMask = m;
      bestCount = c;
      if (c === 1) break;
    }
  }
  if (best < 0) return 1;
  let total = 0;
  for (let v = 1; v <= n; v++) {
    if (!(bestMask & (1 << v))) continue;
    grid[best] = v;
    total += countSolutions(grid, n, limit - total);
    grid[best] = 0;
    if (total >= limit) break;
  }
  return total;
}

function fill(grid: number[], n: SudokuSize, rng: Rng): boolean {
  const i = grid.indexOf(0);
  if (i < 0) return true;
  const m = candidates(grid, i, n);
  const vals = rng.shuffle(Array.from({ length: n }, (_, k) => k + 1).filter((v) => m & (1 << v)));
  for (const v of vals) {
    grid[i] = v;
    if (fill(grid, n, rng)) return true;
  }
  grid[i] = 0;
  return false;
}

export function generate(n: SudokuSize, difficulty: Difficulty, seed: number): { puzzle: number[]; solution: number[] } {
  const rng = new Rng(seed);
  const solution = new Array(n * n).fill(0);
  fill(solution, n, rng);
  const puzzle = solution.slice();
  const target = CLUES[n][difficulty];
  let clues = n * n;
  for (const i of rng.shuffle(Array.from({ length: n * n }, (_, k) => k))) {
    if (clues <= target) break;
    const keep = puzzle[i];
    puzzle[i] = 0;
    if (countSolutions(puzzle, n, 2) !== 1) puzzle[i] = keep;
    else clues--;
  }
  return { puzzle, solution };
}

export function newGame(n: SudokuSize, difficulty: Difficulty, seed: number): SudokuState {
  const { puzzle, solution } = generate(n, difficulty, seed);
  const [br, bc] = boxDims(n);
  return {
    n,
    br,
    bc,
    difficulty,
    puzzle,
    solution,
    values: puzzle.slice(),
    notes: new Array(n * n).fill(0),
    mistakes: 0,
    hintsLeft: 3,
    time: 0,
    status: 'playing',
  };
}

const solved = (s: SudokuState) => s.values.every((v, i) => v === s.solution[i]);

function clearPeerNotes(notes: number[], n: SudokuSize, i: number, v: number) {
  for (const p of peers(n)[i]) notes[p] &= ~(1 << v);
}

/** Places a value (0 clears). Wrong values count a mistake (and lose on difícil after 3). */
export function place(s: SudokuState, i: number, v: number): SudokuState {
  if (s.status !== 'playing' || s.puzzle[i] || v < 0 || v > s.n) return s;
  if (s.values[i] === v) return s;
  if (s.values[i] && s.values[i] === s.solution[i]) return s; // correct cells are locked
  const values = s.values.slice();
  const notes = s.notes.slice();
  values[i] = v;
  notes[i] = 0;
  let mistakes = s.mistakes;
  if (v && v !== s.solution[i]) mistakes++;
  if (v && v === s.solution[i]) clearPeerNotes(notes, s.n, i, v);
  const next: SudokuState = { ...s, values, notes, mistakes };
  if (solved(next)) next.status = 'won';
  else if (s.difficulty === 'dificil' && mistakes >= MAX_MISTAKES) next.status = 'lost';
  return next;
}

export function toggleNote(s: SudokuState, i: number, v: number): SudokuState {
  if (s.status !== 'playing' || s.puzzle[i] || (s.values[i] && s.values[i] === s.solution[i]) || v < 1 || v > s.n) return s;
  const notes = s.notes.slice();
  const values = s.values.slice();
  values[i] = 0;
  notes[i] ^= 1 << v;
  return { ...s, notes, values };
}

/** Reveals the correct value at `i` (or the first empty/wrong cell if `i` is already right). */
export function hint(s: SudokuState, i: number | null): { state: SudokuState; cell: number } | null {
  if (s.status !== 'playing' || s.hintsLeft <= 0) return null;
  const needs = (k: number) => s.values[k] !== s.solution[k];
  const cell = i !== null && needs(i) ? i : s.values.findIndex((_, k) => needs(k));
  if (cell < 0) return null;
  const values = s.values.slice();
  const notes = s.notes.slice();
  values[cell] = s.solution[cell];
  notes[cell] = 0;
  clearPeerNotes(notes, s.n, cell, s.solution[cell]);
  const next: SudokuState = { ...s, values, notes, hintsLeft: s.hintsLeft - 1 };
  if (solved(next)) next.status = 'won';
  return { state: next, cell };
}

/** How many correct copies of each value are on the board (index = value). */
export function placedCounts(s: SudokuState): number[] {
  const out = new Array(s.n + 1).fill(0);
  s.values.forEach((v, i) => {
    if (v && v === s.solution[i]) out[v]++;
  });
  return out;
}

export function isSudokuState(x: unknown): x is SudokuState {
  const s = x as SudokuState;
  return !!s && typeof s === 'object' && [4, 6, 9].includes(s.n) && Array.isArray(s.values) && s.values.length === s.n * s.n && s.status === 'playing';
}

export function starsFor(s: SudokuState): number {
  if (s.status !== 'won') return 0;
  const used = 3 - s.hintsLeft;
  if (s.mistakes === 0 && used === 0) return 3;
  if (s.mistakes + used <= 2) return 2;
  return 1;
}
