/**
 * Carta mayor (War, quick version). 2 players, 26 cards each. Each one flips a card;
 * the higher rank (A is highest) wins both plus any tied pot. When piles run out, the
 * player who won more cards wins. Pure + JSON state.
 */
import type { Outcome, TurnBasedGame } from '../../engine/turn';
import { shuffle } from '../../rng';
import { fullDeck, HIDDEN, rankOf, type CardId } from '../cartas/deck';

export interface GuerraState {
  piles: [CardId[], CardId[]];
  won: [number, number];
  table: [CardId | null, CardId | null];
  pot: number;
  turn: 0 | 1;
  phase: 'flip' | 'reveal' | 'over';
  /** Winner of the last battle (-1 = tie / "¡Guerra!"). */
  last: number | null;
  battles: number;
  /** Cards of the last resolved battle (kept on the table for the UI). */
  prev: [CardId | null, CardId | null];
}

export type GuerraAction = { t: 'flip' } | { t: 'resolve' };

/** A is worth 14. */
export const power = (c: CardId) => (rankOf(c) === 1 ? 14 : rankOf(c));

function initialState(_players: unknown[], seed: number): GuerraState {
  const [deck] = shuffle(fullDeck(), seed);
  return { piles: [deck.slice(0, 26), deck.slice(26)], won: [0, 0], table: [null, null], pot: 0, turn: 0, phase: 'flip', last: null, battles: 0, prev: [null, null] };
}

function reduce(s: GuerraState, a: GuerraAction, by: number): GuerraState {
  if (a.t === 'flip') {
    if (s.phase !== 'flip' || by !== s.turn || !s.piles[by].length) return s;
    const piles = s.piles.map((p) => p.slice()) as [CardId[], CardId[]];
    const card = piles[by].pop()!;
    const table = s.table.slice() as GuerraState['table'];
    table[by] = card;
    const both = table[0] !== null && table[1] !== null;
    return { ...s, piles, table, turn: by === 0 ? 1 : 0, phase: both ? 'reveal' : 'flip', last: both ? s.last : null };
  }
  if (a.t === 'resolve') {
    if (s.phase !== 'reveal' || by !== -1 || s.table[0] === null || s.table[1] === null) return s;
    const p0 = power(s.table[0]);
    const p1 = power(s.table[1]);
    const won = s.won.slice() as [number, number];
    let pot = s.pot + 2;
    let last = -1;
    if (p0 !== p1) {
      last = p0 > p1 ? 0 : 1;
      won[last] += pot;
      pot = 0;
    }
    const over = s.piles[0].length === 0 || s.piles[1].length === 0;
    return { ...s, won, pot, last, prev: [s.table[0], s.table[1]], table: [null, null], turn: 0, phase: over ? 'over' : 'flip', battles: s.battles + 1 };
  }
  return s;
}

function outcome(s: GuerraState): Outcome | null {
  if (s.phase !== 'over') return null;
  if (s.won[0] === s.won[1]) return { winners: [], draw: true, scores: s.won };
  const w = s.won[0] > s.won[1] ? 0 : 1;
  return { winners: [w], ranking: [w, 1 - w], scores: s.won };
}

export const game: TurnBasedGame<GuerraState, GuerraAction> = {
  id: 'guerra',
  minPlayers: 2,
  maxPlayers: 2,
  initialState,
  reduce,
  currentPlayer: (s) => (s.phase === 'flip' ? s.turn : -1),
  legalMoves: (s) => (s.phase === 'flip' ? [{ t: 'flip' }] : []),
  outcome,
  cpuMove: (s) => (s.phase === 'flip' ? { t: 'flip' } : null),
  autoStep: (s) => (s.phase === 'reveal' ? { action: { t: 'resolve' }, delayMs: 1300 } : null),
  viewFor: (s) => ({ ...s, piles: [s.piles[0].map(() => HIDDEN), s.piles[1].map(() => HIDDEN)] }),
  cpuDelayMs: 500,
};
