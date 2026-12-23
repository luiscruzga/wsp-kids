/**
 * Rompe el hielo. A sheet of ice blocks held by pressure: a block falls when fewer than 3 of its 4 sides are supported
 * (the frame supports too), and that can bring others down. Whoever drops the penguin loses a life. Pure, JSON state.
 */
import type { Outcome, TurnBasedGame } from '../../engine/turn';
import { randInt, Rng } from '../../rng';
import type { Difficulty } from '../../types';

export interface HieloState {
  seed: number;
  n: number;
  size: number;
  /** 0 = hole, 1 = ice, 2 = thick ice (needs two hits). */
  ice: number[];
  peng: number;
  lives: number[];
  turn: number;
  phase: 'play' | 'fall' | 'over';
  round: number;
  /** Players without lives, first out first. */
  out: number[];
  /** Last hit: blocks that fell, in waves (0 = the one hit). `k` grows with each hit. */
  last: { k: number; by: number; cell: number; fell: { c: number; w: number }[]; peng: boolean } | null;
}
export type HieloAction = { t: 'hit'; cell: number } | { t: 'next' };

export function supports(ice: readonly number[], size: number, c: number): number {
  const r = Math.floor(c / size);
  const x = c % size;
  let n = 0;
  if (r === 0 || ice[c - size] > 0) n++;
  if (r === size - 1 || ice[c + size] > 0) n++;
  if (x === 0 || ice[c - 1] > 0) n++;
  if (x === size - 1 || ice[c + 1] > 0) n++;
  return n;
}
/** The penguin's block is wider and holds with 2 sides; the rest need 3. */
const need = (c: number, peng: number) => (c === peng ? 2 : 3);

/** Breaks a block and lets everything unsupported fall. */
export function smash(ice: readonly number[], size: number, peng: number, cell: number) {
  const next = ice.slice();
  if (next[cell] > 1) {
    next[cell] = 1;
    return { ice: next, fell: [] as { c: number; w: number }[], peng: false };
  }
  next[cell] = 0;
  const fell = [{ c: cell, w: 0 }];
  for (let w = 1; ; w++) {
    const wave: number[] = [];
    for (let c = 0; c < next.length; c++) if (next[c] > 0 && supports(next, size, c) < need(c, peng)) wave.push(c);
    if (!wave.length) break;
    for (const c of wave) {
      next[c] = 0;
      fell.push({ c, w });
    }
  }
  return { ice: next, fell, peng: next[peng] === 0 };
}

function sheet(seed: number, size: number) {
  const rng = new Rng(seed);
  const mid = Math.floor(size / 2);
  const peng = (mid + rng.int(3) - 1) * size + mid + rng.int(3) - 1;
  const ice = Array.from({ length: size * size }, (_, c) => (c !== peng && rng.next() < 0.16 ? 2 : 1));
  return { ice, peng, seed: rng.seed };
}

const legal = (s: HieloState) => (s.phase === 'play' ? s.ice.map((v, c) => (v > 0 && c !== s.peng ? c : -1)).filter((c) => c >= 0) : []);

function nextAlive(s: HieloState, from: number, lives: number[]) {
  let t = from;
  do t = (t + 1) % s.n;
  while (lives[t] <= 0);
  return t;
}

function reduce(s: HieloState, a: HieloAction, by: number): HieloState {
  if (a.t === 'next') {
    if (by !== -1 || s.phase !== 'fall') return s;
    if (s.lives.filter((l) => l > 0).length <= 1) return { ...s, phase: 'over' };
    return { ...s, ...sheet(s.seed, s.size), phase: 'play', round: s.round + 1, turn: nextAlive(s, s.turn, s.lives) };
  }
  if (a.t !== 'hit' || s.phase !== 'play' || by !== s.turn || !(s.ice[a.cell] > 0) || a.cell === s.peng) return s;
  const r = smash(s.ice, s.size, s.peng, a.cell);
  const last = { k: (s.last?.k ?? 0) + 1, by, cell: a.cell, fell: r.fell, peng: r.peng };
  if (!r.peng) return { ...s, ice: r.ice, last, turn: nextAlive(s, by, s.lives) };
  const lives = s.lives.map((l, i) => (i === by ? l - 1 : l));
  return { ...s, ice: r.ice, last, lives, phase: 'fall', out: lives[by] <= 0 ? [...s.out, by] : s.out };
}

function outcome(s: HieloState): Outcome | null {
  if (s.phase !== 'over') return null;
  const w = s.lives.findIndex((l) => l > 0);
  return { winners: [w], ranking: [w, ...s.out.slice().reverse()], summary: 'El pingüino sigue seco gracias a su buen pulso 🐧' };
}

const safeMoves = (ice: number[], size: number, peng: number) => {
  const out: { c: number; ice: number[] }[] = [];
  for (let c = 0; c < ice.length; c++) {
    if (!(ice[c] > 0) || c === peng) continue;
    const r = smash(ice, size, peng, c);
    if (!r.peng) out.push({ c, ice: r.ice });
  }
  return out;
};

function cpuMove(s: HieloState, difficulty: Difficulty, seed: number): HieloAction | null {
  const all = legal(s);
  if (!all.length) return null;
  const [roll, sd] = randInt(seed, 100);
  const safe = safeMoves(s.ice, s.size, s.peng);
  if (!safe.length || (difficulty === 'facil' && roll < 22)) return { t: 'hit', cell: all[randInt(sd, all.length)[0]] };
  // hard: near the end, leave the next player without a safe block
  if (difficulty === 'dificil' && safe.length <= 12) {
    const replies = safe.map((m) => ({ c: m.c, next: safeMoves(m.ice, s.size, s.peng) }));
    const kill = replies.find((r) => !r.next.length);
    if (kill) return { t: 'hit', cell: kill.c };
    const calm = replies.filter((r) => r.next.every((x) => safeMoves(x.ice, s.size, s.peng).length > 0));
    if (calm.length) return { t: 'hit', cell: calm[randInt(sd, calm.length)[0]].c };
  }
  return { t: 'hit', cell: safe[randInt(sd, safe.length)[0]].c };
}

export const game: TurnBasedGame<HieloState, HieloAction> = {
  id: 'rompehielos',
  minPlayers: 2,
  maxPlayers: 4,
  initialState(players, seed, o) {
    const n = Math.max(2, Math.min(4, players.length));
    const size = 7;
    return { n, size, ...sheet(seed, size), lives: Array(n).fill(Number(o.variant) || 2), turn: 0, phase: 'play', round: 1, out: [], last: null };
  },
  reduce,
  currentPlayer: (s) => (s.phase === 'play' ? s.turn : -1),
  legalMoves: (s) => legal(s).map((cell) => ({ t: 'hit', cell })),
  outcome,
  cpuMove,
  autoStep: (s) => (s.phase === 'fall' ? { action: { t: 'next' }, delayMs: 2200 } : null),
  isOut: (s, p) => s.lives[p] <= 0,
  cpuDelayMs: 950,
};
