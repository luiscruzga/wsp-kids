/**
 * Generic "question run" used by the character games (runner, fishing, space, pet, towers…).
 * Pure reducer: no timers, no lives by default. Wrong answers never end the game: the kid sees
 * the right answer (or gets another try with one option removed) and keeps going.
 */
import type { StudyPack, StudyQuestion } from '@/lib/api-types';
import { Rng } from '../rng';
import { normalizeAnswer } from '../text';
import { pickQuiz, quizPool, type QuizItem } from './pool';

// ---------- extra quiz sources: fill and match as multiple choice ----------

function numericDistractors(n: number, rng: Rng): string[] {
  const deltas = rng.shuffle([1, -1, 2, -2, 10, -10, 5]);
  const out: string[] = [];
  for (const d of deltas) {
    const v = n + d;
    if (v >= 0 && v !== n && !out.includes(String(v))) out.push(String(v));
    if (out.length === 3) break;
  }
  return out;
}

/** Fill-in questions turned into multiple choice (distractors: other answers of the pack or near numbers). */
export function fillAsQuiz(pack: Pick<StudyPack, 'questions'>, seed = 1): QuizItem[] {
  const rng = new Rng(seed ^ 0x2c1b3c6d);
  const fills = pack.questions.filter((q): q is StudyQuestion & { answer: string[] } => q.type === 'fill' && Array.isArray(q.answer) && !!q.answer.length && !!String(q.answer[0]).trim());
  const words = [...new Set(fills.map((q) => String(q.answer[0]).trim()).filter((w) => !/^\d+$/.test(w)))];
  const out: QuizItem[] = [];
  for (const q of fills) {
    const right = String(q.answer[0]).trim();
    const accepted = new Set(q.answer.map((a) => normalizeAnswer(String(a))));
    let wrong: string[];
    if (/^\d+$/.test(right)) wrong = numericDistractors(Number(right), rng);
    else wrong = rng.sample(words.filter((w) => !accepted.has(normalizeAnswer(w))), 3);
    if (wrong.length < 2) continue;
    const options = rng.shuffle([right, ...wrong]);
    out.push({ id: q.id, kind: 'mc', prompt: q.prompt, options, answer: options.indexOf(right), explanation: q.explanation ?? right, topic: q.topic ?? null, difficulty: q.difficulty ?? 2 });
  }
  return out;
}

/** Each pair of a match question becomes "¿Con qué va X?" (needs 3+ pairs in the question). */
export function matchAsQuiz(pack: Pick<StudyPack, 'questions'>, seed = 1): QuizItem[] {
  const rng = new Rng(seed ^ 0x7f4a7c15);
  const out: QuizItem[] = [];
  for (const q of pack.questions) {
    if (q.type !== 'match' || !q.pairs || q.pairs.length < 3) continue;
    q.pairs.forEach((p, i) => {
      const others = rng.sample(q.pairs!.filter((o) => o.b !== p.b), 3).map((o) => o.b);
      const options = rng.shuffle([p.b, ...others]);
      out.push({ id: `${q.id}:${i}`, kind: 'mc', prompt: `¿Con qué va "${p.a}"?`, options, answer: options.indexOf(p.b), explanation: `${p.a} → ${p.b}`, topic: q.topic ?? null, difficulty: q.difficulty ?? 2 });
    });
  }
  return out;
}

/** Everything that can be asked as "pick the right one": mc, tf, vocabulary, fill and match. */
export function quizPoolPlus(pack: Pick<StudyPack, 'questions' | 'vocabulary'>, seed = 1): QuizItem[] {
  return [...quizPool(pack, seed), ...fillAsQuiz(pack, seed), ...matchAsQuiz(pack, seed)];
}

/** Quiz items for a run: missed first, options shuffled, at most `max` options (gates/lanes). */
export function pickRun(pack: Pick<StudyPack, 'questions' | 'vocabulary'>, seed: number, n: number, opts: { missed?: string[]; ids?: string[]; maxOptions?: number } = {}): QuizItem[] {
  const items = pickQuiz(quizPoolPlus(pack, seed), seed, n, { missed: opts.missed, ids: opts.ids });
  const max = opts.maxOptions ?? 4;
  const rng = new Rng(seed ^ 0x1234567);
  return items.map((it) => {
    if (it.options.length <= max) return it;
    const keep = rng.sample(it.options.map((_, i) => i).filter((i) => i !== it.answer), max - 1);
    const idx = rng.shuffle([it.answer, ...keep]);
    return { ...it, options: idx.map((i) => it.options[i]!), answer: idx.indexOf(it.answer) };
  });
}

// ---------- run reducer ----------

export interface RunState {
  items: QuizItem[];
  index: number;
  phase: 'ask' | 'retry' | 'right' | 'wrong' | 'done';
  /** options removed after a wrong try (retry mode) */
  removed: number[];
  chosen: number | null;
  tries: number;
  streak: number;
  best: number;
  score: number;
  coins: number;
  correct: number;
  /** answered right on the first try */
  firstTry: number;
  missed: string[];
  lastPoints: number;
  lastCoins: number;
}

export type RunAction = { type: 'answer'; choice: number } | { type: 'next' };

export interface RunRules {
  /** wrong answer removes that option and lets the kid try again (once by default) */
  retry?: boolean;
  maxTries?: number;
}

export function runInit(items: QuizItem[]): RunState {
  return { items, index: 0, phase: items.length ? 'ask' : 'done', removed: [], chosen: null, tries: 0, streak: 0, best: 0, score: 0, coins: 0, correct: 0, firstTry: 0, missed: [], lastPoints: 0, lastCoins: 0 };
}

export const streakBonus = (streak: number) => Math.min(streak, 5) * 10;

export function runReducer(s: RunState, a: RunAction, rules: RunRules = {}): RunState {
  if (a.type === 'next') {
    if (s.phase !== 'right' && s.phase !== 'wrong') return s;
    const index = s.index + 1;
    if (index >= s.items.length) return { ...s, phase: 'done' };
    return { ...s, index, phase: 'ask', removed: [], chosen: null, tries: 0, lastPoints: 0, lastCoins: 0 };
  }
  if (s.phase !== 'ask' && s.phase !== 'retry') return s;
  const item = s.items[s.index]!;
  if (s.removed.includes(a.choice) || a.choice < 0 || a.choice >= item.options.length) return s;
  if (a.choice === item.answer) {
    const first = s.tries === 0;
    const streak = first ? s.streak + 1 : 0;
    const points = (first ? 100 : 40) + (first ? streakBonus(s.streak) : 0);
    const coins = first ? 1 + (streak >= 3 ? 1 : 0) : 0;
    return { ...s, phase: 'right', chosen: a.choice, streak, best: Math.max(s.best, streak), score: s.score + points, coins: s.coins + coins, correct: s.correct + 1, firstTry: s.firstTry + (first ? 1 : 0), lastPoints: points, lastCoins: coins };
  }
  const missed = s.missed.includes(item.id) ? s.missed : [...s.missed, item.id];
  const tries = s.tries + 1;
  const removed = [...s.removed, a.choice];
  const left = item.options.length - removed.length;
  const canRetry = rules.retry && tries < (rules.maxTries ?? 2) && left >= 2;
  return { ...s, phase: canRetry ? 'retry' : 'wrong', chosen: a.choice, tries, removed, streak: 0, missed, lastPoints: 0, lastCoins: 0 };
}

export function runStars(s: RunState): 0 | 1 | 2 | 3 {
  const total = Math.max(1, s.items.length);
  const r = s.firstTry / total;
  return r >= 0.9 ? 3 : r >= 0.7 ? 2 : r >= 0.4 ? 1 : 0;
}
