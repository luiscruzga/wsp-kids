/**
 * Host-authoritative helpers for a group "Trivia del colegio" inside a video call.
 * The host builds the queue with a seed, broadcasts `toPublicRound(round)` (no answer) and
 * scores everyone's answers with `scoreAnswer`. Pure and deterministic: same pack + seed => same rounds.
 */
import type { StudyPack, StudyQuestion } from '@/lib/api-types';
import { pickQuiz, quizPool, type QuizItem } from './logic/pool';
import { answersMatch } from './text';

export interface Round extends QuizItem {
  index: number;
  /** ms the players have to answer */
  timeLimitMs: number;
}

export type PublicRound = Omit<Round, 'answer' | 'explanation'>;

export function timeLimitFor(difficulty: 1 | 2 | 3): number {
  return difficulty === 3 ? 20000 : difficulty === 2 ? 16000 : 12000;
}

export function createRoundQueue(pack: Pick<StudyPack, 'questions' | 'vocabulary'>, seed: number, n: number): Round[] {
  const pool = quizPool(pack, seed);
  return pickQuiz(pool, seed, n, { allowRepeat: false }).map((q, index) => ({ ...q, index, timeLimitMs: timeLimitFor(q.difficulty) }));
}

export function toPublicRound(r: Round): PublicRound {
  const { answer: _a, explanation: _e, ...rest } = r;
  return rest;
}

export type AnswerValue = number | boolean | string | string[] | null;

export interface ScoredAnswer {
  correct: boolean;
  points: number;
}

/** 0 points if wrong; 100 base + up to 100 speed bonus if right (linear over the time limit). */
export function scoreAnswer(question: Round | QuizItem | StudyQuestion, answer: AnswerValue, msElapsed: number): ScoredAnswer {
  const correct = isCorrect(question, answer);
  if (!correct) return { correct, points: 0 };
  const limit = 'timeLimitMs' in question ? question.timeLimitMs : timeLimitFor((question.difficulty ?? 2) as 1 | 2 | 3);
  const t = Math.min(Math.max(msElapsed, 0), limit);
  return { correct, points: 100 + Math.round(100 * (1 - t / limit)) };
}

export function isCorrect(q: Round | QuizItem | StudyQuestion, answer: AnswerValue): boolean {
  if (answer === null || answer === undefined) return false;
  if ('kind' in q) return typeof answer === 'number' ? answer === q.answer : typeof answer === 'boolean' && q.kind === 'tf' ? (answer ? 0 : 1) === q.answer : false;
  switch (q.type) {
    case 'mc':
      return typeof answer === 'number' && answer === q.answer;
    case 'tf':
      return typeof answer === 'boolean' ? answer === q.answer : typeof answer === 'number' ? (answer === 0) === q.answer : false;
    case 'fill':
      return typeof answer === 'string' && Array.isArray(q.answer) && answersMatch(answer, q.answer);
    case 'order':
      return Array.isArray(answer) && !!q.options && answer.length === q.options.length && answer.every((x, i) => x === q.options![i]);
    case 'match':
      return Array.isArray(answer) && !!q.pairs && answer.length === q.pairs.length && answer.every((b, i) => b === q.pairs![i]!.b);
    default:
      return false;
  }
}
