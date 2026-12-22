/**
 * "Dibuja y adivina" in a call: one kid draws a secret word on their phone, the rest see the drawing
 * appear and type their guess. The first one who writes it right wins the round (+2) and the drawer
 * gets +1. Everyone draws once or twice. Pure reducer: the host checks guesses, so the word never
 * reaches the guessers before the reveal (`viewFor`) and wrong guesses are never shown to anyone.
 *
 * Strokes travel inside the session (finished strokes, a few KB at most); the stroke being drawn is
 * streamed over the live channel by the UI so it looks instant.
 */
import { THEMES } from '@/features/arcade/games/pinta-adivina/logic';
import { palette } from '@/theme/tokens';
import type { GameCtx, GameDef, GameSession } from '../types';
import { addScore, finish, isObserverId, pickFresh, shuffle, sysJoinLeave } from '../util';
import { nextPresent } from './turns';

export const DIBUJO_COLORS = [palette.ink, palette.tangerine, palette.sky, palette.mint, palette.bubblegum, palette.sunshine, palette.grape, palette.danger];
/** Brush widths as a fraction of the canvas side. */
export const DIBUJO_WIDTHS = [0.012, 0.026, 0.05];
/** Points use 2 base64url chars per coordinate (0..4095 on a square canvas). */
export const DIBUJO_SCALE = 4095;
/** Total encoded ink per drawing (keeps every snapshot well under the data channel limit). */
export const MAX_INK = 9000;
const MAX_STROKE = 1600;
export const DRAW_MS = 80_000;
const REVEAL_MS = 4500;
const SKIPS = 2;

export interface DibujoStroke {
  /** Color index (DIBUJO_COLORS). */
  c: number;
  /** Width index (DIBUJO_WIDTHS). */
  w: number;
  /** Encoded points. */
  p: string;
}

export interface DibujoData {
  theme: string;
  order: string[];
  turn: number;
  turnsEach: number;
  drawer: string;
  /** Secret word: '' in the guessers' views while drawing. */
  word: string;
  /** Public hint: one entry per character, `_` for hidden letters. */
  mask: string[];
  hints: number[];
  /** Words already drawn (host only). */
  used: string[];
  phase: 'draw' | 'reveal';
  endsAt: number;
  strokes: DibujoStroke[];
  ink: number;
  skips: number;
  winner: string | null;
  /** Guesses this round per kid (the text itself is never stored). */
  tries: Record<string, number>;
  /** Last time each kid was very close (only their own entry in their view). */
  near: Record<string, number>;
}

export type DibujoOpts = { theme?: string };

// ───────────── encoding ─────────────

const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
const enc2 = (n: number) => {
  const v = Math.max(0, Math.min(DIBUJO_SCALE, Math.round(n)));
  return B64[v >> 6] + B64[v & 63];
};

/** Points in [0,1] → compact string. */
export function encodePoints(points: { x: number; y: number }[]): string {
  let out = '';
  for (const p of points) out += enc2(p.x * DIBUJO_SCALE) + enc2(p.y * DIBUJO_SCALE);
  return out;
}

export function decodePoints(p: string): { x: number; y: number }[] {
  const pts: { x: number; y: number }[] = [];
  const v = (i: number) => (B64.indexOf(p[i]) << 6) | B64.indexOf(p[i + 1]);
  for (let i = 0; i + 3 < p.length; i += 4) pts.push({ x: v(i) / DIBUJO_SCALE, y: v(i + 2) / DIBUJO_SCALE });
  return pts;
}

export const validStroke = (x: unknown): x is DibujoStroke => {
  if (!x || typeof x !== 'object') return false;
  const { c, w, p } = x as Record<string, unknown>;
  return Number.isInteger(c) && (c as number) >= 0 && (c as number) < DIBUJO_COLORS.length && Number.isInteger(w) && (w as number) >= 0 && (w as number) < DIBUJO_WIDTHS.length && typeof p === 'string' && p.length >= 4 && p.length <= MAX_STROKE && p.length % 4 === 0 && /^[A-Za-z0-9_-]+$/.test(p);
};

// ───────────── guesses ─────────────

const ARTICLES = /^(el|la|los|las|un|una|unos|unas)\s+/;

/** Lowercase, no accents, no punctuation, no leading article ("una pizza" → "pizza"). */
export function normalizeGuess(text: string): string {
  return text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9ñ ]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(ARTICLES, '');
}

const singular = (w: string) => (w.length > 4 && w.endsWith('es') ? w.slice(0, -2) : w.length > 3 && w.endsWith('s') ? w.slice(0, -1) : w);

export function isRightGuess(guess: string, word: string): boolean {
  const g = normalizeGuess(guess);
  const w = normalizeGuess(word);
  if (!g || !w) return false;
  return g === w || singular(g) === singular(w) || g.replace(/ /g, '') === w.replace(/ /g, '');
}

/** One letter away (a typo): "¡Casi!". */
export function isNearGuess(guess: string, word: string): boolean {
  const a = normalizeGuess(guess);
  const b = normalizeGuess(word);
  if (b.length < 4 || Math.abs(a.length - b.length) > 1) return false;
  let i = 0;
  let j = 0;
  let edits = 0;
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) {
      i++;
      j++;
      continue;
    }
    if (++edits > 1) return false;
    if (a.length > b.length) i++;
    else if (a.length < b.length) j++;
    else {
      i++;
      j++;
    }
  }
  return edits + (a.length - i) + (b.length - j) <= 1;
}

// ───────────── turns ─────────────

const maskOf = (word: string, hints: number[]) => [...word].map((ch, i) => (ch === ' ' ? ' ' : hints.includes(i) ? ch.toUpperCase() : '_'));

const wordsOf = (theme: string) => (THEMES[theme] ?? THEMES.mezcla).words;

function startTurn(d: DibujoData, turn: number, order: string[], ctx: GameCtx): DibujoData {
  const word = pickFresh(wordsOf(d.theme), d.used, ctx.rand);
  return { ...d, order, turn, drawer: order[turn % order.length], word, mask: maskOf(word, []), hints: [], used: [...d.used, word], phase: 'draw', endsAt: ctx.now + DRAW_MS, strokes: [], ink: 0, skips: 0, winner: null, tries: {}, near: {} };
}

function reveal(s: GameSession<DibujoData>, ctx: GameCtx, winner: string | null): GameSession<DibujoData> {
  const d = s.data;
  return { ...s, data: { ...d, phase: 'reveal', endsAt: ctx.now + REVEAL_MS, winner, mask: [...d.word.toUpperCase()] } };
}

function nextTurn(s: GameSession<DibujoData>, ctx: GameCtx): GameSession<DibujoData> {
  const d = s.data;
  const order = d.order.filter((p) => s.players.includes(p));
  if (order.length < 2) return finish({ ...s, data: { ...d, order } });
  const turn = nextPresent(order, d.turn, ctx.present);
  if (turn >= order.length * d.turnsEach) return finish({ ...s, data: { ...d, order } });
  return { ...s, round: Math.floor(turn / order.length) + 1, data: startTurn(d, turn, order, ctx) };
}

const str = (v: unknown) => (typeof v === 'string' ? v : '');

export const dibujo: GameDef<DibujoData> = {
  id: 'dibujo',
  title: 'Dibuja y adivina',
  emoji: '✏️',
  color: palette.sky,
  minPlayers: 2,
  maxPlayers: 8,
  blurb: 'Uno dibuja la palabra secreta y el resto escribe lo que cree que es. ¡Gana el primero!',
  rules: ['Por turnos, a uno le toca una palabra secreta y la dibuja en su teléfono', 'Los demás ven el dibujo y escriben lo que creen que es', 'El primero que la escribe bien gana 2 puntos y quien dibujó, 1', 'Nada de letras ni números en el dibujo 😉'],
  voiceOk: true,
  stage: true,
  init(players, ctx, opts) {
    const theme = typeof (opts as DibujoOpts | undefined)?.theme === 'string' && THEMES[(opts as DibujoOpts).theme!] ? (opts as DibujoOpts).theme! : 'mezcla';
    const order = shuffle(players, ctx.rand);
    const base: DibujoData = { theme, order, turn: 0, turnsEach: order.length <= 3 ? 2 : 1, drawer: order[0], word: '', mask: [], hints: [], used: [], phase: 'draw', endsAt: 0, strokes: [], ink: 0, skips: 0, winner: null, tries: {}, near: {} };
    return { data: startTurn(base, 0, order, ctx), round: 1 };
  },
  reduce(s, a, ctx) {
    const d = s.data;
    if (a.type === 'sys:join') {
      const j = sysJoinLeave(s, a);
      return j && !d.order.includes(a.from) && !isObserverId(a.from) ? { ...j, data: { ...d, order: [...d.order, a.from] } } : (j ?? s);
    }
    if (a.type === 'sys:left') {
      const j = sysJoinLeave(s, a)!;
      return d.drawer === a.from && d.phase === 'draw' ? reveal(j, ctx, null) : j;
    }
    if (s.over || d.phase !== 'draw' || !s.players.includes(a.from)) return s;

    if (a.from === d.drawer) {
      if (a.type === 'stroke') {
        const st = { c: a.c, w: a.w, p: a.p };
        if (!validStroke(st) || d.ink + st.p.length > MAX_INK) return s;
        return { ...s, data: { ...d, strokes: [...d.strokes, st], ink: d.ink + st.p.length } };
      }
      if (a.type === 'undo' && d.strokes.length) {
        const last = d.strokes[d.strokes.length - 1];
        return { ...s, data: { ...d, strokes: d.strokes.slice(0, -1), ink: d.ink - last.p.length } };
      }
      if (a.type === 'clear' && d.strokes.length) return { ...s, data: { ...d, strokes: [], ink: 0 } };
      if (a.type === 'skip' && d.skips < SKIPS) {
        const word = pickFresh(wordsOf(d.theme), d.used, ctx.rand);
        return { ...s, data: { ...d, word, mask: maskOf(word, []), hints: [], used: [...d.used, word], strokes: [], ink: 0, skips: d.skips + 1, endsAt: ctx.now + DRAW_MS, tries: {}, near: {} } };
      }
      return s;
    }

    if (a.type === 'guess') {
      const text = str(a.text).slice(0, 40);
      if (!text.trim()) return s;
      if (isRightGuess(text, d.word)) {
        const scores = addScore(addScore(s.scores, a.from, 2), d.drawer, 1);
        return reveal({ ...s, scores }, ctx, a.from);
      }
      const tries = { ...d.tries, [a.from]: (d.tries[a.from] ?? 0) + 1 };
      const near = isNearGuess(text, d.word) ? { ...d.near, [a.from]: ctx.now } : d.near;
      return { ...s, data: { ...d, tries, near } };
    }
    return s;
  },
  tick(s, ctx) {
    const d = s.data;
    if (s.over) return s;
    if (d.phase === 'reveal') return ctx.now >= d.endsAt ? nextTurn(s, ctx) : s;
    if (ctx.now >= d.endsAt) return reveal(s, ctx, null);
    // hints: a letter at 50 % and another at 75 % of the time (never more than half the word)
    const elapsed = 1 - (d.endsAt - ctx.now) / DRAW_MS;
    const letters = [...d.word].map((ch, i) => (ch === ' ' ? -1 : i)).filter((i) => i >= 0);
    const want = elapsed >= 0.75 ? 2 : elapsed >= 0.5 ? 1 : 0;
    if (d.hints.length >= want || d.hints.length >= Math.floor(letters.length / 2)) return s;
    const free = letters.filter((i) => !d.hints.includes(i));
    const hints = [...d.hints, free[Math.floor(ctx.rand() * free.length)]];
    return { ...s, data: { ...d, hints, mask: maskOf(d.word, hints) } };
  },
  viewFor(s, viewer) {
    const d = s.data;
    const secret = d.phase === 'draw' && viewer !== d.drawer;
    const near = viewer && d.near[viewer] ? { [viewer]: d.near[viewer] } : {};
    return { ...s, data: { ...d, word: secret ? '' : d.word, used: [], near } };
  },
  restartOpts: (s) => ({ theme: s.data.theme }),
};
