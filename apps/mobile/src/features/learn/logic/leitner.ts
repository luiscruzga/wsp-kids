/**
 * "Tarjetas": flashcards with Leitner boxes (1–5). Box 1 every session, box 2 every 2nd, box 3
 * every 4th, box 4 every 8th, box 5 every 16th. Missed questions from other games go back to box 1.
 */
import type { StudyPack } from '@/lib/api-types';
import { Rng } from '../rng';
import { TF_OPTIONS, vocabId } from './pool';

export interface Flashcard {
  id: string;
  front: string;
  back: string;
  note: string | null;
}

export interface LeitnerData {
  session: number;
  boxes: Record<string, number>;
}

export const LEITNER_EMPTY: LeitnerData = { session: 0, boxes: {} };
const INTERVAL = [0, 1, 2, 4, 8, 16];

export function flashcardsFor(pack: Pick<StudyPack, 'questions' | 'vocabulary'>): Flashcard[] {
  const out: Flashcard[] = pack.vocabulary.map((v) => ({ id: vocabId(v), front: v.term, back: v.meaning, note: v.example ?? null }));
  for (const q of pack.questions) {
    let back: string | null = null;
    if (q.type === 'mc' && q.options && typeof q.answer === 'number') back = q.options[q.answer] ?? null;
    else if (q.type === 'tf' && typeof q.answer === 'boolean') back = TF_OPTIONS[q.answer ? 0 : 1]!;
    else if (q.type === 'fill' && Array.isArray(q.answer)) back = q.answer[0] ?? null;
    else if (q.type === 'order' && q.options) back = q.options.join(' → ');
    else if (q.type === 'match' && q.pairs) back = q.pairs.map((p) => `${p.a} = ${p.b}`).join('\n');
    if (back) out.push({ id: q.id, front: q.prompt, back, note: q.explanation ?? null });
  }
  return out;
}

export function boxOf(data: LeitnerData, id: string): number {
  return data.boxes[id] ?? 1;
}

/** Cards due this session: lower boxes first, at most `n`. Always returns something if there are cards. */
export function dueCards(cards: Flashcard[], data: LeitnerData, n: number, seed: number): Flashcard[] {
  const rng = new Rng(seed);
  const session = data.session + 1;
  const due = cards.filter((c) => session % INTERVAL[boxOf(data, c.id)]! === 0 || boxOf(data, c.id) === 1);
  const sorted = rng.shuffle(due).sort((a, b) => boxOf(data, a.id) - boxOf(data, b.id));
  if (sorted.length >= Math.min(n, cards.length)) return sorted.slice(0, n);
  const rest = rng.shuffle(cards.filter((c) => !due.includes(c))).sort((a, b) => boxOf(data, a.id) - boxOf(data, b.id));
  return [...sorted, ...rest].slice(0, n);
}

export function grade(data: LeitnerData, id: string, knew: boolean): LeitnerData {
  const box = knew ? Math.min(5, boxOf(data, id) + 1) : 1;
  return { ...data, boxes: { ...data.boxes, [id]: box } };
}

export function markMissed(data: LeitnerData, ids: string[]): LeitnerData {
  if (!ids.length) return data;
  const boxes = { ...data.boxes };
  for (const id of ids) boxes[id] = 1;
  return { ...data, boxes };
}

export function boxCounts(cards: Flashcard[], data: LeitnerData): number[] {
  const c = [0, 0, 0, 0, 0];
  for (const card of cards) c[boxOf(data, card.id) - 1]! += 1;
  return c;
}
