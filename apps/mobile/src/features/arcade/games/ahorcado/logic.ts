/**
 * "Adivina la palabra" (hangman, kid-friendly: a flower loses petals instead).
 * Solo: guess a random word. Turnos (2–4): each round one kid picks a secret word (or a
 * random one) and the others guess letter by letter, taking turns. Pure + JSON state.
 */
import type { Outcome, TurnBasedGame } from '../../engine/turn';
import { randInt } from '../../rng';
import type { Difficulty } from '../../types';
import { THEMES, type ThemeId } from './words';

export const ALPHABET = 'ABCDEFGHIJKLMNÑOPQRSTUVWXYZ'.split('');
const ACCENTS: Record<string, string> = { Á: 'A', É: 'E', Í: 'I', Ó: 'O', Ú: 'U', Ü: 'U', À: 'A', È: 'E', Ì: 'I', Ò: 'O', Ù: 'U' };

/** Uppercase, accents removed (Ñ kept), only letters. */
export function normalizeWord(raw: string): string {
  return raw
    .toUpperCase()
    .split('')
    .map((ch) => ACCENTS[ch] ?? ch)
    .filter((ch) => ALPHABET.includes(ch))
    .join('');
}

/** Error message for a secret word, or null when valid. */
export function validateWord(raw: string): string | null {
  const t = raw.trim();
  if (!t) return 'Escribe una palabra';
  if (!/^[A-Za-zÁÉÍÓÚÜÑáéíóúüñ]+$/.test(t)) return 'Solo letras, sin espacios ni números';
  const n = normalizeWord(t).length;
  if (n < 3) return 'Mínimo 3 letras';
  if (n > 14) return 'Máximo 14 letras';
  return null;
}

export interface AhorcadoState {
  seed: number;
  n: number;
  solo: boolean;
  theme: ThemeId;
  phase: 'pick' | 'guess' | 'roundOver' | 'over';
  round: number;
  rounds: number;
  /** Who picked the word (-1 in solo). */
  chooser: number;
  /** Normalized secret word ('?' for letters hidden by viewFor). */
  word: string;
  /** How to show it at the end (with accents). */
  display: string;
  /** Where the word came from ("🐾 Animales" or "Palabra de Sofi"). */
  hint: string;
  guessed: string[];
  wrong: number;
  maxWrong: number;
  turn: number;
  scores: number[];
  hintUsed: boolean;
  /** Round result: who solved it (or -1 when the flower lost all its petals). */
  solvedBy: number | null;
}

export type AhorcadoAction = { t: 'pick'; word: string } | { t: 'random' } | { t: 'guess'; letter: string } | { t: 'hint' } | { t: 'next' };

const MAX_WRONG: Record<Difficulty, number> = { facil: 8, normal: 6, dificil: 5 };

function nextGuesser(s: Pick<AhorcadoState, 'n' | 'chooser' | 'solo'>, from: number): number {
  if (s.solo) return 0;
  let i = from;
  for (let k = 0; k < s.n; k++) {
    i = (i + 1) % s.n;
    if (i !== s.chooser) return i;
  }
  return from;
}

function randomWord(theme: ThemeId, seed: number): [string, number] {
  const list = THEMES[theme].words;
  const [i, s] = randInt(seed, list.length);
  return [list[i], s];
}

export function isSolved(s: AhorcadoState): boolean {
  return s.word.length > 0 && s.word.split('').every((ch) => s.guessed.includes(ch));
}

function initialState(players: { name: string }[], seed: number, opts: { difficulty: Difficulty; variant?: string }): AhorcadoState {
  const n = Math.max(1, Math.min(4, players.length));
  const theme = (opts.variant && opts.variant in THEMES ? opts.variant : 'animales') as ThemeId;
  const solo = n === 1;
  const base: AhorcadoState = {
    seed,
    n,
    solo,
    theme,
    phase: 'pick',
    round: 1,
    rounds: solo ? 1 : n,
    chooser: solo ? -1 : 0,
    word: '',
    display: '',
    hint: THEMES[theme].label,
    guessed: [],
    wrong: 0,
    maxWrong: MAX_WRONG[opts.difficulty] ?? 6,
    turn: solo ? 0 : 1,
    scores: Array.from({ length: n }, () => 0),
    hintUsed: false,
    solvedBy: null,
  };
  if (!solo) return base;
  const [w, sd] = randomWord(theme, seed);
  return { ...base, seed: sd, phase: 'guess', word: normalizeWord(w), display: w };
}

function endRound(s: AhorcadoState, solvedBy: number): AhorcadoState {
  const last = s.round >= s.rounds;
  return { ...s, solvedBy, phase: last ? 'over' : 'roundOver' };
}

function reduce(s: AhorcadoState, a: AhorcadoAction, by: number): AhorcadoState {
  switch (a.t) {
    case 'pick':
    case 'random': {
      if (s.phase !== 'pick' || by !== s.chooser) return s;
      let display: string;
      let seed = s.seed;
      let hint: string;
      if (a.t === 'pick') {
        if (validateWord(a.word)) return s;
        display = a.word.trim().toUpperCase();
        hint = `Palabra secreta`;
      } else {
        [display, seed] = randomWord(s.theme, s.seed);
        hint = THEMES[s.theme].label;
      }
      return { ...s, seed, display, hint, word: normalizeWord(display), phase: 'guess', turn: nextGuesser(s, s.chooser) };
    }
    case 'guess': {
      if (s.phase !== 'guess' || by !== s.turn) return s;
      const letter = a.letter.toUpperCase();
      if (!ALPHABET.includes(letter) || s.guessed.includes(letter)) return s;
      const guessed = [...s.guessed, letter];
      const hits = s.word.split('').filter((ch) => ch === letter).length;
      const scores = s.scores.slice();
      if (hits > 0) {
        if (!s.solo) scores[by] += hits;
        const next: AhorcadoState = { ...s, guessed, scores };
        if (isSolved(next)) {
          scores[by] += s.solo ? (s.maxWrong - s.wrong) * 10 + s.word.length * 5 : 3;
          return endRound({ ...next, scores }, by);
        }
        return next; // correct letter: keep the turn
      }
      const wrong = s.wrong + 1;
      if (wrong >= s.maxWrong) {
        if (!s.solo) scores[s.chooser] += 3;
        return endRound({ ...s, guessed, wrong, scores }, -1);
      }
      return { ...s, guessed, wrong, turn: nextGuesser(s, s.turn) };
    }
    case 'hint': {
      if (s.phase !== 'guess' || by !== s.turn || s.hintUsed) return s;
      const missing = Array.from(new Set(s.word.split('').filter((ch) => !s.guessed.includes(ch))));
      if (missing.length < 2) return s;
      const [i, seed] = randInt(s.seed, missing.length);
      return { ...s, seed, hintUsed: true, guessed: [...s.guessed, missing[i]] };
    }
    case 'next': {
      if (s.phase !== 'roundOver' || by !== -1) return s;
      const round = s.round + 1;
      const chooser = (s.chooser + 1) % s.n;
      return { ...s, round, chooser, phase: 'pick', word: '', display: '', hint: THEMES[s.theme].label, guessed: [], wrong: 0, hintUsed: false, solvedBy: null, turn: nextGuesser({ ...s, chooser }, chooser) };
    }
    default:
      return s;
  }
}

function legalMoves(s: AhorcadoState): AhorcadoAction[] {
  if (s.phase === 'pick') return [{ t: 'random' }];
  if (s.phase !== 'guess') return [];
  const moves: AhorcadoAction[] = ALPHABET.filter((l) => !s.guessed.includes(l)).map((letter) => ({ t: 'guess', letter }));
  if (!s.hintUsed) moves.push({ t: 'hint' });
  return moves;
}

function outcome(s: AhorcadoState): Outcome | null {
  if (s.phase !== 'over') return null;
  if (s.solo) return { winners: s.solvedBy === 0 ? [0] : [], scores: s.scores, summary: `La palabra era ${s.display}` };
  const max = Math.max(...s.scores);
  const winners = s.scores.map((v, i) => (v === max ? i : -1)).filter((i) => i >= 0);
  const ranking = Array.from({ length: s.n }, (_, i) => i).sort((a, b) => s.scores[b] - s.scores[a]);
  return { winners, ranking, draw: winners.length === s.n, scores: s.scores, summary: `La última palabra era ${s.display}` };
}

const FREQ = 'EAOSRNILDUCTMPBGVYQHFZJÑXKW'.split('');

function cpuMove(s: AhorcadoState, difficulty: Difficulty, seed: number): AhorcadoAction | null {
  if (s.phase === 'pick') return { t: 'random' };
  if (s.phase !== 'guess') return null;
  const left = FREQ.filter((l) => !s.guessed.includes(l));
  if (!left.length) return null;
  if (difficulty === 'facil') return { t: 'guess', letter: left[randInt(seed, left.length)[0]] };
  if (difficulty === 'dificil') {
    // Peek at the theme list: guess the most common letter among matching words.
    const pattern = s.word.split('');
    const candidates = THEMES[s.theme].words
      .map(normalizeWord)
      .filter((w) => w.length === pattern.length && w.split('').every((ch, i) => (s.guessed.includes(pattern[i]) ? ch === pattern[i] : !s.guessed.includes(ch))));
    if (candidates.length) {
      const counts = new Map<string, number>();
      for (const w of candidates) for (const ch of new Set(w.split(''))) if (!s.guessed.includes(ch)) counts.set(ch, (counts.get(ch) ?? 0) + 1);
      const best = [...counts.entries()].sort((x, y) => y[1] - x[1])[0];
      if (best) return { t: 'guess', letter: best[0] };
    }
  }
  return { t: 'guess', letter: left[0] };
}

function viewFor(s: AhorcadoState, player: number): AhorcadoState {
  if (player === s.chooser || s.phase === 'over' || s.phase === 'roundOver') return s;
  return { ...s, word: s.word.split('').map((ch) => (s.guessed.includes(ch) ? ch : '?')).join(''), display: '' };
}

export const game: TurnBasedGame<AhorcadoState, AhorcadoAction> = {
  id: 'ahorcado',
  minPlayers: 1,
  maxPlayers: 4,
  initialState,
  reduce,
  currentPlayer: (s) => (s.phase === 'pick' ? s.chooser : s.phase === 'guess' ? s.turn : -1),
  legalMoves,
  outcome,
  cpuMove,
  autoStep: (s) => (s.phase === 'roundOver' ? { action: { t: 'next' }, delayMs: 2800 } : null),
  viewFor,
  cpuDelayMs: 700,
};
