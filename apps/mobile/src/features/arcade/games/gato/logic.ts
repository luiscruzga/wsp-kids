import type { Outcome, TurnBasedGame } from '../../engine/turn';
import { rand, randInt } from '../../rng';
import type { Difficulty } from '../../types';

export interface GatoState {
  board: (number | null)[];
  turn: number;
  winner: number | null;
  winLine: number[] | null;
  draw: boolean;
  seed: number;
}
export interface GatoAction {
  cell: number;
}

export const LINES = [
  [0, 1, 2],
  [3, 4, 5],
  [6, 7, 8],
  [0, 3, 6],
  [1, 4, 7],
  [2, 5, 8],
  [0, 4, 8],
  [2, 4, 6],
];

export function lineWinner(b: (number | null)[]): { winner: number; line: number[] } | null {
  for (const l of LINES) {
    const v = b[l[0]];
    if (v !== null && v === b[l[1]] && v === b[l[2]]) return { winner: v, line: l };
  }
  return null;
}

function empties(b: (number | null)[]) {
  return b.map((v, i) => (v === null ? i : -1)).filter((i) => i >= 0);
}

/** Score from `me`'s perspective: +10-depth win, -10+depth loss, 0 draw. */
function minimax(b: (number | null)[], toMove: number, me: number, depth: number): number {
  const w = lineWinner(b);
  if (w) return w.winner === me ? 10 - depth : depth - 10;
  const e = empties(b);
  if (!e.length) return 0;
  let best = toMove === me ? -Infinity : Infinity;
  for (const c of e) {
    b[c] = toMove;
    const s = minimax(b, 1 - toMove, me, depth + 1);
    b[c] = null;
    best = toMove === me ? Math.max(best, s) : Math.min(best, s);
  }
  return best;
}

export function bestMoves(b: (number | null)[], me: number): number[] {
  const work = b.slice();
  let best = -Infinity;
  let moves: number[] = [];
  for (const c of empties(work)) {
    work[c] = me;
    const s = minimax(work, 1 - me, me, 1);
    work[c] = null;
    if (s > best) {
      best = s;
      moves = [c];
    } else if (s === best) moves.push(c);
  }
  return moves;
}

function findWinning(b: (number | null)[], p: number): number | null {
  for (const c of empties(b)) {
    const w = b.slice();
    w[c] = p;
    if (lineWinner(w)?.winner === p) return c;
  }
  return null;
}

export const game: TurnBasedGame<GatoState, GatoAction> = {
  id: 'gato',
  minPlayers: 2,
  maxPlayers: 2,
  cpuDelayMs: 550,
  initialState(_players, seed) {
    const [starter, s] = randInt(seed, 2);
    return { board: Array(9).fill(null), turn: starter, winner: null, winLine: null, draw: false, seed: s };
  },
  reduce(state, action, by) {
    if (state.winner !== null || state.draw || by !== state.turn) return state;
    const c = action?.cell;
    if (typeof c !== 'number' || c < 0 || c > 8 || state.board[c] !== null) return state;
    const board = state.board.slice();
    board[c] = by;
    const w = lineWinner(board);
    const full = board.every((v) => v !== null);
    return { ...state, board, turn: 1 - state.turn, winner: w ? w.winner : null, winLine: w ? w.line : null, draw: !w && full };
  },
  currentPlayer(s) {
    return s.winner !== null || s.draw ? -1 : s.turn;
  },
  legalMoves(s) {
    if (s.winner !== null || s.draw) return [];
    return empties(s.board).map((cell) => ({ cell }));
  },
  outcome(s): Outcome | null {
    if (s.winner !== null) return { winners: [s.winner] };
    if (s.draw) return { winners: [], draw: true, summary: '¡Empate! Nadie hizo tres en línea.' };
    return null;
  },
  cpuMove(s, difficulty: Difficulty, seed) {
    const e = empties(s.board);
    if (!e.length || s.winner !== null) return null;
    const me = s.turn;
    const [r, s2] = rand(seed);
    const randomCell = () => e[randInt(s2, e.length)[0]];
    if (difficulty === 'facil') {
      const win = findWinning(s.board, me);
      if (win !== null && r < 0.5) return { cell: win };
      return { cell: randomCell() };
    }
    if (difficulty === 'normal') {
      const win = findWinning(s.board, me);
      if (win !== null) return { cell: win };
      const block = findWinning(s.board, 1 - me);
      if (block !== null && r < 0.85) return { cell: block };
      if (r < 0.25) return { cell: randomCell() };
      if (s.board[4] === null) return { cell: 4 };
      return { cell: randomCell() };
    }
    const moves = bestMoves(s.board, me);
    return { cell: moves[randInt(s2, moves.length)[0]] };
  },
};
