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
}

export type MemoAction = { type: 'flip'; i: number } | { type: 'hide' };

export function columnsFor(count: number): number {
  return count <= 12 ? 4 : count <= 16 ? 4 : count <= 20 ? 5 : 6;
}

function initialState(players: { length: number }, seed: number, opts: { variant?: string }): MemoState {
  const count = Math.max(8, Math.min(24, Number(opts.variant) || 16));
  const pairs = count / 2;
  const rng = new Rng(seed);
  const set = rng.int(EMOJI_SETS.length);
  const symbols = rng.shuffle(Array.from({ length: 12 }, (_, i) => i)).slice(0, pairs);
  const cards = rng.shuffle([...symbols, ...symbols]);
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
  };
}

const pendingMismatch = (s: MemoState) => s.flipped.length === 2;
const isOver = (s: MemoState) => s.owner.every((o) => o >= 0);

function reduce(s: MemoState, a: MemoAction, by: number): MemoState {
  if (a.type === 'hide') {
    if (by !== -1 || !pendingMismatch(s)) return s;
    return { ...s, flipped: [], current: (s.current + 1) % s.players };
  }
  if (by !== s.current || isOver(s) || pendingMismatch(s)) return s;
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
  if (isOver(s) || pendingMismatch(s)) return [];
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
  currentPlayer: (s) => (isOver(s) || pendingMismatch(s) ? -1 : s.current),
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
  autoStep: (s) => (pendingMismatch(s) && !isOver(s) ? { action: { type: 'hide' }, delayMs: 950 } : null),
  cpuDelayMs: 700,
};
