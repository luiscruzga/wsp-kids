/** Spider solitaire (1, 2 or 4 suits), alone or as a race to complete runs. Pure, JSON state. */
import { raceGame } from '../../engine/race';
import { shuffle } from '../../rng';
import { cardOf } from '../cartas/deck';

/** 0..103: two decks, every card is unique. */
export type SpiderCard = number;
export interface SpiderCol {
  d: SpiderCard[];
  u: SpiderCard[];
}
interface Snap {
  cols: SpiderCol[];
  stock: SpiderCard[];
  done: number;
}
export interface SpiderBoard extends Snap {
  suits: 1 | 2 | 4;
  goal: number;
  moves: number;
  seed: number;
  hist: Snap[];
}
export type SpiderAction = { t: 'mv'; from: number; idx: number; to: number } | { t: 'deal' } | { t: 'undo' } | { t: 'new' };

/** Runs needed to win a race (a whole game would be too long). */
export const RACE_GOAL = 3;
export const rankOf = (c: SpiderCard) => (c % 13) + 1;
export function suitOf(c: SpiderCard, suits: number) {
  const set = Math.floor(c / 13);
  return suits === 1 ? 3 : suits === 2 ? (set % 2 ? 0 : 3) : set % 4;
}
/** Id for `CardView`. */
export const faceOf = (c: SpiderCard, suits: number) => cardOf(suitOf(c, suits), rankOf(c));

const suitsFor = (v?: string): 1 | 2 | 4 => (v === '4' ? 4 : v === '2' ? 2 : 1);

export function deal(seed: number, suits: 1 | 2 | 4, goal: number): SpiderBoard {
  const [deck, next] = shuffle(Array.from({ length: 104 }, (_, i) => i), seed);
  const cols: SpiderCol[] = [];
  let k = 0;
  for (let i = 0; i < 10; i++) {
    const n = i < 4 ? 6 : 5;
    cols.push({ d: deck.slice(k, k + n - 1), u: [deck[k + n - 1]] });
    k += n;
  }
  return { cols, stock: deck.slice(k), done: 0, suits, goal, moves: 0, seed: next, hist: [] };
}

/** The cards from `idx` down can move together: same suit, in order. */
export function movable(b: SpiderBoard, i: number, idx: number): boolean {
  const u = b.cols[i]?.u;
  if (!u || !(idx >= 0 && idx < u.length)) return false;
  for (let k = idx; k < u.length - 1; k++) if (rankOf(u[k]) !== rankOf(u[k + 1]) + 1 || suitOf(u[k], b.suits) !== suitOf(u[k + 1], b.suits)) return false;
  return true;
}
export function canPlace(b: SpiderBoard, card: SpiderCard, to: number): boolean {
  const col = b.cols[to];
  if (!col) return false;
  return !col.u.length || rankOf(col.u[col.u.length - 1]) === rankOf(card) + 1;
}

/** Best place for a tap: same suit first, then any, then an empty column. */
export function autoTarget(b: SpiderBoard, from: number, idx: number): number {
  if (!movable(b, from, idx)) return -1;
  const card = b.cols[from].u[idx];
  let best = -1;
  let score = 0;
  for (let i = 0; i < b.cols.length; i++) {
    if (i === from || !canPlace(b, card, i)) continue;
    const u = b.cols[i].u;
    // a whole column to an empty one changes nothing
    if (!u.length && idx === 0 && !b.cols[from].d.length) continue;
    const v = !u.length ? 1 : suitOf(u[u.length - 1], b.suits) === suitOf(card, b.suits) ? 1000 + u.length : 10;
    if (v > score) {
      score = v;
      best = i;
    }
  }
  return best;
}

/** Turns cards over and takes complete runs (K…A of one suit) off the table. */
function settle(s: Snap, suits: number): Snap {
  let done = s.done;
  const cols = s.cols.map((c) => {
    // columns that don't change keep their identity, so they don't render again
    let { d, u } = c;
    for (;;) {
      if (!u.length && d.length) {
        u = [d[d.length - 1]];
        d = d.slice(0, -1);
      }
      const run = u.slice(-13);
      if (run.length < 13 || !run.every((x, k) => rankOf(x) === 13 - k && suitOf(x, suits) === suitOf(run[0], suits))) break;
      u = u.slice(0, -13);
      done++;
    }
    return u === c.u ? c : { d, u };
  });
  return { ...s, cols, done };
}

/** Any move that isn't pointless, or cards left to deal. */
export function hasMoves(b: SpiderBoard): boolean {
  return b.stock.length > 0 || b.cols.some((c, i) => c.u.some((_, idx) => autoTarget(b, i, idx) >= 0));
}

export function act(b: SpiderBoard, a: SpiderAction, race: boolean): SpiderBoard {
  const snap: Snap = { cols: b.cols, stock: b.stock, done: b.done };
  // online the whole state travels in every move: keep a single undo there
  const hist = [...b.hist, snap].slice(race ? -1 : -40);
  switch (a.t) {
    case 'mv': {
      if (a.from === a.to || !movable(b, a.from, a.idx) || !canPlace(b, b.cols[a.from].u[a.idx], a.to)) return b;
      const run = b.cols[a.from].u.slice(a.idx);
      const cols = b.cols.map((c, i) => (i === a.from ? { ...c, u: c.u.slice(0, a.idx) } : i === a.to ? { ...c, u: [...c.u, ...run] } : c));
      return { ...b, ...settle({ ...snap, cols }, b.suits), hist, moves: b.moves + 1 };
    }
    case 'deal': {
      if (b.stock.length < 10) return b;
      const row = b.stock.slice(-10);
      const cols = b.cols.map((c, i) => ({ d: c.d, u: [...c.u, row[i]] }));
      return { ...b, ...settle({ ...snap, cols, stock: b.stock.slice(0, -10) }, b.suits), hist, moves: b.moves + 1 };
    }
    case 'undo': {
      const p = b.hist[b.hist.length - 1];
      return p ? { ...b, ...p, hist: b.hist.slice(0, -1), moves: b.moves + 1 } : b;
    }
    case 'new':
      // a way out when stuck in a race: new cards, but the runs are lost
      return race ? { ...deal(b.seed, b.suits, b.goal), moves: b.moves } : b;
    default:
      return b;
  }
}

export const game = raceGame<SpiderBoard, SpiderAction>({
  id: 'spider',
  init: (seed, race, _d, variant) => deal(seed, suitsFor(variant), race ? RACE_GOAL : 8),
  act: (b, a, race) => act(b, a, race),
  status: (b) => (b.done >= b.goal ? 'won' : 'play'),
  progress: (b) => b.done,
  // a real spider player would need minutes of search on a phone: bots complete runs at a kid's pace
  bot: (b, r, d) => (r < (d === 'facil' ? 0.05 : d === 'normal' ? 0.08 : 0.13) ? { ...b, done: b.done + 1 } : b),
  tickMs: () => 10_000,
  redact: (b) => ({ ...b, cols: [], stock: [], hist: [], seed: 0 }),
  solo: (b) => ({ won: true, score: Math.max(100, 1200 * (b.suits === 1 ? 1 : b.suits === 2 ? 2 : 3) - b.moves * 3), stars: b.moves <= 130 ? 3 : b.moves <= 200 ? 2 : 1, summary: `¡Completaste las 8 escaleras en ${b.moves} movidas!` }),
  raceSummary: (b) => `¡Armó ${b.done} escaleras primero! 🕷️`,
});
export type SpiderState = ReturnType<typeof game.initialState>;
