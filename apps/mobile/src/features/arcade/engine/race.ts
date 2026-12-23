/**
 * Races: everyone plays the same puzzle at the same time, each on their own board. It is a `TurnBasedGame`, so it runs
 * alone, against bots and online in a call without extra code. Pure (JSON state, seeded RNG).
 *
 * Nobody has "the turn" (`currentPlayer` = -1, `simultaneous`): the hosts accept actions from any seat. Bots and the
 * clock advance with a keyed auto step, which moves don't delay.
 */
import { rand } from '../rng';
import type { Difficulty } from '../types';
import type { Outcome, TurnBasedGame } from './turn';

export interface RaceState<B> {
  n: number;
  difficulty: Difficulty;
  variant?: string;
  seed: number;
  tick: number;
  /** Seats played by the computer. */
  cpu: boolean[];
  boards: B[];
  /** First seat that completed the goal. */
  winner: number | null;
}
export type RaceAction<A> = A | { t: 'tick' };

export interface RaceConfig<B, A> {
  id: string;
  /** Same `seed` for everyone: same puzzle. */
  init(seed: number, race: boolean, difficulty: Difficulty, variant?: string): B;
  /** Returns the same board when the action is illegal. */
  act(b: B, a: A, race: boolean, variant?: string): B;
  status(b: B, race: boolean): 'play' | 'won' | 'out';
  /** Higher = closer to winning. */
  progress(b: B): number;
  /** One bot step; `r` in [0, 1) is seeded. */
  bot(b: B, r: number, difficulty: Difficulty, race: boolean, variant?: string): B;
  tickMs(difficulty: Difficulty): number;
  /** Ticks a race lasts (no limit if missing). */
  limit?(difficulty: Difficulty): number;
  /** What the others may see of a board (keeps messages small and secrets safe). */
  redact(b: B): B;
  solo(b: B): { won: boolean; score: number; stars: number; summary: string };
  raceSummary(b: B): string;
}

/** Seconds left in a race with a clock. */
export function raceSecondsLeft(s: RaceState<unknown>, tickMs: number, limit: number) {
  return Math.max(0, Math.round(((limit - s.tick) * tickMs) / 1000));
}

export function raceGame<B, A>(c: RaceConfig<B, A>): TurnBasedGame<RaceState<B>, RaceAction<A>> {
  const isRace = (s: RaceState<B>) => s.n > 1;
  const timeUp = (s: RaceState<B>) => isRace(s) && !!c.limit && s.tick >= c.limit(s.difficulty);
  const finished = (s: RaceState<B>) => s.winner !== null || timeUp(s) || s.boards.every((b) => c.status(b, isRace(s)) !== 'play');
  const put = (s: RaceState<B>, i: number, b: B): RaceState<B> => ({
    ...s,
    boards: s.boards.map((x, j) => (j === i ? b : x)),
    winner: s.winner ?? (c.status(b, isRace(s)) === 'won' ? i : null),
  });

  return {
    id: c.id,
    minPlayers: 1,
    maxPlayers: 4,
    simultaneous: true,
    initialState(players, seed, o) {
      const n = Math.max(1, Math.min(4, players.length));
      const board = c.init(seed, n > 1, o.difficulty, o.variant);
      return { n, difficulty: o.difficulty, variant: o.variant, seed, tick: 0, cpu: Array.from({ length: n }, (_, i) => !!players[i]?.cpu), boards: Array.from({ length: n }, () => board), winner: null };
    },
    reduce(s, a, by) {
      if (finished(s)) return s;
      if ((a as { t: string }).t === 'tick') {
        if (by !== -1) return s;
        let next: RaceState<B> = { ...s, tick: s.tick + 1 };
        for (let i = 0; i < s.n && next.winner === null; i++) {
          if (!s.cpu[i] || c.status(next.boards[i], true) !== 'play') continue;
          let r: number;
          [r, next.seed] = rand(next.seed);
          next = put(next, i, c.bot(next.boards[i], r, s.difficulty, isRace(s), s.variant));
        }
        return next;
      }
      if (by < 0 || by >= s.n || c.status(s.boards[by], isRace(s)) !== 'play') return s;
      const b = c.act(s.boards[by], a as A, isRace(s), s.variant);
      if (b === s.boards[by]) return s;
      return put(s, by, b);
    },
    setCpu: (s, seat, cpu) => (s.cpu[seat] === cpu ? s : { ...s, cpu: s.cpu.map((x, i) => (i === seat ? cpu : x)) }),
    currentPlayer: () => -1,
    legalMoves: () => [],
    cpuMove: () => null,
    autoStep(s) {
      if (!isRace(s) || finished(s) || (!c.limit && !s.cpu.some(Boolean))) return null;
      return { action: { t: 'tick' }, delayMs: c.tickMs(s.difficulty), key: `t${s.tick}` };
    },
    outcome(s): Outcome | null {
      if (!finished(s)) return null;
      if (!isRace(s)) {
        const r = c.solo(s.boards[0]);
        return { winners: r.won ? [0] : [], ranking: [0], scores: [r.score], stars: r.stars, summary: r.summary };
      }
      const p = s.boards.map(c.progress);
      const ranking = p.map((_, i) => i).sort((a, b) => (a === s.winner ? -1 : b === s.winner ? 1 : p[b] - p[a]));
      const winners = s.winner !== null ? [s.winner] : ranking.filter((i) => p[i] === p[ranking[0]]);
      const draw = winners.length === s.n;
      return { winners: draw ? [] : winners, ranking, draw, summary: draw ? '¡Quedaron iguales!' : c.raceSummary(s.boards[winners[0]]) };
    },
    viewFor: (s, player) => (finished(s) ? s : { ...s, seed: 0, boards: s.boards.map((b, i) => (i === player ? b : c.redact(b))) }),
  };
}
