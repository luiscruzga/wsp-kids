/**
 * Turns a StudyPack into playable items for each game. Pure: no React, no storage.
 * Works the same for built-in packs and parent-made (AI generated) packs.
 */
import type { StudyPack, StudyQuestion, StudyVocab } from '@/lib/api-types';
import { Rng } from '../rng';
import { isTileWord, normalizeAnswer } from '../text';

/** A multiple-choice-like item (mc, tf and vocabulary). `answer` is the index of the right option. */
export interface QuizItem {
  id: string;
  kind: 'mc' | 'tf';
  prompt: string;
  options: string[];
  answer: number;
  explanation: string | null;
  topic: string | null;
  difficulty: 1 | 2 | 3;
}

export const TF_OPTIONS = ['Verdadero', 'Falso'];

export const vocabId = (v: StudyVocab) => `v:${normalizeAnswer(v.term)}`;

function validMc(q: StudyQuestion): boolean {
  return q.type === 'mc' && Array.isArray(q.options) && q.options.length >= 2 && typeof q.answer === 'number' && q.answer >= 0 && q.answer < q.options.length;
}

export function questionToQuiz(q: StudyQuestion): QuizItem | null {
  const base = { id: q.id, prompt: q.prompt, explanation: q.explanation ?? null, topic: q.topic ?? null, difficulty: q.difficulty ?? 2 };
  if (validMc(q)) return { ...base, kind: 'mc', options: q.options!.slice(), answer: q.answer as number };
  if (q.type === 'tf' && typeof q.answer === 'boolean') return { ...base, kind: 'tf', options: TF_OPTIONS, answer: q.answer ? 0 : 1 };
  return null;
}

/** Vocabulary → "¿Qué significa X?" (needs ≥4 entries to have distractors). */
export function vocabQuiz(vocab: StudyVocab[], rng: Rng): QuizItem[] {
  if (vocab.length < 4) return [];
  return vocab.map((v) => {
    const others = rng.sample(vocab.filter((o) => o.meaning !== v.meaning), 3).map((o) => o.meaning);
    const options = rng.shuffle([v.meaning, ...others]);
    return { id: vocabId(v), kind: 'mc', prompt: `¿Qué significa "${v.term}"?`, options, answer: options.indexOf(v.meaning), explanation: v.example ?? null, topic: 'vocabulario', difficulty: 1 };
  });
}

/** All quiz items of a pack (questions + vocabulary). */
export function quizPool(pack: Pick<StudyPack, 'questions' | 'vocabulary'>, seed = 1, withVocab = true): QuizItem[] {
  const rng = new Rng(seed ^ 0x5bd1e995);
  const fromQ = pack.questions.map(questionToQuiz).filter((x): x is QuizItem => !!x);
  return withVocab ? [...fromQ, ...vocabQuiz(pack.vocabulary, rng)] : fromQ;
}

/** Shuffle the options of an item, keeping track of the right answer (tf keeps its order). */
export function shuffleOptions(item: QuizItem, rng: Rng): QuizItem {
  if (item.kind === 'tf') return item;
  const order = rng.shuffle(item.options.map((_, i) => i));
  return { ...item, options: order.map((i) => item.options[i]!), answer: order.indexOf(item.answer) };
}

/**
 * Picks `n` items: missed ones first (they "come back more"), then a shuffled mix.
 * When the pool is smaller than n, items repeat only if `allowRepeat`.
 */
export function pickQuiz(pool: QuizItem[], seed: number, n: number, opts: { missed?: string[]; allowRepeat?: boolean; ids?: string[] } = {}): QuizItem[] {
  const rng = new Rng(seed);
  if (opts.ids?.length) {
    const byId = new Map(pool.map((q) => [q.id, q]));
    return opts.ids.map((id) => byId.get(id)).filter((x): x is QuizItem => !!x).map((q) => shuffleOptions(q, rng));
  }
  const missed = new Set(opts.missed ?? []);
  const first = rng.shuffle(pool.filter((q) => missed.has(q.id))).slice(0, Math.ceil(n / 3));
  const rest = rng.shuffle(pool.filter((q) => !first.includes(q)));
  let out = [...first, ...rest].slice(0, n);
  if (opts.allowRepeat && out.length < n && pool.length) {
    while (out.length < n) out = [...out, ...rng.shuffle(pool)].slice(0, n);
  }
  return rng.shuffle(out).map((q) => shuffleOptions(q, rng));
}

// ---------- Words (tiles, hangman, scramble) ----------

export interface WordItem {
  id: string;
  word: string;
  hint: string;
  extra: string | null;
}

/** Single words for letter games: fill answers, vocabulary terms. */
export function wordPool(pack: Pick<StudyPack, 'questions' | 'vocabulary'>, opts: { numbers?: boolean } = {}): WordItem[] {
  const out: WordItem[] = [];
  const seen = new Set<string>();
  const push = (w: WordItem) => {
    const k = normalizeAnswer(w.word);
    if (seen.has(k)) return;
    seen.add(k);
    out.push(w);
  };
  for (const q of pack.questions) {
    if (q.type !== 'fill' || !Array.isArray(q.answer) || !q.answer.length) continue;
    const w = String(q.answer[0]);
    const numeric = /^\d+$/.test(w);
    if (numeric ? opts.numbers && w.length <= 6 : isTileWord(w)) push({ id: q.id, word: w, hint: q.prompt, extra: q.explanation ?? null });
  }
  for (const v of pack.vocabulary) {
    if (isTileWord(v.term)) push({ id: vocabId(v), word: v.term, hint: v.meaning, extra: v.example ?? null });
  }
  return out;
}

// ---------- Order ----------

export interface OrderItem {
  id: string;
  prompt: string;
  /** correct order */
  items: string[];
  explanation: string | null;
  /** letters of a scrambled word (spelling) */
  letters?: boolean;
}

export function orderPool(pack: Pick<StudyPack, 'questions' | 'vocabulary'>, withWords = true): OrderItem[] {
  const out: OrderItem[] = pack.questions
    .filter((q) => q.type === 'order' && Array.isArray(q.options) && q.options.length >= 2 && q.options.length <= 8)
    .map((q) => ({ id: q.id, prompt: q.prompt, items: q.options!, explanation: q.explanation ?? null }));
  if (withWords) {
    for (const w of wordPool(pack)) {
      const letters = [...w.word.toUpperCase()].filter((c) => /\S/.test(c));
      if (letters.length >= 3 && letters.length <= 9) out.push({ id: `${w.id}#s`, prompt: `Ordena las letras: ${w.hint}`, items: letters, explanation: w.word, letters: true });
    }
  }
  return out;
}

/** Shuffle so the result is never already in order (when possible). */
export function scramble<T>(items: readonly T[], rng: Rng, eq: (a: T, b: T) => boolean = (a, b) => a === b): T[] {
  if (items.length < 2) return items.slice();
  for (let i = 0; i < 8; i++) {
    const s = rng.shuffle(items);
    if (s.some((x, k) => !eq(x, items[k]!))) return s;
  }
  return items.slice().reverse();
}

// ---------- Pairs (memorice) ----------

export interface PairItem {
  id: string;
  a: string;
  b: string;
}

export function pairPool(pack: Pick<StudyPack, 'questions' | 'vocabulary'>): PairItem[] {
  const out: PairItem[] = [];
  const seen = new Set<string>();
  const push = (p: PairItem) => {
    const k = normalizeAnswer(p.a);
    if (seen.has(k) || !p.a.trim() || !p.b.trim()) return;
    seen.add(k);
    out.push(p);
  };
  for (const v of pack.vocabulary) push({ id: vocabId(v), a: v.term, b: v.meaning });
  for (const q of pack.questions) {
    if (q.type === 'match' && q.pairs) q.pairs.forEach((p, i) => push({ id: `${q.id}:${i}`, a: p.a, b: p.b }));
  }
  return out;
}

// ---------- Scoring ----------

export function starsFor(correct: number, total: number): 0 | 1 | 2 | 3 {
  if (!total) return 0;
  const r = correct / total;
  return r >= 0.9 ? 3 : r >= 0.7 ? 2 : r >= 0.4 ? 1 : 0;
}

export interface GameOutcome {
  score: number;
  correct: number;
  total: number;
  missedIds: string[];
  /** coins earned (Aventura) */
  coins?: number;
  /** overrides starsFor(correct,total) when the game has its own rule */
  stars?: 0 | 1 | 2 | 3;
  /** ids of the questions used (to create a challenge) */
  questionIds?: string[];
  headline?: string;
  /** played by several kids on one device: not saved as this kid's result */
  local?: boolean;
}
