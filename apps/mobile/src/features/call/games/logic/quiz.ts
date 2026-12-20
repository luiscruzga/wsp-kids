/** Quiz games ("Adivina el emoji", "Trivia") and "Piedra, papel o tijera". Pure reducers. */
import { EMOJI_PUZZLES, RPS, TRIVIA, type RpsChoice } from '../banks';
import type { GameCtx, GameDef, GameSession } from '../types';
import { addScore, finish, shuffle, sysJoinLeave } from '../util';

// ───────────────────────── Quiz engine ─────────────────────────

export interface QuizItem {
  prompt: string;
  /** Prompt is an emoji puzzle (render big). */
  big: boolean;
  tag?: string;
  options: string[];
  correct: number;
}

export interface QuizData {
  used: number[];
  item: QuizItem;
  phase: 'q' | 'reveal';
  startedAt: number;
  endsAt: number;
  answers: Record<string, { i: number; at: number }>;
  /** First correct answer ("first" mode). */
  first: string | null;
  /** Points won this question (for the reveal animation). */
  gained: Record<string, number>;
  total: number;
}

type Mode = { kind: 'first' } | { kind: 'speed'; base: number; bonus: number };

function makeQuiz(opts: {
  id: 'emoji' | 'trivia';
  title: string;
  emoji: string;
  color: string;
  blurb: string;
  rules: string[];
  count: number;
  questionMs: number;
  total: number;
  mode: Mode;
  item: (i: number, ctx: GameCtx) => QuizItem;
}): GameDef<QuizData> {
  const REVEAL_MS = 3500;
  const fresh = (used: number[], ctx: GameCtx) => {
    const pool = Array.from({ length: opts.count }, (_, i) => i).filter((i) => !used.includes(i));
    const idx = (pool.length ? pool : Array.from({ length: opts.count }, (_, i) => i))[Math.floor(ctx.rand() * (pool.length || opts.count))];
    return { idx, item: opts.item(idx, ctx) };
  };
  const ask = (s: GameSession<QuizData>, ctx: GameCtx): GameSession<QuizData> => {
    const { idx, item } = fresh(s.data.used, ctx);
    return { ...s, data: { ...s.data, used: [...s.data.used, idx], item, phase: 'q', startedAt: ctx.now, endsAt: ctx.now + opts.questionMs, answers: {}, first: null, gained: {} } };
  };
  const reveal = (s: GameSession<QuizData>, ctx: GameCtx): GameSession<QuizData> => ({ ...s, data: { ...s.data, phase: 'reveal', endsAt: ctx.now + REVEAL_MS } });

  return {
    id: opts.id,
    title: opts.title,
    emoji: opts.emoji,
    color: opts.color,
    minPlayers: 1,
    blurb: opts.blurb,
    rules: opts.rules,
    voiceOk: true,
    init(_players, ctx) {
      const { idx, item } = fresh([], ctx);
      return { data: { used: [idx], item, phase: 'q', startedAt: ctx.now, endsAt: ctx.now + opts.questionMs, answers: {}, first: null, gained: {}, total: opts.total }, round: 1 };
    },
    reduce(s, a, ctx) {
      const j = sysJoinLeave(s, a);
      if (j) return j;
      const d = s.data;
      if (s.over || d.phase !== 'q' || a.type !== 'answer' || !s.players.includes(a.from) || d.answers[a.from]) return s;
      const i = Number(a.i);
      if (!Number.isInteger(i) || i < 0 || i >= d.item.options.length) return s;
      const answers = { ...d.answers, [a.from]: { i, at: ctx.now } };
      let scores = s.scores;
      let first = d.first;
      const gained = { ...d.gained };
      if (i === d.item.correct) {
        if (opts.mode.kind === 'first') {
          if (!first) {
            first = a.from;
            gained[a.from] = 1;
            scores = addScore(scores, a.from, 1);
          }
        } else {
          const left = Math.max(0, d.endsAt - ctx.now) / opts.questionMs;
          const pts = opts.mode.base + Math.round(opts.mode.bonus * left);
          gained[a.from] = pts;
          scores = addScore(scores, a.from, pts);
        }
      }
      const out: GameSession<QuizData> = { ...s, scores, data: { ...d, answers, first, gained } };
      const everyone = s.players.filter((p) => ctx.present.includes(p)).every((p) => answers[p]);
      return (opts.mode.kind === 'first' && first) || everyone ? reveal(out, ctx) : out;
    },
    tick(s, ctx) {
      if (s.over || ctx.now < s.data.endsAt) return s;
      if (s.data.phase === 'q') return reveal(s, ctx);
      if (s.round >= s.data.total) return finish(s);
      return ask({ ...s, round: s.round + 1 }, ctx);
    },
  };
}

function withShuffledOptions(right: string, wrong: readonly string[], ctx: GameCtx) {
  const options = shuffle([right, ...wrong], ctx.rand);
  return { options, correct: options.indexOf(right) };
}

export const emojiGame = makeQuiz({
  id: 'emoji',
  title: 'Adivina el emoji',
  emoji: '🧩',
  color: '#FF6B3D',
  blurb: '¿Qué significan estos emojis? ¡El más rápido gana!',
  rules: ['Aparecen unos emojis que forman una palabra', 'Elige una de las 4 respuestas', 'El primero en acertar gana el punto ⚡', 'Si te equivocas, esperas a la próxima'],
  count: EMOJI_PUZZLES.length,
  questionMs: 20_000,
  total: 8,
  mode: { kind: 'first' },
  item: (i, ctx) => {
    const p = EMOJI_PUZZLES[i];
    return { prompt: p.e, big: true, ...withShuffledOptions(p.a, p.d, ctx) };
  },
});

export const trivia = makeQuiz({
  id: 'trivia',
  title: 'Trivia gamer',
  emoji: '🧠',
  color: '#4DA8FF',
  blurb: 'Preguntas de juegos, animales, ciencia y Chile. ¡Rápido!',
  rules: ['10 preguntas con 4 opciones', 'Tienes 15 segundos ⏱️', 'Acertar da 5 puntos, y más si respondes rápido', '¡Gana quien sume más!'],
  count: TRIVIA.length,
  questionMs: 15_000,
  total: 10,
  mode: { kind: 'speed', base: 5, bonus: 5 },
  item: (i, ctx) => {
    const q = TRIVIA[i];
    const right = q.o[q.c];
    return { prompt: q.q, big: false, tag: q.cat, ...withShuffledOptions(right, q.o.filter((_, k) => k !== q.c), ctx) };
  },
});

// ───────────────────────── Piedra, papel o tijera ─────────────────────────

export interface PptData {
  /** Players in the current bracket round, paired (0,1), (2,3)… An odd last one gets a bye. */
  entrants: string[];
  advancing: string[];
  match: number;
  a: string;
  b: string;
  wins: Record<string, number>;
  choices: Record<string, RpsChoice>;
  phase: 'choose' | 'reveal' | 'matchEnd';
  until: number;
  last: { a: RpsChoice; b: RpsChoice; w: string | null } | null;
  bracketRound: number;
  firstTo: number;
}

export const PPT_CHOOSE_MS = 15_000;
const PPT_REVEAL_MS = 2600;

export function rpsWinner(x: RpsChoice, y: RpsChoice): 0 | 1 | -1 {
  if (x === y) return 0;
  return (x === 'piedra' && y === 'tijera') || (x === 'papel' && y === 'piedra') || (x === 'tijera' && y === 'papel') ? 1 : -1;
}

const isChoice = (v: unknown): v is RpsChoice => typeof v === 'string' && v in RPS;

/** Sets up the next match in the bracket (or the next bracket round / the champion). */
export function nextMatch(s: GameSession<PptData>, ctx: GameCtx): GameSession<PptData> {
  let d = s.data;
  let { entrants, advancing, match, bracketRound } = d;
  for (let guard = 0; guard < 64; guard++) {
    if (match * 2 + 1 < entrants.length) {
      const a = entrants[match * 2];
      const b = entrants[match * 2 + 1];
      // walkover if someone already left
      if (!s.players.includes(a) || !s.players.includes(b)) {
        const w = s.players.includes(a) ? a : s.players.includes(b) ? b : null;
        if (w) advancing = [...advancing, w];
        match++;
        continue;
      }
      d = { ...d, entrants, advancing, match, bracketRound, a, b, wins: { [a]: 0, [b]: 0 }, choices: {}, phase: 'choose', until: ctx.now + PPT_CHOOSE_MS, last: null };
      return { ...s, round: bracketRound, data: d };
    }
    if (match * 2 < entrants.length && s.players.includes(entrants[match * 2])) advancing = [...advancing, entrants[match * 2]]; // bye
    if (advancing.length <= 1) {
      const champ = advancing[0];
      const scores = champ ? addScore(s.scores, champ, 3) : s.scores;
      return finish({ ...s, scores, data: { ...d, entrants, advancing, match } }, champ ? [champ] : []);
    }
    entrants = advancing;
    advancing = [];
    match = 0;
    bracketRound++;
  }
  return finish(s);
}

export const ppt: GameDef<PptData> = {
  id: 'ppt',
  title: 'Piedra, papel o tijera',
  emoji: '✊',
  color: '#FFC83D',
  minPlayers: 2,
  blurb: 'Duelos al mejor de 5. Con más amigos, ¡torneo!',
  rules: ['Elige en secreto: ✊ ✋ ✌️', 'Se revelan al mismo tiempo', 'Gana el duelo quien llegue a 3', 'Si son más de 2, se arma un torneo 🏆'],
  voiceOk: true,
  init(players, ctx) {
    const entrants = shuffle(players, ctx.rand);
    const base: PptData = { entrants, advancing: [], match: 0, a: '', b: '', wins: {}, choices: {}, phase: 'choose', until: 0, last: null, bracketRound: 1, firstTo: 3 };
    const s = nextMatch({ sid: '', game: 'ppt', host: '', v: 0, startedAt: 0, players, scores: {}, round: 1, over: false, winners: [], data: base }, ctx);
    return { data: s.data, round: s.round };
  },
  reduce(s, a, ctx) {
    const d = s.data;
    if (a.type === 'sys:join') return sysJoinLeave(s, a) ?? s; // spectates until the next game
    if (a.type === 'sys:left') {
      const left = sysJoinLeave(s, a)!;
      if (!s.over && (a.from === d.a || a.from === d.b)) {
        const w = a.from === d.a ? d.b : d.a;
        return nextMatch({ ...left, data: { ...d, advancing: [...d.advancing, w], match: d.match + 1 } }, ctx);
      }
      return left;
    }
    if (s.over || a.type !== 'choose' || d.phase !== 'choose' || (a.from !== d.a && a.from !== d.b) || d.choices[a.from] || !isChoice(a.c)) return s;
    const choices = { ...d.choices, [a.from]: a.c };
    if (!choices[d.a] || !choices[d.b]) return { ...s, data: { ...d, choices } };
    return resolveThrow({ ...s, data: { ...d, choices } }, ctx);
  },
  tick(s, ctx) {
    const d = s.data;
    if (s.over || ctx.now < d.until) return s;
    if (d.phase === 'choose') {
      // someone took too long: pick for them
      const keys = Object.keys(RPS) as RpsChoice[];
      const choices = { ...d.choices };
      for (const p of [d.a, d.b]) if (!choices[p]) choices[p] = keys[Math.floor(ctx.rand() * 3)];
      return resolveThrow({ ...s, data: { ...d, choices } }, ctx);
    }
    if (d.phase === 'reveal') {
      const w = [d.a, d.b].find((p) => (d.wins[p] ?? 0) >= d.firstTo);
      if (w) return { ...s, scores: addScore(s.scores, w, 1), data: { ...d, phase: 'matchEnd', until: ctx.now + 3000 } };
      return { ...s, data: { ...d, phase: 'choose', choices: {}, until: ctx.now + PPT_CHOOSE_MS } };
    }
    const w = [d.a, d.b].find((p) => (d.wins[p] ?? 0) >= d.firstTo)!;
    return nextMatch({ ...s, data: { ...d, advancing: [...d.advancing, w], match: d.match + 1 } }, ctx);
  },
};

function resolveThrow(s: GameSession<PptData>, ctx: GameCtx): GameSession<PptData> {
  const d = s.data;
  const ca = d.choices[d.a];
  const cb = d.choices[d.b];
  const r = rpsWinner(ca, cb);
  const w = r === 1 ? d.a : r === -1 ? d.b : null;
  const wins = w ? { ...d.wins, [w]: (d.wins[w] ?? 0) + 1 } : d.wins;
  return { ...s, data: { ...d, wins, phase: 'reveal', until: ctx.now + PPT_REVEAL_MS, last: { a: ca, b: cb, w } } };
}
