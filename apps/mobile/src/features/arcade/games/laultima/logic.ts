/**
 * La Última: match color or number, with action cards. Going down to one card needs the shout "¡Última!" (else +2).
 * Pure, JSON state, seeded RNG.
 */
import type { Outcome, TurnBasedGame } from '../../engine/turn';
import { randInt, shuffle } from '../../rng';
import type { Difficulty } from '../../types';

/** Card id 0..107 (every card is unique); -1 = hidden. */
export type Carta = number;
export const HIDDEN: Carta = -1;
export const SKIP = 10;
export const REVERSE = 11;
export const PLUS2 = 12;
export const WILD = 13;
export const PLUS4 = 14;

/** 0..3, or -1 for wild cards. */
export const colorOf = (c: Carta) => (c < 0 || c >= 100 ? -1 : Math.floor(c / 25));
/** 0–9 number, then SKIP… PLUS4. */
export function kindOf(c: Carta): number {
  if (c >= 100) return c < 104 ? WILD : PLUS4;
  const k = c % 25;
  return k === 0 ? 0 : Math.ceil(k / 2);
}

export interface UltimaState {
  seed: number;
  n: number;
  hands: Carta[][];
  deck: Carta[];
  discard: Carta[];
  color: number;
  turn: number;
  dir: 1 | -1;
  phase: 'play' | 'color' | 'over';
  drawn: Carta | null;
  stuck: number;
  winner: number | null;
  last: { k: number; by: number; kind: 'play' | 'draw' | 'pass' | 'color'; card?: Carta; hit?: number; count?: number; forgot?: boolean; shout?: boolean } | null;
}
export type UltimaAction = { t: 'play'; card: Carta; shout?: boolean } | { t: 'draw' } | { t: 'pass' } | { t: 'color'; color: number };

export const fits = (s: UltimaState, c: Carta) => kindOf(c) >= WILD || colorOf(c) === s.color || kindOf(c) === kindOf(s.discard[s.discard.length - 1]);

export function playable(s: UltimaState, p: number): Carta[] {
  if (s.phase !== 'play' || p !== s.turn) return [];
  if (s.drawn !== null) return fits(s, s.drawn) ? [s.drawn] : [];
  return s.hands[p].filter((c) => fits(s, c));
}
const pileLeft = (s: UltimaState) => s.deck.length + s.discard.length - 1;
export const canDraw = (s: UltimaState) => s.phase === 'play' && s.drawn === null && playable(s, s.turn).length === 0 && pileLeft(s) > 0;
export const canPass = (s: UltimaState) => s.phase === 'play' && (s.drawn !== null || (playable(s, s.turn).length === 0 && !canDraw(s)));

const seat = (s: UltimaState, steps: number) => (((s.turn + s.dir * steps) % s.n) + s.n) % s.n;

/** Gives up to `count` cards to `p` (reshuffles the discard pile when the deck runs out). */
function give(s: UltimaState, p: number, count: number): UltimaState {
  let { deck, discard, seed } = s;
  deck = deck.slice();
  const got: Carta[] = [];
  while (got.length < count) {
    if (!deck.length) {
      if (discard.length < 2) break;
      const top = discard[discard.length - 1];
      [deck, seed] = shuffle(discard.slice(0, -1), seed);
      discard = [top];
    }
    got.push(deck.pop()!);
  }
  return { ...s, deck, discard, seed, hands: s.hands.map((h, i) => (i === p ? [...h, ...got] : h)) };
}

/** Applies the card on top and passes the turn. */
function resolve(s: UltimaState, card: Carta): UltimaState {
  const k = kindOf(card);
  let t = s;
  if (k === REVERSE && s.n > 2) t = { ...t, dir: t.dir === 1 ? -1 : 1 };
  const victim = seat(t, 1);
  const hits = k === SKIP || k === PLUS2 || k === PLUS4 || (k === REVERSE && s.n === 2);
  const count = k === PLUS2 ? 2 : k === PLUS4 ? 4 : 0;
  if (count) t = give(t, victim, count);
  return { ...t, turn: seat(t, hits ? 2 : 1), phase: 'play', drawn: null, last: t.last && hits ? { ...t.last, hit: victim, count } : t.last };
}

function initialState(count: number, seed: number): UltimaState {
  const n = Math.max(2, Math.min(4, count));
  const [deck, sd] = shuffle(Array.from({ length: 108 }, (_, i) => i), seed);
  const hands: Carta[][] = Array.from({ length: n }, () => []);
  for (let k = 0; k < 7; k++) for (let p = 0; p < n; p++) hands[p].push(deck.pop()!);
  // start on a number
  const at = deck.findIndex((c) => kindOf(c) < 10);
  const [first] = deck.splice(at, 1);
  return { seed: sd, n, hands, deck, discard: [first], color: colorOf(first), turn: 0, dir: 1, phase: 'play', drawn: null, stuck: 0, winner: null, last: null };
}

function reduce(s: UltimaState, a: UltimaAction, by: number): UltimaState {
  if (s.phase === 'over' || by !== s.turn) return s;
  const k = (s.last?.k ?? 0) + 1;
  if (s.phase === 'color') {
    if (a.t !== 'color' || !(a.color >= 0 && a.color <= 3)) return s;
    const card = s.discard[s.discard.length - 1];
    return resolve({ ...s, color: Math.floor(a.color), last: { k, by, kind: 'color', card } }, card);
  }
  switch (a.t) {
    case 'play': {
      if (!playable(s, by).includes(a.card)) return s;
      const hand = s.hands[by].filter((c) => c !== a.card);
      const forgot = hand.length === 1 && !a.shout;
      let t: UltimaState = {
        ...s,
        hands: s.hands.map((h, i) => (i === by ? hand : h)),
        discard: [...s.discard, a.card],
        drawn: null,
        stuck: 0,
        last: { k, by, kind: 'play', card: a.card, forgot, shout: hand.length === 1 && !!a.shout },
      };
      if (!hand.length) return { ...t, color: colorOf(a.card) < 0 ? s.color : colorOf(a.card), phase: 'over', winner: by };
      if (forgot) t = give(t, by, 2);
      if (kindOf(a.card) >= WILD) return { ...t, phase: 'color' };
      return resolve({ ...t, color: colorOf(a.card) }, a.card);
    }
    case 'draw': {
      if (!canDraw(s)) return s;
      const t = give(s, by, 1);
      const h = t.hands[by];
      return { ...t, drawn: h[h.length - 1], stuck: 0, last: { k, by, kind: 'draw' } };
    }
    case 'pass': {
      if (!canPass(s)) return s;
      const stuck = s.drawn !== null ? 0 : s.stuck + 1;
      const t: UltimaState = { ...s, turn: seat(s, 1), drawn: null, stuck, last: { k, by, kind: 'pass' } };
      if (stuck < s.n) return t;
      const min = Math.min(...s.hands.map((h) => h.length));
      return { ...t, phase: 'over', winner: s.hands.findIndex((h) => h.length === min) };
    }
    default:
      return s;
  }
}

function legalMoves(s: UltimaState): UltimaAction[] {
  if (s.phase === 'over') return [];
  if (s.phase === 'color') return [0, 1, 2, 3].map((color) => ({ t: 'color', color }));
  const m: UltimaAction[] = playable(s, s.turn).map((card) => ({ t: 'play', card, shout: true }));
  if (canDraw(s)) m.push({ t: 'draw' });
  if (canPass(s)) m.push({ t: 'pass' });
  return m;
}

function outcome(s: UltimaState): Outcome | null {
  if (s.phase !== 'over' || s.winner === null) return null;
  const rest = s.hands.map((_, i) => i).filter((i) => i !== s.winner);
  return { winners: [s.winner], ranking: [s.winner, ...rest.sort((a, b) => s.hands[a].length - s.hands[b].length)] };
}

function cpuMove(s: UltimaState, difficulty: Difficulty, seed: number): UltimaAction | null {
  if (s.phase === 'over') return null;
  const hand = s.hands[s.turn];
  const [roll, sd] = randInt(seed, 100);
  const count = [0, 0, 0, 0];
  for (const c of hand) if (colorOf(c) >= 0) count[colorOf(c)]++;
  if (s.phase === 'color') return { t: 'color', color: difficulty === 'facil' ? roll % 4 : count.indexOf(Math.max(...count)) };
  const opts = playable(s, s.turn);
  if (!opts.length) return canDraw(s) ? { t: 'draw' } : canPass(s) ? { t: 'pass' } : null;
  // bots forget to shout now and then, like everybody
  const shout = roll >= (difficulty === 'facil' ? 40 : difficulty === 'normal' ? 15 : 0);
  if (difficulty === 'facil') return { t: 'play', card: opts[randInt(sd, opts.length)[0]], shout };
  const danger = s.hands[seat(s, 1)].length <= 2;
  const value = (c: Carta) => {
    const k = kindOf(c);
    if (k >= WILD) return danger && k === PLUS4 ? 60 : -10;
    return count[colorOf(c)] * 3 + (k >= SKIP ? (danger ? 40 : 4) : 0) + k * 0.1;
  };
  return { t: 'play', card: opts.slice().sort((a, b) => value(b) - value(a))[0], shout };
}

export const game: TurnBasedGame<UltimaState, UltimaAction> = {
  id: 'laultima',
  minPlayers: 2,
  maxPlayers: 4,
  initialState: (players, seed) => initialState(players.length, seed),
  reduce,
  currentPlayer: (s) => (s.phase === 'over' ? -1 : s.turn),
  legalMoves,
  outcome,
  cpuMove,
  hiddenInfo: true,
  viewFor: (s, p) => ({
    ...s,
    seed: 0,
    hands: s.hands.map((h, i) => (i === p || s.phase === 'over' ? h : h.map(() => HIDDEN))),
    deck: s.deck.map(() => HIDDEN),
    drawn: s.drawn === null || s.turn === p ? s.drawn : HIDDEN,
  }),
  cpuDelayMs: 900,
};
