/** "Trivia relámpago": timed multiple choice + true/false, combos and lives. Pure reducer. */
import { scoreAnswer, timeLimitFor } from '../multiplayer';
import type { QuizItem } from './pool';

export interface TriviaState {
  items: QuizItem[];
  index: number;
  lives: number;
  combo: number;
  maxCombo: number;
  score: number;
  correct: number;
  answered: number;
  missed: string[];
  phase: 'question' | 'feedback' | 'done';
  chosen: number | null;
  lastPoints: number;
}

export type TriviaAction = { type: 'answer'; choice: number; ms: number } | { type: 'timeout' } | { type: 'next' };

export const TRIVIA_LIVES = 3;

export function triviaInit(items: QuizItem[], lives = TRIVIA_LIVES): TriviaState {
  return { items, index: 0, lives, combo: 0, maxCombo: 0, score: 0, correct: 0, answered: 0, missed: [], phase: items.length ? 'question' : 'done', chosen: null, lastPoints: 0 };
}

export const comboMultiplier = (combo: number) => 1 + Math.min(combo, 5) * 0.2;
export const triviaTimeLimit = (item: QuizItem) => timeLimitFor(item.difficulty);

export function triviaReducer(s: TriviaState, a: TriviaAction): TriviaState {
  if (a.type === 'next') {
    if (s.phase !== 'feedback') return s;
    const index = s.index + 1;
    if (s.lives <= 0 || index >= s.items.length) return { ...s, phase: 'done' };
    return { ...s, index, phase: 'question', chosen: null, lastPoints: 0 };
  }
  if (s.phase !== 'question') return s;
  const item = s.items[s.index]!;
  const choice = a.type === 'answer' ? a.choice : -1;
  const ms = a.type === 'answer' ? a.ms : triviaTimeLimit(item);
  const { correct, points } = scoreAnswer({ ...item, timeLimitMs: triviaTimeLimit(item), index: s.index }, choice, ms);
  if (correct) {
    const combo = s.combo + 1;
    const pts = Math.round(points * comboMultiplier(s.combo));
    return { ...s, phase: 'feedback', chosen: choice, combo, maxCombo: Math.max(s.maxCombo, combo), score: s.score + pts, correct: s.correct + 1, answered: s.answered + 1, lastPoints: pts };
  }
  return { ...s, phase: 'feedback', chosen: choice, combo: 0, lives: s.lives - 1, answered: s.answered + 1, missed: [...s.missed, item.id], lastPoints: 0 };
}
