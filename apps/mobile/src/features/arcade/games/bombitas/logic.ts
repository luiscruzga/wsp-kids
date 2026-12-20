/** Busca bombitas (minesweeper). Pure logic. */
import { Rng } from '../../rng';

export type Status = 'ready' | 'playing' | 'won' | 'lost';

export interface BombState {
  cols: number;
  rows: number;
  mineCount: number;
  /** null until the first tap (first tap is always safe). */
  mines: boolean[] | null;
  revealed: boolean[];
  flags: boolean[];
  status: Status;
  seed: number;
  exploded: number;
  /** Seconds played (the UI ticks it, kept here so saved games resume). */
  time: number;
}

export const SIZES: Record<string, { cols: number; rows: number; mines: number }> = {
  chico: { cols: 8, rows: 8, mines: 9 },
  medio: { cols: 9, rows: 12, mines: 18 },
  grande: { cols: 12, rows: 16, mines: 36 },
};

export function createBoard(size: string, seed: number): BombState {
  const s = SIZES[size] ?? SIZES.chico;
  const n = s.cols * s.rows;
  return {
    cols: s.cols,
    rows: s.rows,
    mineCount: s.mines,
    mines: null,
    revealed: new Array(n).fill(false),
    flags: new Array(n).fill(false),
    status: 'ready',
    seed,
    exploded: -1,
    time: 0,
  };
}

export function neighbors(st: { cols: number; rows: number }, i: number): number[] {
  const x = i % st.cols;
  const y = Math.floor(i / st.cols);
  const out: number[] = [];
  for (let dy = -1; dy <= 1; dy++)
    for (let dx = -1; dx <= 1; dx++) {
      if (!dx && !dy) continue;
      const nx = x + dx;
      const ny = y + dy;
      if (nx >= 0 && ny >= 0 && nx < st.cols && ny < st.rows) out.push(ny * st.cols + nx);
    }
  return out;
}

export function placeMines(st: BombState, safe: number): boolean[] {
  const n = st.cols * st.rows;
  const forbidden = new Set([safe, ...neighbors(st, safe)]);
  // On tiny boards keep at least the safe cell itself free.
  const candidates = Array.from({ length: n }, (_, i) => i).filter((i) => !forbidden.has(i));
  const pool = candidates.length >= st.mineCount ? candidates : Array.from({ length: n }, (_, i) => i).filter((i) => i !== safe);
  const rng = new Rng(st.seed);
  const chosen = rng.shuffle(pool).slice(0, st.mineCount);
  const mines = new Array(n).fill(false);
  chosen.forEach((i) => (mines[i] = true));
  return mines;
}

export function countAround(st: BombState, i: number): number {
  if (!st.mines) return 0;
  return neighbors(st, i).filter((j) => st.mines![j]).length;
}

function checkWin(st: BombState): BombState {
  if (!st.mines) return st;
  const n = st.cols * st.rows;
  for (let i = 0; i < n; i++) if (!st.mines[i] && !st.revealed[i]) return st;
  return { ...st, status: 'won', flags: st.mines.slice() };
}

/** Reveal a cell (flood fill on zeros). Returns the same object if nothing changes. */
export function reveal(st: BombState, i: number): BombState {
  if (st.status === 'won' || st.status === 'lost') return st;
  if (st.revealed[i] || st.flags[i]) return st;
  const mines = st.mines ?? placeMines(st, i);
  let next: BombState = { ...st, mines, status: 'playing', revealed: st.revealed.slice() };
  if (mines[i]) {
    const revealed = next.revealed.map((r, j) => r || mines[j]);
    return { ...next, revealed, status: 'lost', exploded: i };
  }
  const stack = [i];
  while (stack.length) {
    const c = stack.pop()!;
    if (next.revealed[c] || next.flags[c]) continue;
    next.revealed[c] = true;
    if (countAround(next, c) === 0) for (const j of neighbors(next, c)) if (!next.revealed[j] && !mines[j]) stack.push(j);
  }
  next = checkWin(next);
  return next;
}

/** Tapping a revealed number whose flags are complete opens its other neighbors ("chord"). */
export function chord(st: BombState, i: number): BombState {
  if (st.status !== 'playing' || !st.revealed[i] || !st.mines) return st;
  const ns = neighbors(st, i);
  const flags = ns.filter((j) => st.flags[j]).length;
  if (flags !== countAround(st, i) || flags === 0) return st;
  let next = st;
  for (const j of ns) if (!next.revealed[j] && !next.flags[j]) next = reveal(next, j);
  return next;
}

export function toggleFlag(st: BombState, i: number): BombState {
  if (st.status === 'won' || st.status === 'lost' || st.revealed[i]) return st;
  const flags = st.flags.slice();
  flags[i] = !flags[i];
  return { ...st, flags };
}

export const flagsUsed = (st: BombState) => st.flags.filter(Boolean).length;

export function starsFor(size: string, seconds: number): number {
  const target = size === 'grande' ? 300 : size === 'medio' ? 150 : 60;
  return seconds <= target ? 3 : seconds <= target * 2 ? 2 : 1;
}
