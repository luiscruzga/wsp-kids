/**
 * Ocho locos (Crazy Eights). Pure, JSON state, seeded RNG.
 * Match the suit or rank of the top card; any 8 is wild (choose a suit).
 * No playable card → draw 1; if the drawn card fits you may play it, otherwise pass.
 * First to empty their hand wins. If nobody can draw or play, fewest cards wins.
 */
import type { Outcome, TurnBasedGame } from '../../engine/turn';
import { randInt, shuffle } from '../../rng';
import type { Difficulty } from '../../types';
import { fullDeck, HIDDEN, rankOf, suitOf, type CardId } from '../cartas/deck';

export interface OchoState {
  seed: number;
  n: number;
  hands: CardId[][];
  deck: CardId[];
  /** Last element is the top card. */
  discard: CardId[];
  /** Active suit (differs from the top card's suit after an 8). */
  suit: number;
  turn: number;
  phase: 'play' | 'suit' | 'over';
  /** Card drawn this turn (only that one may be played afterwards), or null. */
  drawn: CardId | null;
  /** Consecutive passes without anyone being able to draw (stalemate guard). */
  stuck: number;
  winner: number | null;
  /** Last event for the UI ("Sofi jugó 8 ♥"). */
  last: { by: number; kind: 'play' | 'draw' | 'pass' | 'suit'; card?: CardId; suit?: number } | null;
}

export type OchoAction = { t: 'play'; card: CardId } | { t: 'draw' } | { t: 'pass' } | { t: 'suit'; suit: number };

const top = (s: OchoState) => s.discard[s.discard.length - 1];

export function fits(s: OchoState, card: CardId): boolean {
  return rankOf(card) === 8 || suitOf(card) === s.suit || rankOf(card) === rankOf(top(s));
}

export function playable(s: OchoState, player: number): CardId[] {
  if (s.phase !== 'play' || player !== s.turn) return [];
  if (s.drawn !== null) return fits(s, s.drawn) ? [s.drawn] : [];
  return s.hands[player].filter((c) => fits(s, c));
}

export function canDraw(s: OchoState): boolean {
  return s.phase === 'play' && s.drawn === null && playable(s, s.turn).length === 0 && (s.deck.length > 0 || s.discard.length > 1);
}

export function canPass(s: OchoState): boolean {
  if (s.phase !== 'play') return false;
  if (s.drawn !== null) return true;
  return playable(s, s.turn).length === 0 && !canDraw(s);
}

function next(s: OchoState): number {
  return (s.turn + 1) % s.n;
}

function initialState(players: { name: string }[], seed: number): OchoState {
  const n = Math.max(2, Math.min(4, players.length));
  let [deck, sd] = shuffle(fullDeck(), seed);
  const per = n === 4 ? 5 : 7;
  const hands: CardId[][] = Array.from({ length: n }, () => []);
  for (let k = 0; k < per; k++) for (let p = 0; p < n; p++) hands[p].push(deck.pop()!);
  // Starting card: not an 8 (bury eights back in the deck).
  let first = deck.pop()!;
  while (rankOf(first) === 8) {
    deck.unshift(first);
    first = deck.pop()!;
  }
  return { seed: sd, n, hands, deck, discard: [first], suit: suitOf(first), turn: 0, phase: 'play', drawn: null, stuck: 0, winner: null, last: null };
}

function reduce(s: OchoState, a: OchoAction, by: number): OchoState {
  if (s.phase === 'over' || by !== s.turn) return s;
  if (s.phase === 'suit') {
    if (a.t !== 'suit' || a.suit < 0 || a.suit > 3) return s;
    return { ...s, suit: a.suit, phase: 'play', turn: next(s), drawn: null, last: { by, kind: 'suit', suit: a.suit } };
  }
  switch (a.t) {
    case 'play': {
      if (!playable(s, by).includes(a.card)) return s;
      const hand = s.hands[by].filter((c) => c !== a.card);
      const hands = s.hands.map((h, i) => (i === by ? hand : h));
      const base = { ...s, hands, discard: [...s.discard, a.card], drawn: null, stuck: 0, last: { by, kind: 'play' as const, card: a.card } };
      if (hand.length === 0) return { ...base, suit: suitOf(a.card), phase: 'over', winner: by };
      if (rankOf(a.card) === 8) return { ...base, phase: 'suit' };
      return { ...base, suit: suitOf(a.card), turn: next(s) };
    }
    case 'draw': {
      if (!canDraw(s)) return s;
      let deck = s.deck;
      let discard = s.discard;
      let seed = s.seed;
      if (deck.length === 0) {
        const t = discard[discard.length - 1];
        [deck, seed] = shuffle(discard.slice(0, -1), seed);
        discard = [t];
      }
      deck = deck.slice();
      const card = deck.pop()!;
      const hands = s.hands.map((h, i) => (i === by ? [...h, card] : h));
      return { ...s, seed, deck, discard, hands, drawn: card, stuck: 0, last: { by, kind: 'draw' } };
    }
    case 'pass': {
      if (!canPass(s)) return s;
      const couldDraw = s.drawn !== null;
      const stuck = couldDraw ? 0 : s.stuck + 1;
      const passed: OchoState = { ...s, turn: next(s), drawn: null, stuck, last: { by, kind: 'pass' } };
      if (stuck >= s.n) {
        // Nobody can move: fewest cards wins.
        const min = Math.min(...s.hands.map((h) => h.length));
        return { ...passed, phase: 'over', winner: s.hands.findIndex((h) => h.length === min) };
      }
      return passed;
    }
    default:
      return s;
  }
}

function legalMoves(s: OchoState): OchoAction[] {
  if (s.phase === 'over') return [];
  if (s.phase === 'suit') return [0, 1, 2, 3].map((suit) => ({ t: 'suit', suit }));
  const moves: OchoAction[] = playable(s, s.turn).map((card) => ({ t: 'play', card }));
  if (canDraw(s)) moves.push({ t: 'draw' });
  if (canPass(s)) moves.push({ t: 'pass' });
  return moves;
}

function outcome(s: OchoState): Outcome | null {
  if (s.phase !== 'over' || s.winner === null) return null;
  const ranking = Array.from({ length: s.n }, (_, i) => i).sort((a, b) => (a === s.winner ? -1 : b === s.winner ? 1 : s.hands[a].length - s.hands[b].length));
  return { winners: [s.winner], ranking };
}

function bestSuit(hand: CardId[], exclude?: CardId): number {
  const count = [0, 0, 0, 0];
  for (const c of hand) if (c !== exclude && rankOf(c) !== 8) count[suitOf(c)]++;
  let best = 0;
  for (let i = 1; i < 4; i++) if (count[i] > count[best]) best = i;
  return best;
}

function cpuMove(s: OchoState, difficulty: Difficulty, seed: number): OchoAction | null {
  const p = s.turn;
  const hand = s.hands[p];
  if (s.phase === 'over') return null;
  if (s.phase === 'suit') {
    if (difficulty === 'facil') return { t: 'suit', suit: randInt(seed, 4)[0] };
    return { t: 'suit', suit: bestSuit(hand) };
  }
  const options = playable(s, p);
  if (options.length) {
    if (difficulty === 'facil') return { t: 'play', card: options[randInt(seed, options.length)[0]] };
    const nonEights = options.filter((c) => rankOf(c) !== 8);
    const nextCount = s.hands[next(s)].length;
    // Hard: when the next player is about to win, try to change the suit away from them.
    if (difficulty === 'dificil' && nextCount <= 2) {
      const switching = nonEights.filter((c) => suitOf(c) !== s.suit);
      if (switching.length) return { t: 'play', card: switching[0] };
      const eight = options.find((c) => rankOf(c) === 8);
      if (eight !== undefined) return { t: 'play', card: eight };
    }
    if (nonEights.length) {
      // Prefer cards of the suit we hold most of, then high ranks first.
      const counts = [0, 0, 0, 0];
      for (const c of hand) counts[suitOf(c)]++;
      const sorted = nonEights.slice().sort((a, b) => counts[suitOf(b)] - counts[suitOf(a)] || rankOf(b) - rankOf(a));
      return { t: 'play', card: sorted[0] };
    }
    return { t: 'play', card: options[0] };
  }
  if (canDraw(s)) return { t: 'draw' };
  if (canPass(s)) return { t: 'pass' };
  return null;
}

function viewFor(s: OchoState, player: number): OchoState {
  return {
    ...s,
    hands: s.hands.map((h, i) => (i === player || s.phase === 'over' ? h : h.map(() => HIDDEN))),
    deck: s.deck.map(() => HIDDEN),
    drawn: s.turn === player ? s.drawn : s.drawn === null ? null : HIDDEN,
  };
}

export const game: TurnBasedGame<OchoState, OchoAction> = {
  id: 'ocholocos',
  minPlayers: 2,
  maxPlayers: 4,
  initialState: (players, seed) => initialState(players, seed),
  reduce,
  currentPlayer: (s) => (s.phase === 'over' ? -1 : s.turn),
  legalMoves,
  outcome,
  cpuMove,
  hiddenInfo: true,
  viewFor,
  cpuDelayMs: 750,
};
