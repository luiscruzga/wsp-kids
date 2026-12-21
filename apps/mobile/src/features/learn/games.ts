/** Catalog of learning games and which ones a pack can feed. */
import type { StudyPack } from '@/lib/api-types';
import { palette } from '@/theme/tokens';
import { flashcardsFor } from './logic/leitner';
import { orderPool, pairPool, quizPool, wordPool } from './logic/pool';
import { quizPoolPlus } from './logic/run';
import type { CastId } from './ui/Critters';

export type GameId =
  | 'trivia'
  | 'adventure'
  | 'memory'
  | 'fill'
  | 'order'
  | 'hangman'
  | 'cards'
  | 'duel'
  | 'detective'
  | 'runner'
  | 'fishing'
  | 'space'
  | 'pet'
  | 'towers'
  | 'cooking'
  | 'snails'
  | 'escape'
  | 'board'
  | 'shop'
  | 'picture';

/** Question types a game can use. `vocab` = the pack's word list. */
export type QType = 'mc' | 'tf' | 'fill' | 'order' | 'match' | 'vocab';

export interface GameMeta {
  id: GameId;
  title: string;
  emoji: string;
  color: string;
  blurb: string;
  /** what the game is made of (shown on the pack page; drives availability) */
  supports: QType[];
  /** original character drawn in the card */
  character?: CastId;
  isNew?: boolean;
  /** "2 a 4 jugadores", "1 o 2 jugadores" */
  players?: string;
  /** only for packs of this subject */
  subject?: StudyPack['subject'];
}

const QUIZ_PLUS: QType[] = ['mc', 'tf', 'fill', 'match', 'vocab'];

export const GAMES: Record<GameId, GameMeta> = {
  trivia: { id: 'trivia', title: 'Trivia relámpago', emoji: '⚡', color: palette.sunshine, blurb: 'Responde y arma combos', supports: ['mc', 'tf', 'vocab'] },
  adventure: { id: 'adventure', title: 'Aventura', emoji: '🗺️', color: palette.mint, blurb: 'Vence monstruos respondiendo bien', supports: ['mc', 'tf', 'vocab'] },
  memory: { id: 'memory', title: 'Memorice', emoji: '🃏', color: palette.bubblegum, blurb: 'Une cada palabra con su significado', supports: ['vocab', 'match'] },
  fill: { id: 'fill', title: 'Completa la palabra', emoji: '🔤', color: palette.sky, blurb: 'Arma la respuesta con letras', supports: ['fill', 'vocab'] },
  order: { id: 'order', title: 'Ordena', emoji: '🔀', color: palette.grape, blurb: 'Pon todo en el orden correcto', supports: ['order', 'fill', 'vocab'] },
  hangman: { id: 'hangman', title: 'Salva el globo', emoji: '🎈', color: palette.tangerine, blurb: 'Adivina la palabra antes de que se desinfle', supports: ['fill', 'vocab'] },
  cards: { id: 'cards', title: 'Tarjetas', emoji: '🗂️', color: palette.lime, blurb: 'Repasa con tarjetas que vuelven si fallas', supports: ['mc', 'tf', 'fill', 'vocab'] },
  duel: { id: 'duel', title: 'Duelo', emoji: '🤺', color: palette.danger, blurb: '2 jugadores en este dispositivo', supports: ['mc', 'tf', 'vocab'], players: '2 jugadores' },
  detective: { id: 'detective', title: 'Detective del libro', emoji: '🔍', color: palette.sky, blurb: 'Resuelve el caso con pistas del libro', supports: ['mc', 'tf', 'order'] },
  runner: { id: 'runner', title: 'Salta la puerta', emoji: '🐰', color: palette.mint, blurb: 'Saltarín salta por la puerta correcta', supports: QUIZ_PLUS, character: 'saltarin', isNew: true },
  fishing: { id: 'fishing', title: 'Pesca de palabras', emoji: '🎣', color: palette.sky, blurb: 'Pesca el pez con la respuesta', supports: QUIZ_PLUS, character: 'michi', isNew: true },
  space: { id: 'space', title: 'Patrulla espacial', emoji: '🚀', color: palette.grape, blurb: 'Dispara al asteroide correcto', supports: QUIZ_PLUS, character: 'chispa', isNew: true },
  pet: { id: 'pet', title: 'Mi mascota sabia', emoji: '🥚', color: palette.bubblegum, blurb: 'Tu mascota crece con cada acierto', supports: QUIZ_PLUS, character: 'bolita', isNew: true },
  towers: { id: 'towers', title: 'Torres guardianas', emoji: '🏰', color: palette.tangerine, blurb: 'Construye torres y haz amigos slimes', supports: QUIZ_PLUS, character: 'tomi', isNew: true },
  escape: { id: 'escape', title: 'Escape room', emoji: '🗝️', color: palette.grape, blurb: 'Abre 5 candados y libera a Lupa', supports: [...QUIZ_PLUS, 'order'], character: 'lupa', isNew: true },
  cooking: { id: 'cooking', title: 'Cocina de Pompón', emoji: '🍲', color: palette.bubblegum, blurb: 'Cocina siguiendo los pasos en orden', supports: ['order', 'fill', 'vocab'], character: 'pompon', isNew: true },
  shop: { id: 'shop', title: 'La tiendita', emoji: '🏪', color: palette.lime, blurb: 'Suma, paga y da el vuelto en pesos', supports: [], character: 'queque', isNew: true, subject: 'matematicas' },
  picture: { id: 'picture', title: 'Mira y escucha', emoji: '👀', color: palette.mint, blurb: 'Elige la palabra en inglés', supports: ['vocab'], character: 'teacher', isNew: true, subject: 'ingles' },
  snails: { id: 'snails', title: 'Carrera de caracoles', emoji: '🐌', color: palette.lime, blurb: 'Contra Caracolín o con un amigo', supports: QUIZ_PLUS, character: 'dado', isNew: true, players: '1 o 2 jugadores' },
  board: { id: 'board', title: 'Tablero de dados', emoji: '🎲', color: palette.sunshine, blurb: 'Tira el dado y responde', supports: QUIZ_PLUS, character: 'dado', isNew: true, players: '2 a 4 jugadores' },
};

export const GAME_ORDER: GameId[] = ['detective', 'trivia', 'runner', 'fishing', 'space', 'pet', 'shop', 'picture', 'adventure', 'towers', 'escape', 'cooking', 'snails', 'board', 'memory', 'fill', 'order', 'hangman', 'cards', 'duel'];

export const NEW_GAMES: GameId[] = GAME_ORDER.filter((g) => GAMES[g].isNew);

export const QTYPE_LABEL: Record<QType, string> = { mc: 'Alternativas', tf: 'V o F', fill: 'Completar', order: 'Ordenar', match: 'Unir', vocab: 'Palabras' };

export function isGameId(x: string): x is GameId {
  return x in GAMES;
}

type PackLike = Pick<StudyPack, 'questions' | 'vocabulary' | 'kind'> & { subject?: StudyPack['subject'] };

export function availableGames(pack: PackLike): GameId[] {
  const quiz = quizPool(pack).length;
  const plus = quizPoolPlus(pack).length;
  const orders = orderPool(pack).length;
  const ok: Record<GameId, boolean> = {
    trivia: quiz >= 4,
    adventure: quiz >= 5,
    memory: pairPool(pack).length >= 3,
    fill: wordPool(pack, { numbers: true }).length >= 2,
    order: orders >= 2,
    hangman: wordPool(pack).length >= 2,
    cards: flashcardsFor(pack).length >= 3,
    duel: quiz >= 5,
    detective: pack.kind === 'book' && quiz + orderPool(pack, false).length >= 4,
    runner: plus >= 5,
    fishing: plus >= 5,
    space: plus >= 5,
    pet: plus >= 5,
    towers: plus >= 6,
    escape: plus >= 4 && plus + orders >= 5,
    cooking: orders >= 2,
    shop: pack.subject === 'matematicas',
    picture: pack.subject === 'ingles' && pack.vocabulary.length >= 4,
    snails: plus >= 6,
    board: plus >= 6,
  };
  return GAME_ORDER.filter((g) => ok[g]);
}
