/**
 * Compact authoring helpers for the built-in question banks. A bank item lists the right
 * option first; `toQuestion` shuffles options deterministically (seeded by the id) so the
 * right answer is not always "A".
 */
import type { StudyQuestion, StudyVocab } from '@/lib/api-types';
import { hashString, Rng } from '../rng';

export type BankItem =
  | { t: 'mc'; g: number; topic: string; q: string; ok: string; no: string[]; ex?: string; d?: 1 | 2 | 3 }
  | { t: 'tf'; g: number; topic: string; q: string; ok: boolean; ex?: string; d?: 1 | 2 | 3 }
  | { t: 'fill'; g: number; topic: string; q: string; ok: string[]; ex?: string; d?: 1 | 2 | 3 }
  | { t: 'order'; g: number; topic: string; q: string; items: string[]; ex?: string; d?: 1 | 2 | 3 };

/** Multiple choice: right answer first, then 2–3 wrong ones. */
export const mc = (g: number, topic: string, q: string, ok: string, no: string[], ex?: string): BankItem => ({ t: 'mc', g, topic, q, ok, no, ex });
export const tf = (g: number, topic: string, q: string, ok: boolean, ex?: string): BankItem => ({ t: 'tf', g, topic, q, ok, ex });
export const fill = (g: number, topic: string, q: string, ok: string[] | string, ex?: string): BankItem => ({ t: 'fill', g, topic, q, ok: Array.isArray(ok) ? ok : [ok], ex });
export const order = (g: number, topic: string, q: string, items: string[], ex?: string): BankItem => ({ t: 'order', g, topic, q, items, ex });

export function difficultyFor(g: number): 1 | 2 | 3 {
  return g <= 2 ? 1 : g <= 4 ? 2 : 3;
}

export function toQuestion(item: BankItem, id: string): StudyQuestion {
  const base = { id, prompt: item.q, explanation: item.ex ?? null, difficulty: item.d ?? difficultyFor(item.g), topic: item.topic };
  switch (item.t) {
    case 'mc': {
      const rng = new Rng(hashString(id));
      const options = rng.shuffle([item.ok, ...item.no.slice(0, 3)]);
      return { ...base, type: 'mc', options, answer: options.indexOf(item.ok) };
    }
    case 'tf':
      return { ...base, type: 'tf', answer: item.ok };
    case 'fill':
      return { ...base, type: 'fill', answer: item.ok };
    case 'order':
      return { ...base, type: 'order', options: item.items };
  }
}

/** Builds questions from a bank, keeping ids stable (prefix + position in the bank). */
export function bankQuestions(prefix: string, bank: readonly BankItem[], filter: (it: BankItem) => boolean = () => true): StudyQuestion[] {
  const out: StudyQuestion[] = [];
  bank.forEach((it, i) => {
    if (filter(it)) out.push(toQuestion(it, `${prefix}-${i}`));
  });
  return out;
}

export interface GlossaryItem extends StudyVocab {
  g: number;
  topic: string;
}

export const term = (g: number, topic: string, t: string, meaning: string, example?: string): GlossaryItem => ({ g, topic, term: t, meaning, example: example ?? null });
