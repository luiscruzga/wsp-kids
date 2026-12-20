/** Klondike solitaire. Pure functions over JSON state (seeded deal). */
import { shuffle } from '../../rng';
import { fullDeck, isRed, rankOf, suitOf, type CardId } from '../cartas/deck';

export interface Column {
  down: CardId[];
  up: CardId[];
}

export interface KlondikeState {
  draw: 1 | 3;
  stock: CardId[];
  /** Last element is the playable top. */
  waste: CardId[];
  /** Foundations indexed by suit. */
  found: CardId[][];
  tableau: Column[];
  moves: number;
  /** Seconds played (kept for saves). */
  time: number;
}

export type Source = { t: 'waste' } | { t: 'found'; i: number } | { t: 'tab'; i: number; idx: number };
export type Target = { t: 'found'; i: number } | { t: 'tab'; i: number };

export function deal(seed: number, draw: 1 | 3 = 1): KlondikeState {
  const [deck] = shuffle(fullDeck(), seed);
  const tableau: Column[] = [];
  let k = 0;
  for (let i = 0; i < 7; i++) {
    const cards = deck.slice(k, k + i + 1);
    k += i + 1;
    tableau.push({ down: cards.slice(0, -1), up: cards.slice(-1) });
  }
  return { draw, stock: deck.slice(k), waste: [], found: [[], [], [], []], tableau, moves: 0, time: 0 };
}

export function drawStock(s: KlondikeState): KlondikeState {
  if (s.stock.length === 0) {
    if (s.waste.length === 0) return s;
    return { ...s, stock: s.waste.slice().reverse(), waste: [], moves: s.moves + 1 };
  }
  const n = Math.min(s.draw, s.stock.length);
  const taken = s.stock.slice(-n).reverse();
  return { ...s, stock: s.stock.slice(0, -n), waste: [...s.waste, ...taken], moves: s.moves + 1 };
}

/** Cards that would move from a source (a run for tableau). */
export function cardsAt(s: KlondikeState, src: Source): CardId[] {
  if (src.t === 'waste') return s.waste.length ? [s.waste[s.waste.length - 1]] : [];
  if (src.t === 'found') {
    const f = s.found[src.i];
    return f.length ? [f[f.length - 1]] : [];
  }
  const col = s.tableau[src.i];
  if (!col || src.idx < 0 || src.idx >= col.up.length) return [];
  return col.up.slice(src.idx);
}

export function canPlace(s: KlondikeState, cards: CardId[], to: Target): boolean {
  if (!cards.length) return false;
  const c = cards[0];
  if (to.t === 'found') {
    if (cards.length !== 1 || suitOf(c) !== to.i) return false;
    return s.found[to.i].length === rankOf(c) - 1;
  }
  const col = s.tableau[to.i];
  if (!col) return false;
  if (col.up.length === 0) return col.down.length === 0 && rankOf(c) === 13;
  const top = col.up[col.up.length - 1];
  return isRed(top) !== isRed(c) && rankOf(top) === rankOf(c) + 1;
}

function sameSpot(src: Source, to: Target) {
  return src.t === to.t && src.i === (to as { i: number }).i;
}

/** Applies a move; returns the same state object when illegal. */
export function move(s: KlondikeState, src: Source, to: Target): KlondikeState {
  if (src.t !== 'waste' && sameSpot(src, to)) return s;
  const cards = cardsAt(s, src);
  if (!canPlace(s, cards, to)) return s;
  let waste = s.waste;
  const found = s.found.map((f) => f.slice());
  const tableau = s.tableau.map((c) => ({ down: c.down.slice(), up: c.up.slice() }));
  if (src.t === 'waste') waste = waste.slice(0, -1);
  else if (src.t === 'found') found[src.i].pop();
  else {
    const col = tableau[src.i];
    col.up = col.up.slice(0, src.idx);
    if (col.up.length === 0 && col.down.length) col.up = [col.down.pop()!];
  }
  if (to.t === 'found') found[to.i].push(cards[0]);
  else tableau[to.i].up.push(...cards);
  return { ...s, waste, found, tableau, moves: s.moves + 1 };
}

/** Best destination for a tap: foundation first, then a tableau column (no pointless king shuffles). */
export function autoTarget(s: KlondikeState, src: Source): Target | null {
  const cards = cardsAt(s, src);
  if (!cards.length) return null;
  if (cards.length === 1 && src.t !== 'found') {
    const f: Target = { t: 'found', i: suitOf(cards[0]) };
    if (canPlace(s, cards, f)) return f;
  }
  const fromCol = src.t === 'tab' ? s.tableau[src.i] : null;
  const order = [0, 1, 2, 3, 4, 5, 6];
  // non-empty columns first
  for (const i of order) {
    if (src.t === 'tab' && src.i === i) continue;
    if (s.tableau[i].up.length && canPlace(s, cards, { t: 'tab', i })) return { t: 'tab', i };
  }
  const movingWholeKingColumn = fromCol && src.t === 'tab' && src.idx === 0 && fromCol.down.length === 0;
  if (!movingWholeKingColumn) {
    for (const i of order) {
      if (src.t === 'tab' && src.i === i) continue;
      if (!s.tableau[i].up.length && canPlace(s, cards, { t: 'tab', i })) return { t: 'tab', i };
    }
  }
  return null;
}

export const isWon = (s: KlondikeState) => s.found.every((f) => f.length === 13);

/** All cards visible and nothing left to draw: the rest is just stacking. */
export const canAutoFinish = (s: KlondikeState) => !isWon(s) && s.stock.length === 0 && s.waste.length === 0 && s.tableau.every((c) => c.down.length === 0);

/** One step of auto-finish: moves the lowest playable card to its foundation. */
export function autoFinishStep(s: KlondikeState): KlondikeState {
  let best: { src: Source; rank: number } | null = null;
  const tops: Source[] = [{ t: 'waste' }, ...s.tableau.map((c, i) => ({ t: 'tab' as const, i, idx: c.up.length - 1 }))];
  for (const src of tops) {
    const cards = cardsAt(s, src);
    if (cards.length !== 1) continue;
    if (canPlace(s, cards, { t: 'found', i: suitOf(cards[0]) }) && (!best || rankOf(cards[0]) < best.rank)) best = { src, rank: rankOf(cards[0]) };
  }
  if (!best) return s;
  const c = cardsAt(s, best.src)[0];
  return move(s, best.src, { t: 'found', i: suitOf(c) });
}

/** Any useful move left? (for a gentle "sin movimientos" hint) */
export function hasMoves(s: KlondikeState): boolean {
  if (s.stock.length || s.waste.length > 0) return true;
  for (let i = 0; i < 7; i++) {
    const col = s.tableau[i];
    for (let idx = 0; idx < col.up.length; idx++) if (autoTarget(s, { t: 'tab', i, idx })) return true;
  }
  return false;
}
