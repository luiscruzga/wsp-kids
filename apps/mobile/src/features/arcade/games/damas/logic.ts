import type { Outcome, TurnBasedGame } from '../../engine/turn';
import { rand, randInt } from '../../rng';
import type { Difficulty } from '../../types';

/**
 * Damas (checkers), kid-friendly rules:
 * - 8×8, pieces on dark squares. Player 0 starts at the bottom and moves up; player 1 at the top moving down.
 * - Men move and capture diagonally FORWARD only. Capturing is mandatory; a capturing piece must keep jumping
 *   while it can (multi-jump, one jump per action, same piece).
 * - Reaching the far row crowns a dama (king), which ends the turn. Damas move/capture one step in any diagonal.
 * - You lose with no pieces or no legal moves. 40 moves each (80 plies) without a capture → draw.
 */

/** -1 empty; owner*2 + (king ? 1 : 0). */
export type Cell = number;
export const EMPTY = -1;
export const owner = (p: Cell) => (p < 0 ? -1 : p >> 1);
export const isKing = (p: Cell) => p >= 0 && (p & 1) === 1;

export interface DamasState {
  board: Cell[];
  turn: number;
  /** Square of the piece that must keep jumping, if any. */
  chain: number | null;
  /** Plies since the last capture. */
  quiet: number;
  last: { from: number; to: number; captured: number | null } | null;
  moves: number;
  seed: number;
}
export interface DamasAction {
  from: number;
  to: number;
}

export const DRAW_PLIES = 80;
const rc = (i: number) => [i >> 3, i & 7] as const;
const at = (r: number, c: number) => (r < 0 || r > 7 || c < 0 || c > 7 ? -1 : r * 8 + c);

export function initialBoard(): Cell[] {
  const b: Cell[] = Array(64).fill(EMPTY);
  for (let r = 0; r < 8; r++)
    for (let c = 0; c < 8; c++) {
      if ((r + c) % 2 !== 1) continue;
      if (r <= 2) b[at(r, c)] = 2; // player 1 man
      else if (r >= 5) b[at(r, c)] = 0; // player 0 man
    }
  return b;
}

function dirs(p: Cell): number[][] {
  if (isKing(p)) return [
    [-1, -1],
    [-1, 1],
    [1, -1],
    [1, 1],
  ];
  return owner(p) === 0 ? [
    [-1, -1],
    [-1, 1],
  ] : [
    [1, -1],
    [1, 1],
  ];
}

export interface Move extends DamasAction {
  captured: number | null;
}

export function capturesFrom(b: Cell[], from: number): Move[] {
  const p = b[from];
  if (p < 0) return [];
  const [r, c] = rc(from);
  const out: Move[] = [];
  for (const [dr, dc] of dirs(p)) {
    const mid = at(r + dr, c + dc);
    const to = at(r + 2 * dr, c + 2 * dc);
    if (mid < 0 || to < 0) continue;
    if (b[mid] >= 0 && owner(b[mid]) !== owner(p) && b[to] === EMPTY) out.push({ from, to, captured: mid });
  }
  return out;
}

function stepsFrom(b: Cell[], from: number): Move[] {
  const p = b[from];
  const [r, c] = rc(from);
  const out: Move[] = [];
  for (const [dr, dc] of dirs(p)) {
    const to = at(r + dr, c + dc);
    if (to >= 0 && b[to] === EMPTY) out.push({ from, to, captured: null });
  }
  return out;
}

export function movesFor(s: Pick<DamasState, 'board' | 'turn' | 'chain'>): Move[] {
  if (s.chain !== null) return capturesFrom(s.board, s.chain);
  const caps: Move[] = [];
  const steps: Move[] = [];
  for (let i = 0; i < 64; i++) {
    if (owner(s.board[i]) !== s.turn) continue;
    caps.push(...capturesFrom(s.board, i));
    if (!caps.length) steps.push(...stepsFrom(s.board, i));
  }
  return caps.length ? caps : steps;
}

function apply(s: DamasState, m: Move): DamasState {
  const board = s.board.slice();
  let p = board[m.from];
  board[m.from] = EMPTY;
  if (m.captured !== null) board[m.captured] = EMPTY;
  const [r] = rc(m.to);
  const promoted = !isKing(p) && ((owner(p) === 0 && r === 0) || (owner(p) === 1 && r === 7));
  if (promoted) p = p | 1;
  board[m.to] = p;
  const keepJumping = m.captured !== null && !promoted && capturesFrom(board, m.to).length > 0;
  return {
    ...s,
    board,
    chain: keepJumping ? m.to : null,
    turn: keepJumping ? s.turn : 1 - s.turn,
    quiet: m.captured !== null ? 0 : s.quiet + 1,
    last: { from: m.from, to: m.to, captured: m.captured },
    moves: s.moves + 1,
  };
}

export function countPieces(b: Cell[], who: number) {
  let n = 0;
  for (const p of b) if (owner(p) === who) n++;
  return n;
}

function result(s: DamasState): { winner: number | null; draw: boolean } | null {
  if (countPieces(s.board, s.turn) === 0 || movesFor(s).length === 0) return { winner: 1 - s.turn, draw: false };
  if (s.quiet >= DRAW_PLIES) return { winner: null, draw: true };
  return null;
}

function evaluate(b: Cell[], me: number): number {
  let v = 0;
  for (let i = 0; i < 64; i++) {
    const p = b[i];
    if (p < 0) continue;
    const [r, c] = rc(i);
    let w = isKing(p) ? 16 : 10;
    if (!isKing(p)) w += (owner(p) === 0 ? 7 - r : r) * 0.4; // advancement
    if (c === 0 || c === 7) w += 0.3; // edges are safer
    v += owner(p) === me ? w : -w;
  }
  return v;
}

function search(s: DamasState, depth: number, alpha: number, beta: number, me: number): number {
  const res = result(s);
  if (res) return res.draw ? 0 : res.winner === me ? 1000 + depth : -1000 - depth;
  if (depth <= 0 && s.chain === null) return evaluate(s.board, me);
  const ms = movesFor(s);
  const maxing = s.turn === me;
  let best = maxing ? -Infinity : Infinity;
  for (const m of ms) {
    // Chain continuations don't consume depth (avoid cutting a multi-jump in half).
    const v = search(apply(s, m), s.chain !== null || m.captured !== null ? depth - 0.5 : depth - 1, alpha, beta, me);
    if (maxing) {
      best = Math.max(best, v);
      alpha = Math.max(alpha, v);
    } else {
      best = Math.min(best, v);
      beta = Math.min(beta, v);
    }
    if (alpha >= beta) break;
  }
  return best;
}

export const game: TurnBasedGame<DamasState, DamasAction> = {
  id: 'damas',
  minPlayers: 2,
  maxPlayers: 2,
  cpuDelayMs: 600,
  initialState(_players, seed) {
    return { board: initialBoard(), turn: 0, chain: null, quiet: 0, last: null, moves: 0, seed };
  },
  reduce(state, action, by) {
    if (by !== state.turn || result(state)) return state;
    const m = movesFor(state).find((x) => x.from === action?.from && x.to === action?.to);
    return m ? apply(state, m) : state;
  },
  currentPlayer(s) {
    return result(s) ? -1 : s.turn;
  },
  legalMoves(s) {
    return result(s) ? [] : movesFor(s).map(({ from, to }) => ({ from, to }));
  },
  outcome(s): Outcome | null {
    const res = result(s);
    if (!res) return null;
    if (res.draw) return { winners: [], draw: true, summary: 'Muchas jugadas sin comer fichas: ¡empate!' };
    return { winners: [res.winner!], summary: countPieces(s.board, 1 - res.winner!) === 0 ? '¡Se comió todas las fichas!' : '¡El otro jugador quedó sin movimientos!' };
  },
  cpuMove(s, difficulty: Difficulty, seed) {
    const ms = movesFor(s);
    if (!ms.length) return null;
    const [r, s2] = rand(seed);
    if (difficulty === 'facil' && r < 0.4) {
      const m = ms[randInt(s2, ms.length)[0]];
      return { from: m.from, to: m.to };
    }
    const depth = difficulty === 'facil' ? 1 : difficulty === 'normal' ? 3 : 5;
    let best = -Infinity;
    let cands: Move[] = [];
    for (const m of ms) {
      const v = search(apply(s, m), depth - 1, -Infinity, Infinity, s.turn);
      if (v > best + 1e-9) {
        best = v;
        cands = [m];
      } else if (Math.abs(v - best) < 1e-9) cands.push(m);
    }
    const m = cands[randInt(s2, cands.length)[0]];
    return { from: m.from, to: m.to };
  },
};
