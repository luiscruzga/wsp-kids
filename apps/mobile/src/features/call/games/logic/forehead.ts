/** Forehead games: "¿Quién soy?", "¡No lo digas!" and "Número en la frente". Pure reducers. */
import { FORBIDDEN, WHO_AM_I } from '../banks';
import type { GameAction, GameCtx, GameDef, GameSession } from '../types';
import { addScore, finish, isObserverId, pickFresh, pickMany, presentPlayers, randInt } from '../util';

const str = (v: unknown) => (typeof v === 'string' ? v : '');

// ───────────────────────── ¿Quién soy? ─────────────────────────

export interface QuienSoyData {
  words: Record<string, string>;
  used: string[];
  /** Player → votes from the others after tapping "¡Lo adiviné!". */
  claims: Record<string, { yes: string[]; no: string[] }>;
  target: number;
}

/** Majority of the *other* present players (at least 1). */
export const votesNeeded = (others: number) => Math.max(1, Math.ceil(others / 2));

function newWord(d: QuienSoyData, id: string, rand: () => number): QuienSoyData {
  const w = pickFresh(WHO_AM_I, [...d.used, ...Object.values(d.words)], rand);
  return { ...d, words: { ...d.words, [id]: w }, used: [...d.used, w] };
}

export const quienSoy: GameDef<QuienSoyData> = {
  id: 'quien-soy',
  title: '¿Quién soy?',
  emoji: '🤔',
  color: '#FFC83D',
  minPlayers: 2,
  blurb: 'Tienes una palabra en la frente. ¡Adivina qué eres!',
  rules: ['Todos ven tu palabra menos tú 🙈', 'Haz preguntas de sí o no en voz alta', 'Toca "¡Lo adiviné!" y los demás confirman 👍', 'El primero en llegar a 3 puntos gana'],
  voiceOk: true,
  init(players, ctx) {
    const ws = pickMany(WHO_AM_I, players.length, [], ctx.rand);
    return { data: { words: Object.fromEntries(players.map((p, i) => [p, ws[i]])), used: ws, claims: {}, target: 3 } };
  },
  reduce(s, a, ctx) {
    const d = s.data;
    if (a.type === 'sys:join') {
      if (s.players.includes(a.from) || isObserverId(a.from)) return s;
      return { ...s, players: [...s.players, a.from], scores: { ...s.scores, [a.from]: 0 }, data: newWord(d, a.from, ctx.rand) };
    }
    if (a.type === 'sys:left') {
      const claims = { ...d.claims };
      delete claims[a.from];
      return { ...s, players: s.players.filter((p) => p !== a.from), data: { ...d, claims } };
    }
    if (s.over || !s.players.includes(a.from)) return s;
    if (a.type === 'claim') {
      if (d.claims[a.from]) return s;
      return { ...s, data: { ...d, claims: { ...d.claims, [a.from]: { yes: [], no: [] } } } };
    }
    if (a.type === 'skip') {
      const claims = { ...d.claims };
      delete claims[a.from];
      return { ...s, data: { ...newWord(d, a.from, ctx.rand), claims } };
    }
    if (a.type === 'vote') {
      const target = str(a.target);
      const claim = d.claims[target];
      if (!claim || target === a.from || claim.yes.includes(a.from) || claim.no.includes(a.from)) return s;
      const ok = a.ok === true;
      const next = ok ? { yes: [...claim.yes, a.from], no: claim.no } : { yes: claim.yes, no: [...claim.no, a.from] };
      const need = votesNeeded(presentPlayers(s, ctx).filter((p) => p !== target).length);
      const claims = { ...d.claims, [target]: next };
      if (next.yes.length >= need) {
        delete claims[target];
        const scores = addScore(s.scores, target, 1);
        const out: GameSession<QuienSoyData> = { ...s, scores, round: s.round + 1, data: { ...newWord(d, target, ctx.rand), claims } };
        return scores[target] >= d.target ? finish(out, [target]) : out;
      }
      if (next.no.length >= need) delete claims[target];
      return { ...s, data: { ...d, claims } };
    }
    return s;
  },
};

// ───────────────────────── ¡No lo digas! ─────────────────────────

export interface NoLoDigasData {
  words: Record<string, string>;
  out: string[];
  votes: Record<string, string[]>;
  endsAt: number;
}

export const NO_LO_DIGAS_MS = 3 * 60_000;
/** Votes needed to eliminate someone: 2 when there are 3+ present players. */
export const saidVotesNeeded = (presentCount: number) => (presentCount >= 3 ? 2 : 1);

function checkLastStanding(s: GameSession<NoLoDigasData>, ctx: GameCtx): GameSession<NoLoDigasData> {
  const alive = presentPlayers(s, ctx).filter((p) => !s.data.out.includes(p));
  if (alive.length <= 1 && s.players.length >= 2) {
    const scores = alive.reduce((acc, p) => addScore(acc, p, 3), s.scores);
    return finish({ ...s, scores }, alive);
  }
  return s;
}

export const noLoDigas: GameDef<NoLoDigasData> = {
  id: 'no-lo-digas',
  title: '¡No lo digas!',
  emoji: '🤐',
  color: '#FF7AA8',
  minPlayers: 2,
  blurb: 'Tienes una palabra prohibida… ¡y los demás quieren que la digas!',
  rules: ['Todos ven tu palabra prohibida menos tú', 'Conversen y hagan preguntas tramposas 😏', 'Si alguien la dice, toca "¡Lo dijo! 💥" en su video', 'Gana el último en pie (3 minutos)'],
  voiceOk: true,
  init(players, ctx) {
    const ws = pickMany(FORBIDDEN, players.length, [], ctx.rand);
    return { data: { words: Object.fromEntries(players.map((p, i) => [p, ws[i]])), out: [], votes: {}, endsAt: ctx.now + NO_LO_DIGAS_MS } };
  },
  reduce(s, a, ctx) {
    const d = s.data;
    if (a.type === 'sys:join') {
      if (s.players.includes(a.from) || isObserverId(a.from)) return s;
      const w = pickFresh(FORBIDDEN, Object.values(d.words), ctx.rand);
      return { ...s, players: [...s.players, a.from], scores: { ...s.scores, [a.from]: 0 }, data: { ...d, words: { ...d.words, [a.from]: w } } };
    }
    if (a.type === 'sys:left') return checkLastStanding({ ...s, players: s.players.filter((p) => p !== a.from) }, ctx);
    if (s.over || !s.players.includes(a.from)) return s;
    if (a.type === 'said') {
      const target = str(a.target);
      if (target === a.from || !s.players.includes(target) || d.out.includes(target)) return s;
      const prev = d.votes[target] ?? [];
      if (prev.includes(a.from)) return s;
      const votes = { ...d.votes, [target]: [...prev, a.from] };
      if (votes[target].length >= saidVotesNeeded(presentPlayers(s, ctx).length)) {
        delete votes[target];
        // everyone who's still in gets a point for surviving one more
        const survivors = s.players.filter((p) => p !== target && !d.out.includes(p));
        const scores = survivors.reduce((acc, p) => addScore(acc, p, 1), s.scores);
        return checkLastStanding({ ...s, scores, round: s.round + 1, data: { ...d, out: [...d.out, target], votes } }, ctx);
      }
      return { ...s, data: { ...d, votes } };
    }
    return s;
  },
  tick(s, ctx) {
    if (s.over || ctx.now < s.data.endsAt) return s;
    const alive = s.players.filter((p) => !s.data.out.includes(p));
    const scores = alive.reduce((acc, p) => addScore(acc, p, 2), s.scores);
    return finish({ ...s, scores }, alive);
  },
};

// ───────────────────────── Número en la frente ─────────────────────────

export type NumHint = 'up' | 'down' | 'ok';

export interface NumeroData {
  nums: Record<string, number>;
  attempts: Record<string, number>;
  solved: string[];
  /** Last hint per player; `n` increases so the UI can animate each new hint. */
  hint: Record<string, { k: NumHint; n: number; at: number; by: string }>;
}

/** Ignore a second "más alto/bajo" for the same guess pressed by another kid within this window. */
export const HINT_DEBOUNCE_MS = 1500;

function numeroDone(s: GameSession<NumeroData>, ctx: GameCtx): GameSession<NumeroData> {
  const pending = presentPlayers(s, ctx).filter((p) => !s.data.solved.includes(p));
  if (pending.length > 0 || s.data.solved.length === 0) return s;
  const best = Math.min(...s.data.solved.map((p) => s.data.attempts[p] ?? 99));
  return finish(s, s.data.solved.filter((p) => (s.data.attempts[p] ?? 99) === best));
}

export const numero: GameDef<NumeroData> = {
  id: 'numero',
  title: 'Número en la frente',
  emoji: '🔢',
  color: '#4DA8FF',
  minPlayers: 2,
  blurb: 'Adivina tu número del 1 al 100 con pistas de tus amigos.',
  rules: ['Cada uno tiene un número secreto en la frente', 'Di un número en voz alta', 'Los demás tocan ⬆️ Más alto, ⬇️ Más bajo o ✅ ¡Correcto!', 'Gana quien lo adivine en menos intentos'],
  voiceOk: true,
  init(players, ctx) {
    return { data: { nums: Object.fromEntries(players.map((p) => [p, randInt(1, 100, ctx.rand)])), attempts: {}, solved: [], hint: {} } };
  },
  reduce(s, a, ctx) {
    const d = s.data;
    if (a.type === 'sys:join') {
      if (s.players.includes(a.from) || isObserverId(a.from)) return s;
      return { ...s, players: [...s.players, a.from], scores: { ...s.scores, [a.from]: 0 }, data: { ...d, nums: { ...d.nums, [a.from]: randInt(1, 100, ctx.rand) } } };
    }
    if (a.type === 'sys:left') return numeroDone({ ...s, players: s.players.filter((p) => p !== a.from) }, ctx);
    if (s.over || !s.players.includes(a.from)) return s;
    if (a.type === 'hint') {
      const target = str(a.target);
      const k: NumHint | null = a.k === 'up' || a.k === 'down' || a.k === 'ok' ? a.k : null;
      if (!k || target === a.from || !s.players.includes(target) || d.solved.includes(target)) return s;
      const prev = d.hint[target];
      if (prev && prev.k === k && ctx.now - prev.at < HINT_DEBOUNCE_MS) return s;
      const attempts = { ...d.attempts, [target]: (d.attempts[target] ?? 0) + 1 };
      const hint = { ...d.hint, [target]: { k, n: (prev?.n ?? 0) + 1, at: ctx.now, by: a.from } };
      let out: GameSession<NumeroData> = { ...s, data: { ...d, attempts, hint } };
      if (k === 'ok') {
        out = { ...out, scores: addScore(s.scores, target, Math.max(1, 11 - attempts[target])), data: { ...out.data, solved: [...d.solved, target] } };
        out = numeroDone(out, ctx);
      }
      return out;
    }
    return s;
  },
};
