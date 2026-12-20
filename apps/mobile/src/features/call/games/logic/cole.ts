/**
 * "Trivia del colegio" in a call: the host picks a study pack (assigned by a parent or built-in),
 * builds the rounds with `createRoundQueue` and runs them. Kids only ever receive the public round
 * (no answer, no explanation) until the reveal; everyone answers on their own device and the host
 * scores with `scoreAnswer` (100 + speed bonus). Other kids don't need the pack.
 */
import type { Subject } from '@/lib/api-types';
import { createRoundQueue, scoreAnswer, toPublicRound, type PublicRound, type Round } from '@/features/learn/multiplayer';
import type { StudyPack } from '@/lib/api-types';
import { palette } from '@/theme/tokens';
import type { GameCtx, GameDef, GameSession } from '../types';
import { finish, presentPlayers, shuffle, sysJoinLeave } from '../util';

export const COLE_ROUNDS = 10;
const REVEAL_MS = 6000;
/** Grace for network latency after the visible countdown hits 0. */
const LATE_MS = 800;

export interface ColePackInfo {
  id: string;
  title: string;
  emoji: string;
  color: string;
  subject: Subject;
  grade: string;
}

export interface ColeAnswer {
  /** Option index; -1 in other kids' views until the reveal. */
  a: number;
  /** ms after the question appeared (host clock). */
  ms: number;
  ok?: boolean;
  pts?: number;
}

export interface ColeData {
  pack: ColePackInfo;
  /** Full rounds with answers: only on the host / next host candidate. */
  rounds: Round[];
  total: number;
  /** 0-based index of the current round. */
  idx: number;
  q: PublicRound;
  phase: 'q' | 'reveal';
  startedAt: number;
  endsAt: number;
  answers: Record<string, ColeAnswer>;
  /** Filled at the reveal. */
  reveal: { answer: number; explanation: string | null } | null;
  /** Right answers per kid (for the podium). */
  right: Record<string, number>;
}

export type ColeOpts = { pack: ColePackInfo; source: Pick<StudyPack, 'questions' | 'vocabulary'>; rounds?: number } | { pack: ColePackInfo; rounds: Round[] };

function isOpts(o: unknown): o is ColeOpts {
  return !!o && typeof o === 'object' && 'pack' in o && ('source' in o || Array.isArray((o as { rounds?: unknown }).rounds));
}

/** How many rounds a pack can give (0 = not playable). */
export function playableRounds(source: Pick<StudyPack, 'questions' | 'vocabulary'>): number {
  return createRoundQueue(source, 1, COLE_ROUNDS).length;
}

function ask(s: GameSession<ColeData>, idx: number, ctx: GameCtx): GameSession<ColeData> {
  const r = s.data.rounds[idx];
  return {
    ...s,
    round: idx + 1,
    data: { ...s.data, idx, q: toPublicRound(r), phase: 'q', startedAt: ctx.now, endsAt: ctx.now + r.timeLimitMs, answers: {}, reveal: null },
  };
}

function reveal(s: GameSession<ColeData>, ctx: GameCtx): GameSession<ColeData> {
  const d = s.data;
  const r = d.rounds[d.idx];
  const answers: Record<string, ColeAnswer> = {};
  const scores = { ...s.scores };
  const right = { ...d.right };
  for (const [id, x] of Object.entries(d.answers)) {
    const sc = scoreAnswer(r, x.a, x.ms);
    answers[id] = { ...x, ok: sc.correct, pts: sc.points };
    scores[id] = (scores[id] ?? 0) + sc.points;
    if (sc.correct) right[id] = (right[id] ?? 0) + 1;
  }
  return { ...s, scores, data: { ...d, answers, right, phase: 'reveal', endsAt: ctx.now + REVEAL_MS, reveal: { answer: r.answer, explanation: r.explanation } } };
}

function next(s: GameSession<ColeData>, ctx: GameCtx): GameSession<ColeData> {
  const d = s.data;
  if (d.idx + 1 >= d.total) return finish({ ...s, data: { ...d, endsAt: ctx.now } });
  return ask(s, d.idx + 1, ctx);
}

export const cole: GameDef<ColeData> = {
  id: 'cole',
  title: 'Trivia del colegio',
  emoji: '🎒',
  color: palette.mint,
  minPlayers: 1,
  blurb: 'Preguntas de tus materias del colegio. ¡Responde rápido y bien!',
  rules: ['10 preguntas de un tema del colegio.', 'Respuesta correcta: 100 puntos + bonus por rapidez.', 'Al final, ¡podio para los 3 mejores! 🏆'],
  voiceOk: true,
  stage: true,
  init(_players, ctx, raw) {
    if (!isOpts(raw)) throw new Error('cole: missing pack');
    const seed = Math.floor(ctx.rand() * 2 ** 31);
    const rounds = 'source' in raw ? createRoundQueue(raw.source, seed, raw.rounds ?? COLE_ROUNDS) : shuffle(raw.rounds, ctx.rand).map((r, index) => ({ ...r, index }));
    if (!rounds.length) throw new Error('cole: empty pack');
    const first = rounds[0];
    return {
      round: 1,
      data: {
        pack: raw.pack,
        rounds,
        total: rounds.length,
        idx: 0,
        q: toPublicRound(first),
        phase: 'q',
        startedAt: ctx.now,
        endsAt: ctx.now + first.timeLimitMs,
        answers: {},
        reveal: null,
        right: {},
      },
    };
  },
  reduce(s, a, ctx) {
    const j = sysJoinLeave(s, a);
    if (j) return j;
    const d = s.data;
    if (a.type === 'next') {
      // host skips the reveal pause
      if (a.from !== s.host || s.over || d.phase !== 'reveal') return s;
      return next(s, ctx);
    }
    if (a.type !== 'answer' || s.over || d.phase !== 'q' || !s.players.includes(a.from) || d.answers[a.from]) return s;
    const i = Number(a.i);
    if (!Number.isInteger(i) || i < 0 || i >= d.q.options.length || ctx.now > d.endsAt + LATE_MS) return s;
    const out = { ...s, data: { ...d, answers: { ...d.answers, [a.from]: { a: i, ms: ctx.now - d.startedAt } } } };
    const waiting = presentPlayers(out, ctx).filter((p) => !out.data.answers[p]);
    return waiting.length ? out : reveal(out, ctx);
  },
  tick(s, ctx) {
    const d = s.data;
    if (s.over) return s;
    if (d.phase === 'q' && ctx.now >= d.endsAt + LATE_MS) return reveal(s, ctx);
    if (d.phase === 'reveal' && ctx.now >= d.endsAt) return next(s, ctx);
    return s;
  },
  viewFor(s, viewer) {
    const d = s.data;
    const answers = d.phase === 'q' ? Object.fromEntries(Object.entries(d.answers).map(([id, x]) => [id, id === viewer ? x : { a: -1, ms: x.ms }])) : d.answers;
    return { ...s, data: { ...d, rounds: [], answers } };
  },
  restartOpts(s) {
    return s.data.rounds.length ? ({ pack: s.data.pack, rounds: s.data.rounds } satisfies ColeOpts) : null;
  },
};
