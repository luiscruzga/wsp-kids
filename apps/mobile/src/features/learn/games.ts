/** Catalog of learning games and which ones a pack can feed. */
import type { StudyPack } from '@/lib/api-types';
import { palette } from '@/theme/tokens';
import { flashcardsFor } from './logic/leitner';
import { orderPool, pairPool, quizPool, wordPool } from './logic/pool';

export type GameId = 'trivia' | 'adventure' | 'memory' | 'fill' | 'order' | 'hangman' | 'cards' | 'duel' | 'detective';

export interface GameMeta {
  id: GameId;
  title: string;
  emoji: string;
  color: string;
  blurb: string;
}

export const GAMES: Record<GameId, GameMeta> = {
  trivia: { id: 'trivia', title: 'Trivia relámpago', emoji: '⚡', color: palette.sunshine, blurb: 'Responde rápido y arma combos' },
  adventure: { id: 'adventure', title: 'Aventura', emoji: '🗺️', color: palette.mint, blurb: 'Vence monstruos respondiendo bien' },
  memory: { id: 'memory', title: 'Memorice', emoji: '🃏', color: palette.bubblegum, blurb: 'Une cada palabra con su significado' },
  fill: { id: 'fill', title: 'Completa la palabra', emoji: '🔤', color: palette.sky, blurb: 'Arma la respuesta con letras' },
  order: { id: 'order', title: 'Ordena', emoji: '🔀', color: palette.grape, blurb: 'Pon todo en el orden correcto' },
  hangman: { id: 'hangman', title: 'Salva el globo', emoji: '🎈', color: palette.tangerine, blurb: 'Adivina la palabra antes de que se desinfle' },
  cards: { id: 'cards', title: 'Tarjetas', emoji: '🗂️', color: palette.lime, blurb: 'Repasa con tarjetas que vuelven si fallas' },
  duel: { id: 'duel', title: 'Duelo', emoji: '🤺', color: palette.danger, blurb: '2 jugadores en este dispositivo' },
  detective: { id: 'detective', title: 'Detective del libro', emoji: '🔍', color: palette.sky, blurb: 'Resuelve el caso con pistas del libro' },
};

export const GAME_ORDER: GameId[] = ['detective', 'trivia', 'adventure', 'memory', 'fill', 'order', 'hangman', 'cards', 'duel'];

export function isGameId(x: string): x is GameId {
  return x in GAMES;
}

type PackLike = Pick<StudyPack, 'questions' | 'vocabulary' | 'kind'>;

export function availableGames(pack: PackLike): GameId[] {
  const quiz = quizPool(pack).length;
  const ok: Record<GameId, boolean> = {
    trivia: quiz >= 4,
    adventure: quiz >= 5,
    memory: pairPool(pack).length >= 3,
    fill: wordPool(pack, { numbers: true }).length >= 2,
    order: orderPool(pack).length >= 2,
    hangman: wordPool(pack).length >= 2,
    cards: flashcardsFor(pack).length >= 3,
    duel: quiz >= 5,
    detective: pack.kind === 'book' && quiz + orderPool(pack, false).length >= 4,
  };
  return GAME_ORDER.filter((g) => ok[g]);
}
