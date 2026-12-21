/** Memorice (memory pairs). Pure, serializable, turn-based (solo / turnos / vs CPU). */
import type { TurnBasedGame } from '../../engine/turn';
import type { Difficulty } from '../../types';
import { Rng } from '../../rng';

export const EMOJI_SETS: { name: string; emojis: string[] }[] = [
  { name: 'Bichitos', emojis: ['🐞', '🦋', '🐝', '🐛', '🐌', '🦗', '🐜', '🕷️', '🪲', '🦂', '🪳', '🐢'] },
  { name: 'Frutas', emojis: ['🍎', '🍌', '🍇', '🍓', '🍉', '🍍', '🥝', '🍒', '🍑', '🍋', '🥥', '🫐'] },
  { name: 'Espacio', emojis: ['🚀', '🪐', '🌙', '⭐', '☄️', '🛸', '👽', '🌍', '🔭', '🛰️', '🌞', '🌌'] },
  { name: 'Mar', emojis: ['🐙', '🦀', '🐠', '🐳', '🦈', '🐡', '🦑', '🐚', '🦭', '🐬', '🪼', '🦞'] },
];

export interface MemoState {
  /** Symbol id per card (pairs). */
  cards: number[];
  /** Player index who matched the card, -1 if still hidden. */
  owner: number[];
  /** Face-up cards of the current attempt (0, 1 or 2). */
  flipped: number[];
  /** Flip counter when each card was last seen face-up (-1 never), used by the CPU memory. */
  seenAt: number[];
  flips: number;
  current: number;
  players: number;
  scores: number[];
  /** Pair attempts by everyone. */
  moves: number;
  set: number;
  seed: number;
  /** All cards are shown face up at the start for `previewMs` (look-and-remember time). */
  peek?: boolean;
  /** Timings chosen by difficulty (kids 6–9 need time to look). */
  previewMs?: number;
  mismatchMs?: number;
  /** "Pista": a pair shown for a moment. */
  hint?: number[];
  hintsLeft?: number;
}

export type MemoAction = { type: 'flip'; i: number } | { type: 'hide' } | { type: 'endPeek' } | { type: 'hint' } | { type: 'endHint' };

/** Look time by difficulty: preview of all cards (ms), how long a wrong pair stays visible (ms) and hints. */
export const MEMO_TIMING: Record<Difficulty, { previewMs: number; mismatchMs: number; hints: number }> = {
  facil: { previewMs: 5000, mismatchMs: 2000, hints: 3 },
  normal: { previewMs: 4000, mismatchMs: 1600, hints: 2 },
  dificil: { previewMs: 3000, mismatchMs: 1200, hints: 1 },
};
/** Extra preview time per card beyond 12 (bigger boards need more looking). */
const PREVIEW_PER_EXTRA_CARD = 120;

export function columnsFor(count: number): number {
  return count <= 12 ? 4 : count <= 16 ? 4 : count <= 20 ? 5 : 6;
}

function initialState(players: { length: number }, seed: number, opts: { variant?: string; difficulty?: Difficulty }): MemoState {
  const count = Math.max(8, Math.min(24, Number(opts.variant) || 16));
  const pairs = count / 2;
  const rng = new Rng(seed);
  const set = rng.int(EMOJI_SETS.length);
  const symbols = rng.shuffle(Array.from({ length: 12 }, (_, i) => i)).slice(0, pairs);
  const cards = rng.shuffle([...symbols, ...symbols]);
  const timing = MEMO_TIMING[opts.difficulty ?? 'normal'];
  return {
    cards,
    owner: cards.map(() => -1),
    flipped: [],
    seenAt: cards.map(() => -1),
    flips: 0,
    current: 0,
    players: players.length,
    scores: Array.from({ length: players.length }, () => 0),
    moves: 0,
    set,
    seed: rng.seed,
    peek: true,
    previewMs: timing.previewMs + Math.max(0, count - 12) * PREVIEW_PER_EXTRA_CARD,
    mismatchMs: timing.mismatchMs,
    hint: [],
    hintsLeft: timing.hints,
  };
}

const pendingMismatch = (s: MemoState) => s.flipped.length === 2;
const isOver = (s: MemoState) => s.owner.every((o) => o >= 0);

const hinting = (s: MemoState) => (s.hint?.length ?? 0) > 0;
/** Cards shown face up right now (matched, flipped, preview or hint). */
export function isFaceUp(s: MemoState, i: number): boolean {
  return !!s.peek || s.owner[i] >= 0 || s.flipped.includes(i) || !!s.hint?.includes(i);
}

function reduce(s: MemoState, a: MemoAction, by: number): MemoState {
  if (a.type === 'hide') {
    if (by !== -1 || !pendingMismatch(s)) return s;
    return { ...s, flipped: [], current: (s.current + 1) % s.players };
  }
  if (a.type === 'endPeek') {
    if (by !== -1 || !s.peek) return s;
    return { ...s, peek: false };
  }
  if (a.type === 'endHint') {
    if (by !== -1 || !hinting(s)) return s;
    return { ...s, hint: [] };
  }
  if (a.type === 'hint') {
    if (by !== s.current || s.peek || hinting(s) || isOver(s) || pendingMismatch(s) || s.flipped.length || (s.hintsLeft ?? 0) <= 0) return s;
    const open = s.cards.map((_, i) => i).filter((i) => s.owner[i] < 0);
    if (!open.length) return s;
    const rng = new Rng(s.seed);
    const first = rng.pick(open);
    const mate = open.find((i) => i !== first && s.cards[i] === s.cards[first])!;
    return { ...s, hint: [first, mate], hintsLeft: (s.hintsLeft ?? 0) - 1, seed: rng.seed };
  }
  if (by !== s.current || isOver(s) || pendingMismatch(s) || s.peek || hinting(s)) return s;
  const i = a.i;
  if (i < 0 || i >= s.cards.length || s.owner[i] >= 0 || s.flipped.includes(i)) return s;
  const flips = s.flips + 1;
  const seenAt = s.seenAt.slice();
  seenAt[i] = flips;
  const flipped = [...s.flipped, i];
  if (flipped.length < 2) return { ...s, flipped, seenAt, flips };
  const [x, y] = flipped;
  const moves = s.moves + 1;
  if (s.cards[x] === s.cards[y]) {
    const owner = s.owner.slice();
    owner[x] = owner[y] = s.current;
    const scores = s.scores.slice();
    scores[s.current] += 1;
    return { ...s, owner, scores, flipped: [], seenAt, flips, moves };
  }
  return { ...s, flipped, seenAt, flips, moves };
}

function legalMoves(s: MemoState): MemoAction[] {
  if (isOver(s) || pendingMismatch(s) || s.peek || hinting(s)) return [];
  return s.cards.map((_, i) => i).filter((i) => s.owner[i] < 0 && !s.flipped.includes(i)).map((i) => ({ type: 'flip' as const, i }));
}

/** How many recent flips the CPU remembers. */
const MEMORY: Record<Difficulty, number> = { facil: 3, normal: 8, dificil: 1000 };

function cpuMove(s: MemoState, d: Difficulty, seed: number): MemoAction | null {
  const legal = legalMoves(s);
  if (!legal.length) return null;
  const rng = new Rng(seed);
  const remember = (i: number) => s.seenAt[i] >= 0 && s.flips - s.seenAt[i] < MEMORY[d] && !(d === 'facil' && rng.next() < 0.3);
  const open = legal.map((m) => (m as { i: number }).i);
  const known = open.filter(remember);
  const unseen = open.filter((i) => s.seenAt[i] < 0);
  const randomPick = () => ({ type: 'flip' as const, i: unseen.length ? rng.pick(unseen) : rng.pick(open) });
  if (s.flipped.length === 1) {
    const sym = s.cards[s.flipped[0]];
    const mate = known.find((i) => s.cards[i] === sym);
    return mate !== undefined ? { type: 'flip', i: mate } : randomPick();
  }
  for (const i of known) {
    const j = known.find((k) => k !== i && s.cards[k] === s.cards[i]);
    if (j !== undefined) return { type: 'flip', i };
  }
  return randomPick();
}

export function soloScore(s: MemoState): number {
  const pairs = s.cards.length / 2;
  return Math.max(0, pairs * 100 - Math.max(0, s.moves - pairs) * 10);
}

export function soloStars(s: MemoState): number {
  const pairs = s.cards.length / 2;
  const extra = s.moves - pairs;
  return extra <= pairs * 0.6 ? 3 : extra <= pairs * 1.4 ? 2 : 1;
}

export const game: TurnBasedGame<MemoState, MemoAction> = {
  id: 'memorice',
  minPlayers: 1,
  maxPlayers: 4,
  initialState,
  reduce,
  currentPlayer: (s) => (isOver(s) || pendingMismatch(s) || s.peek || hinting(s) ? -1 : s.current),
  legalMoves,
  outcome(s) {
    if (!isOver(s)) return null;
    if (s.players === 1) {
      const stars = soloStars(s);
      return { winners: [0], scores: [soloScore(s)], stars, summary: `¡Encontraste todos los pares en ${s.moves} intentos!` };
    }
    const best = Math.max(...s.scores);
    const winners = s.scores.map((v, i) => (v === best ? i : -1)).filter((i) => i >= 0);
    const ranking = s.scores.map((_, i) => i).sort((a, b) => s.scores[b] - s.scores[a]);
    return { winners, ranking, scores: s.scores, draw: winners.length === s.players, summary: winners.length > 1 ? `¡Empate con ${best} pares!` : `¡${best} pares encontrados!` };
  },
  cpuMove,
  autoStep: (s) => {
    if (s.peek) return { action: { type: 'endPeek' }, delayMs: s.previewMs ?? 4000 };
    if (hinting(s)) return { action: { type: 'endHint' }, delayMs: 1500 };
    return pendingMismatch(s) && !isOver(s) ? { action: { type: 'hide' }, delayMs: s.mismatchMs ?? 1600 } : null;
  },
  cpuDelayMs: 700,
};
