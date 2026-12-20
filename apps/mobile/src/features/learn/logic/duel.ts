/** "Duelo" local: two players, one device, buzzers. First right answer wins the round. Pure reducer. */
import type { QuizItem } from './pool';

export interface DuelState {
  items: QuizItem[];
  index: number;
  scores: [number, number];
  locked: [boolean, boolean];
  /** who won the current round (null = nobody yet / nobody) */
  winner: 0 | 1 | null;
  phase: 'question' | 'reveal' | 'done';
  picks: [number | null, number | null];
}

export type DuelAction = { type: 'buzz'; player: 0 | 1; choice: number } | { type: 'timeout' } | { type: 'next' };

export function duelInit(items: QuizItem[]): DuelState {
  return { items, index: 0, scores: [0, 0], locked: [false, false], winner: null, phase: items.length ? 'question' : 'done', picks: [null, null] };
}

export function duelReducer(s: DuelState, a: DuelAction): DuelState {
  if (a.type === 'next') {
    if (s.phase !== 'reveal') return s;
    const index = s.index + 1;
    if (index >= s.items.length) return { ...s, phase: 'done' };
    return { ...s, index, locked: [false, false], winner: null, phase: 'question', picks: [null, null] };
  }
  if (s.phase !== 'question') return s;
  if (a.type === 'timeout') return { ...s, phase: 'reveal', winner: null };
  if (s.locked[a.player]) return s;
  const item = s.items[s.index]!;
  const picks: [number | null, number | null] = [...s.picks];
  picks[a.player] = a.choice;
  if (a.choice === item.answer) {
    const scores: [number, number] = [...s.scores];
    scores[a.player] += 1;
    return { ...s, scores, winner: a.player, phase: 'reveal', picks };
  }
  const locked: [boolean, boolean] = [...s.locked];
  locked[a.player] = true;
  if (locked[0] && locked[1]) return { ...s, locked, phase: 'reveal', winner: null, picks };
  return { ...s, locked, picks };
}

export function duelWinner(s: DuelState): 0 | 1 | 'tie' {
  return s.scores[0] === s.scores[1] ? 'tie' : s.scores[0] > s.scores[1] ? 0 : 1;
}
