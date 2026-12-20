import type { Outcome, TurnBasedGame } from '../../engine/turn';
import { rand, randInt } from '../../rng';
import type { Difficulty } from '../../types';

export const COLS = 7;
export const ROWS = 6;

export interface CuatroState {
  /** Row-major, row 0 is the top. -1 empty, otherwise player index (0/1). */
  board: number[];
  turn: number;
  winner: number | null;
  winLine: number[] | null;
  draw: boolean;
  last: number | null;
  seed: number;
}
export interface CuatroAction {
  col: number;
}

const idx = (r: number, c: number) => r * COLS + c;

/** All 4-cell windows (69 for 7×6). */
export const WINDOWS: number[][] = (() => {
  const out: number[][] = [];
  const dirs = [
    [0, 1],
    [1, 0],
    [1, 1],
    [1, -1],
  ];
  for (let r = 0; r < ROWS; r++)
    for (let c = 0; c < COLS; c++)
      for (const [dr, dc] of dirs) {
        const er = r + dr * 3;
        const ec = c + dc * 3;
        if (er < 0 || er >= ROWS || ec < 0 || ec >= COLS) continue;
        out.push([0, 1, 2, 3].map((k) => idx(r + dr * k, c + dc * k)));
      }
  return out;
})();

export function findWin(b: number[]): { winner: number; line: number[] } | null {
  for (const w of WINDOWS) {
    const v = b[w[0]];
    if (v >= 0 && v === b[w[1]] && v === b[w[2]] && v === b[w[3]]) return { winner: v, line: w };
  }
  return null;
}

/** Row a piece would land in, or -1 if the column is full. */
export function dropRow(b: number[], col: number): number {
  for (let r = ROWS - 1; r >= 0; r--) if (b[idx(r, col)] < 0) return r;
  return -1;
}

const ORDER = [3, 2, 4, 1, 5, 0, 6];

function evaluate(b: number[], me: number): number {
  let score = 0;
  for (let r = 0; r < ROWS; r++) {
    if (b[idx(r, 3)] === me) score += 3;
    else if (b[idx(r, 3)] === 1 - me) score -= 3;
  }
  for (const w of WINDOWS) {
    let mine = 0;
    let theirs = 0;
    for (const i of w) {
      if (b[i] === me) mine++;
      else if (b[i] === 1 - me) theirs++;
    }
    if (mine && theirs) continue;
    if (mine === 3) score += 5;
    else if (mine === 2) score += 2;
    if (theirs === 3) score -= 6;
    else if (theirs === 2) score -= 2;
  }
  return score;
}

function search(b: number[], depth: number, alpha: number, beta: number, toMove: number, me: number, ply: number): number {
  const w = findWin(b);
  if (w) return w.winner === me ? 100000 - ply : -100000 + ply;
  if (depth === 0) return evaluate(b, me);
  let any = false;
  if (toMove === me) {
    let best = -Infinity;
    for (const c of ORDER) {
      const r = dropRow(b, c);
      if (r < 0) continue;
      any = true;
      b[idx(r, c)] = toMove;
      best = Math.max(best, search(b, depth - 1, alpha, beta, 1 - toMove, me, ply + 1));
      b[idx(r, c)] = -1;
      alpha = Math.max(alpha, best);
      if (alpha >= beta) break;
    }
    return any ? best : 0;
  }
  let best = Infinity;
  for (const c of ORDER) {
    const r = dropRow(b, c);
    if (r < 0) continue;
    any = true;
    b[idx(r, c)] = toMove;
    best = Math.min(best, search(b, depth - 1, alpha, beta, 1 - toMove, me, ply + 1));
    b[idx(r, c)] = -1;
    beta = Math.min(beta, best);
    if (alpha >= beta) break;
  }
  return any ? best : 0;
}

export function bestColumn(b: number[], me: number, depth: number, seed: number): number {
  const work = b.slice();
  let best = -Infinity;
  let cols: number[] = [];
  for (const c of ORDER) {
    const r = dropRow(work, c);
    if (r < 0) continue;
    work[idx(r, c)] = me;
    const s = search(work, depth - 1, -Infinity, Infinity, 1 - me, me, 1);
    work[idx(r, c)] = -1;
    if (s > best) {
      best = s;
      cols = [c];
    } else if (s === best) cols.push(c);
  }
  return cols.length ? cols[randInt(seed, cols.length)[0]] : -1;
}

export const game: TurnBasedGame<CuatroState, CuatroAction> = {
  id: 'cuatro',
  minPlayers: 2,
  maxPlayers: 2,
  cpuDelayMs: 600,
  initialState(_players, seed) {
    const [starter, s] = randInt(seed, 2);
    return { board: Array(ROWS * COLS).fill(-1), turn: starter, winner: null, winLine: null, draw: false, last: null, seed: s };
  },
  reduce(state, action, by) {
    if (state.winner !== null || state.draw || by !== state.turn) return state;
    const col = action?.col;
    if (typeof col !== 'number' || col < 0 || col >= COLS) return state;
    const r = dropRow(state.board, col);
    if (r < 0) return state;
    const board = state.board.slice();
    board[idx(r, col)] = by;
    const w = findWin(board);
    return {
      ...state,
      board,
      last: idx(r, col),
      turn: 1 - state.turn,
      winner: w ? w.winner : null,
      winLine: w ? w.line : null,
      draw: !w && board.every((v) => v >= 0),
    };
  },
  currentPlayer(s) {
    return s.winner !== null || s.draw ? -1 : s.turn;
  },
  legalMoves(s) {
    if (s.winner !== null || s.draw) return [];
    return Array.from({ length: COLS }, (_, col) => col).filter((col) => dropRow(s.board, col) >= 0).map((col) => ({ col }));
  },
  outcome(s): Outcome | null {
    if (s.winner !== null) return { winners: [s.winner] };
    if (s.draw) return { winners: [], draw: true, summary: '¡Tablero lleno! Empate.' };
    return null;
  },
  cpuMove(s, difficulty: Difficulty, seed) {
    const legal = game.legalMoves(s);
    if (!legal.length) return null;
    const [r, s2] = rand(seed);
    if (difficulty === 'facil' && r < 0.35) return legal[randInt(s2, legal.length)[0]];
    const depth = difficulty === 'facil' ? 2 : difficulty === 'normal' ? 4 : 6;
    const col = bestColumn(s.board, s.turn, depth, s2);
    return col >= 0 ? { col } : legal[0];
  },
};
