import type { Outcome, TurnBasedGame } from '../../engine/turn';
import { rand, randInt } from '../../rng';
import type { Difficulty } from '../../types';

/**
 * Dots and boxes on an n×n box grid.
 * Lines are a flat array: horizontal lines first (index r*n + c, r ∈ [0,n], c ∈ [0,n)),
 * then vertical lines (H + r*(n+1) + c, r ∈ [0,n), c ∈ [0,n]).
 */
export interface TimbiricheState {
  n: number;
  players: number;
  /** -1 = not drawn, otherwise the player who drew it. */
  lines: number[];
  /** -1 = open, otherwise the owner. */
  boxes: number[];
  scores: number[];
  turn: number;
  last: number | null;
  seed: number;
}
export interface TimbiricheAction {
  line: number;
}

export const hCount = (n: number) => (n + 1) * n;
export const hLine = (n: number, r: number, c: number) => r * n + c;
export const vLine = (n: number, r: number, c: number) => hCount(n) + r * (n + 1) + c;

export function boxEdges(n: number, b: number): number[] {
  const r = Math.floor(b / n);
  const c = b % n;
  return [hLine(n, r, c), hLine(n, r + 1, c), vLine(n, r, c), vLine(n, r, c + 1)];
}

/** Boxes touching a line (1 or 2). */
export function boxesOfLine(n: number, line: number): number[] {
  const H = hCount(n);
  const out: number[] = [];
  if (line < H) {
    const r = Math.floor(line / n);
    const c = line % n;
    if (r > 0) out.push((r - 1) * n + c);
    if (r < n) out.push(r * n + c);
  } else {
    const k = line - H;
    const r = Math.floor(k / (n + 1));
    const c = k % (n + 1);
    if (c > 0) out.push(r * n + c - 1);
    if (c < n) out.push(r * n + c);
  }
  return out;
}

const sides = (lines: number[], n: number, b: number) => boxEdges(n, b).reduce((a, e) => a + (lines[e] >= 0 ? 1 : 0), 0);

function free(lines: number[]) {
  return lines.map((v, i) => (v < 0 ? i : -1)).filter((i) => i >= 0);
}

/** Line completes at least one box. */
const completes = (lines: number[], n: number, line: number) => boxesOfLine(n, line).some((b) => sides(lines, n, b) === 3);
/** Line gives the next player a box (creates a 3-sided box). */
const gives = (lines: number[], n: number, line: number) => boxesOfLine(n, line).some((b) => sides(lines, n, b) === 2);

/** How many boxes the opponent could greedily take after we draw `line`. */
function giveaway(lines: number[], n: number, line: number): number {
  const work = lines.slice();
  work[line] = 0;
  let taken = 0;
  for (;;) {
    const f = free(work).find((l) => completes(work, n, l));
    if (f === undefined) break;
    taken += boxesOfLine(n, f).filter((b) => sides(work, n, b) === 3).length;
    work[f] = 0;
  }
  return taken;
}

export const game: TurnBasedGame<TimbiricheState, TimbiricheAction> = {
  id: 'timbiriche',
  minPlayers: 2,
  maxPlayers: 4,
  cpuDelayMs: 500,
  initialState(players, seed, opts) {
    const n = opts.variant === '3' ? 3 : opts.variant === '5' ? 5 : 4;
    const lines = Array(hCount(n) * 2).fill(-1);
    return { n, players: players.length, lines, boxes: Array(n * n).fill(-1), scores: players.map(() => 0), turn: 0, last: null, seed };
  },
  reduce(state, action, by) {
    const line = action?.line;
    if (by !== state.turn || game.outcome(state) || typeof line !== 'number' || line < 0 || line >= state.lines.length || state.lines[line] >= 0) return state;
    const lines = state.lines.slice();
    lines[line] = by;
    const boxes = state.boxes.slice();
    const scores = state.scores.slice();
    let scored = false;
    for (const b of boxesOfLine(state.n, line)) {
      if (boxes[b] < 0 && sides(lines, state.n, b) === 4) {
        boxes[b] = by;
        scores[by] += 1;
        scored = true;
      }
    }
    return { ...state, lines, boxes, scores, last: line, turn: scored ? state.turn : (state.turn + 1) % state.players };
  },
  currentPlayer(s) {
    return game.outcome(s) ? -1 : s.turn;
  },
  legalMoves(s) {
    return game.outcome(s) ? [] : free(s.lines).map((line) => ({ line }));
  },
  outcome(s): Outcome | null {
    if (s.boxes.some((b) => b < 0)) return null;
    const max = Math.max(...s.scores);
    const winners = s.scores.map((v, i) => (v === max ? i : -1)).filter((i) => i >= 0);
    const ranking = s.scores.map((_, i) => i).sort((a, b) => s.scores[b] - s.scores[a]);
    if (winners.length === s.players) return { winners: [], draw: true, scores: s.scores, summary: '¡Empate! Todos hicieron los mismos cuadritos.' };
    return { winners, ranking, scores: s.scores, summary: `${max} ${max === 1 ? 'cuadrito' : 'cuadritos'} para ganar` };
  },
  cpuMove(s, difficulty: Difficulty, seed) {
    const f = free(s.lines);
    if (!f.length) return null;
    const [r, s2] = rand(seed);
    const pickFrom = (arr: number[]) => ({ line: arr[randInt(s2, arr.length)[0]] });
    const take = f.filter((l) => completes(s.lines, s.n, l));
    if (difficulty === 'facil') {
      if (take.length && r < 0.5) return pickFrom(take);
      return pickFrom(f);
    }
    if (take.length) return pickFrom(take);
    const safe = f.filter((l) => !gives(s.lines, s.n, l));
    if (safe.length) return pickFrom(safe);
    if (difficulty === 'normal') return pickFrom(f);
    // Hard: sacrifice the smallest chain.
    let best = Infinity;
    let cands: number[] = [];
    for (const l of f) {
      const g = giveaway(s.lines, s.n, l);
      if (g < best) {
        best = g;
        cands = [l];
      } else if (g === best) cands.push(l);
    }
    return pickFrom(cands);
  },
};
