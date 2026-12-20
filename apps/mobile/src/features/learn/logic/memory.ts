/** "Memorice": match term ↔ meaning. Pure reducer. */
import { Rng } from '../rng';
import type { PairItem } from './pool';

export interface MemoryCard {
  key: string;
  pairId: string;
  text: string;
  side: 'a' | 'b';
}

export interface MemoryState {
  cards: MemoryCard[];
  open: number[];
  matched: string[];
  moves: number;
  misses: Record<string, number>;
  pairs: number;
}

export type MemoryAction = { type: 'flip'; index: number } | { type: 'hide' };

export function memoryInit(pool: PairItem[], seed: number, pairs = 6): MemoryState {
  const rng = new Rng(seed);
  const chosen = rng.sample(pool, Math.min(pairs, pool.length));
  const cards = rng.shuffle(chosen.flatMap((p) => [
    { key: `${p.id}:a`, pairId: p.id, text: p.a, side: 'a' as const },
    { key: `${p.id}:b`, pairId: p.id, text: p.b, side: 'b' as const },
  ]));
  return { cards, open: [], matched: [], moves: 0, misses: {}, pairs: chosen.length };
}

/** After a flip of two non-matching cards the UI waits and then dispatches `hide`. */
export function memoryReducer(s: MemoryState, a: MemoryAction): MemoryState {
  if (a.type === 'hide') return s.open.length === 2 ? { ...s, open: [] } : s;
  const card = s.cards[a.index];
  if (!card || s.open.length >= 2 || s.open.includes(a.index) || s.matched.includes(card.pairId)) return s;
  const open = [...s.open, a.index];
  if (open.length < 2) return { ...s, open };
  const [i, j] = open as [number, number];
  const moves = s.moves + 1;
  if (s.cards[i]!.pairId === s.cards[j]!.pairId) return { ...s, open: [], matched: [...s.matched, card.pairId], moves };
  const misses = { ...s.misses };
  for (const k of [i, j]) misses[s.cards[k]!.pairId] = (misses[s.cards[k]!.pairId] ?? 0) + 1;
  return { ...s, open, moves, misses };
}

export const memoryDone = (s: MemoryState) => s.pairs > 0 && s.matched.length === s.pairs;

export function memoryStars(s: MemoryState): 0 | 1 | 2 | 3 {
  const ratio = s.moves / Math.max(1, s.pairs);
  return ratio <= 1.6 ? 3 : ratio <= 2.4 ? 2 : 1;
}

export function memoryScore(s: MemoryState): number {
  return Math.max(50, s.pairs * 100 - Math.max(0, s.moves - s.pairs) * 15);
}
