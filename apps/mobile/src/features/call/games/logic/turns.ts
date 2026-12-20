/** Turn based games: "Mímica", "Ruleta de retos" and "Basta". Pure reducers. */
import { BASTA_CATEGORIES, BASTA_LETTERS, CHALLENGES, MIME } from '../banks';
import type { GameCtx, GameDef, GameSession } from '../types';
import { addScore, finish, isObserverId, pickFresh, pickMany, shuffle, sysJoinLeave } from '../util';

const str = (v: unknown) => (typeof v === 'string' ? v : '');

/** Next index in `order` (after `from`) whose player is present. */
export function nextPresent(order: readonly string[], from: number, present: readonly string[]): number {
  for (let i = 1; i <= order.length; i++) {
    const idx = from + i;
    if (present.includes(order[idx % order.length])) return idx;
  }
  return from + 1;
}

// ───────────────────────── Mímica ─────────────────────────

export interface MimicaData {
  order: string[];
  turn: number;
  actor: string;
  word: string;
  used: string[];
  phase: 'acting' | 'reveal';
  endsAt: number;
  lastGuesser: string | null;
  turnsEach: number;
}

export const MIMICA_TURN_MS = 60_000;
const REVEAL_MS = 3500;

function mimicaNextTurn(s: GameSession<MimicaData>, ctx: GameCtx): GameSession<MimicaData> {
  const d = s.data;
  const order = d.order.filter((p) => s.players.includes(p));
  if (order.length < 2) return finish(s);
  const turn = nextPresent(order, d.turn, ctx.present);
  if (turn >= order.length * d.turnsEach) return finish({ ...s, data: { ...d, order } });
  const word = pickFresh(MIME, d.used, ctx.rand);
  return {
    ...s,
    round: Math.floor(turn / order.length) + 1,
    data: { ...d, order, turn, actor: order[turn % order.length], word, used: [...d.used, word], phase: 'acting', endsAt: ctx.now + MIMICA_TURN_MS, lastGuesser: null },
  };
}

export const mimica: GameDef<MimicaData> = {
  id: 'mimica',
  title: 'Mímica',
  emoji: '🎭',
  color: '#2EC4A6',
  minPlayers: 2,
  blurb: 'Actúa la palabra secreta sin hablar. ¡Los demás adivinan!',
  rules: ['Al actor le aparece una palabra secreta', 'Actúa sin hablar frente a la cámara 🤫', 'Los demás gritan sus ideas', 'El actor toca a quien adivinó primero: ¡punto para los dos!'],
  voiceOk: false,
  init(players, ctx) {
    const order = shuffle(players, ctx.rand);
    const word = pickFresh(MIME, [], ctx.rand);
    return { data: { order, turn: 0, actor: order[0], word, used: [word], phase: 'acting', endsAt: ctx.now + MIMICA_TURN_MS, lastGuesser: null, turnsEach: 2 }, round: 1 };
  },
  reduce(s, a, ctx) {
    const d = s.data;
    if (a.type === 'sys:join') {
      const j = sysJoinLeave(s, a);
      return j && !d.order.includes(a.from) && !isObserverId(a.from) ? { ...j, data: { ...d, order: [...d.order, a.from] } } : (j ?? s);
    }
    if (a.type === 'sys:left') {
      const j = sysJoinLeave(s, a)!;
      return d.actor === a.from && d.phase === 'acting' ? { ...j, data: { ...d, phase: 'reveal', endsAt: ctx.now + 1500, lastGuesser: null } } : j;
    }
    if (s.over || a.from !== d.actor || d.phase !== 'acting') return s;
    if (a.type === 'guessed') {
      const by = str(a.by);
      if (by === d.actor || !s.players.includes(by)) return s;
      const scores = addScore(addScore(s.scores, by, 1), d.actor, 1);
      return { ...s, scores, data: { ...d, phase: 'reveal', endsAt: ctx.now + REVEAL_MS, lastGuesser: by } };
    }
    if (a.type === 'pass') {
      const word = pickFresh(MIME, d.used, ctx.rand);
      return { ...s, data: { ...d, word, used: [...d.used, word] } };
    }
    return s;
  },
  tick(s, ctx) {
    if (s.over || ctx.now < s.data.endsAt) return s;
    if (s.data.phase === 'acting') return { ...s, data: { ...s.data, phase: 'reveal', endsAt: ctx.now + REVEAL_MS, lastGuesser: null } };
    return mimicaNextTurn(s, ctx);
  },
};

// ───────────────────────── Ruleta de retos ─────────────────────────

export interface RuletaData {
  phase: 'idle' | 'spinning' | 'doing' | 'rating';
  order: string[];
  turn: number;
  target: string | null;
  challenge: string | null;
  used: string[];
  /** Final wheel rotation in degrees (UI animates to it). */
  angle: number;
  until: number;
  ratings: Record<string, number>;
  turnsEach: number;
}

export const SPIN_MS = 3200;
export const RATING_MS = 20_000;

/** Rotation that leaves segment `index` (of `count`) under the pointer at the top. */
export function wheelAngle(index: number, count: number, spins: number, jitter: number): number {
  const seg = 360 / Math.max(1, count);
  return spins * 360 + (360 - (index * seg + seg / 2)) + (jitter - 0.5) * seg * 0.6;
}

function closeRating(s: GameSession<RuletaData>): GameSession<RuletaData> {
  const d = s.data;
  const sum = Object.values(d.ratings).reduce((x, y) => x + y, 0);
  const scores = d.target ? addScore(s.scores, d.target, sum) : s.scores;
  const turn = d.turn + 1;
  const next: GameSession<RuletaData> = { ...s, scores, round: Math.floor(turn / Math.max(1, d.order.length)) + 1, data: { ...d, phase: 'idle', turn, target: null, challenge: null, ratings: {} } };
  return turn >= d.order.length * d.turnsEach ? finish(next) : next;
}

export const ruleta: GameDef<RuletaData> = {
  id: 'ruleta',
  title: 'Ruleta de retos',
  emoji: '🎡',
  color: '#7C5CFF',
  minPlayers: 2,
  blurb: 'Gira la ruleta: ¡a quien le toque hace un reto chistoso!',
  rules: ['Cualquiera puede girar la ruleta', 'A quien le toque recibe un reto 🤪', 'Cuando termine, los demás votan con estrellas ⭐', 'Las estrellas suman puntos'],
  voiceOk: true,
  init(players, ctx) {
    return { data: { phase: 'idle', order: shuffle(players, ctx.rand), turn: 0, target: null, challenge: null, used: [], angle: 0, until: 0, ratings: {}, turnsEach: 2 }, round: 1 };
  },
  reduce(s, a, ctx) {
    const d = s.data;
    if (a.type === 'sys:join') {
      const j = sysJoinLeave(s, a);
      return j && !d.order.includes(a.from) && !isObserverId(a.from) ? { ...j, data: { ...d, order: [...d.order, a.from] } } : (j ?? s);
    }
    if (a.type === 'sys:left') {
      const j = sysJoinLeave(s, a)!;
      const order = d.order.filter((p) => p !== a.from);
      if (d.target === a.from) return { ...j, data: { ...d, order, phase: 'idle', target: null, challenge: null, ratings: {} } };
      return { ...j, data: { ...d, order } };
    }
    if (s.over || !s.players.includes(a.from)) return s;
    if (a.type === 'spin' && d.phase === 'idle') {
      const idx = nextPresent(d.order, d.turn - 1, ctx.present) % d.order.length;
      const target = d.order[idx];
      const challenge = pickFresh(CHALLENGES, d.used, ctx.rand);
      const angle = wheelAngle(idx, d.order.length, 5, ctx.rand());
      return { ...s, data: { ...d, phase: 'spinning', target, challenge, used: [...d.used, challenge], angle, until: ctx.now + SPIN_MS, ratings: {} } };
    }
    if (a.type === 'done' && d.phase === 'doing' && (a.from === d.target || a.from === s.host)) {
      return { ...s, data: { ...d, phase: 'rating', until: ctx.now + RATING_MS } };
    }
    if (a.type === 'rate' && d.phase === 'rating' && a.from !== d.target) {
      const stars = Math.max(1, Math.min(3, Math.round(Number(a.stars) || 0)));
      const ratings = { ...d.ratings, [a.from]: stars };
      const raters = s.players.filter((p) => p !== d.target && ctx.present.includes(p));
      const out = { ...s, data: { ...d, ratings } };
      return raters.every((p) => ratings[p]) ? closeRating(out) : out;
    }
    return s;
  },
  tick(s, ctx) {
    const d = s.data;
    if (s.over) return s;
    if (d.phase === 'spinning' && ctx.now >= d.until) return { ...s, data: { ...d, phase: 'doing', until: 0 } };
    if (d.phase === 'rating' && ctx.now >= d.until) return closeRating(s);
    return s;
  },
};

// ───────────────────────── Basta / Tutti frutti ─────────────────────────

export interface BastaData {
  letter: string;
  cats: string[];
  usedLetters: string[];
  phase: 'thinking' | 'scoring';
  endsAt: number;
  caller: string | null;
  /** Points awarded this round (so the host sees what they gave). */
  awarded: Record<string, number>;
  total: number;
}

export const BASTA_MS = 60_000;

function bastaRound(d: Pick<BastaData, 'usedLetters'>, ctx: GameCtx) {
  const letter = pickFresh(BASTA_LETTERS, d.usedLetters, ctx.rand);
  return { letter, cats: pickMany(BASTA_CATEGORIES, 4, [], ctx.rand), usedLetters: [...d.usedLetters, letter], phase: 'thinking' as const, endsAt: ctx.now + BASTA_MS, caller: null, awarded: {} };
}

export const basta: GameDef<BastaData> = {
  id: 'basta',
  title: 'Basta',
  emoji: '✋',
  color: '#A6E22E',
  minPlayers: 2,
  blurb: 'Una letra, cuatro categorías. ¡Di tus respuestas antes que nadie!',
  rules: ['Sale una letra y 4 categorías', 'Piensa una palabra para cada una', 'El primero que termine toca "¡Basta!"', 'Digan sus respuestas en voz alta; quien inició el juego da los puntos'],
  voiceOk: true,
  init(_players, ctx) {
    return { data: { ...bastaRound({ usedLetters: [] }, ctx), total: 5 }, round: 1 };
  },
  reduce(s, a, ctx) {
    const d = s.data;
    const j = sysJoinLeave(s, a);
    if (j) return j;
    if (s.over || !s.players.includes(a.from)) return s;
    if (a.type === 'basta' && d.phase === 'thinking') return { ...s, data: { ...d, phase: 'scoring', caller: a.from } };
    if (a.from !== s.host || d.phase !== 'scoring') return s;
    if (a.type === 'award') {
      const target = str(a.target);
      const delta = a.delta === -1 ? -1 : 1;
      const cur = d.awarded[target] ?? 0;
      if (!s.players.includes(target) || cur + delta < 0 || cur + delta > d.cats.length + 1) return s;
      return { ...s, scores: addScore(s.scores, target, delta), data: { ...d, awarded: { ...d.awarded, [target]: cur + delta } } };
    }
    if (a.type === 'next') {
      if (s.round >= d.total) return finish(s);
      return { ...s, round: s.round + 1, data: { ...d, ...bastaRound(d, ctx) } };
    }
    return s;
  },
  tick(s, ctx) {
    if (s.over || s.data.phase !== 'thinking' || ctx.now < s.data.endsAt) return s;
    return { ...s, data: { ...s.data, phase: 'scoring', caller: null } };
  },
};
