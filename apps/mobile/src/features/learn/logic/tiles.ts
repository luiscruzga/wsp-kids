/** Letter tiles for "Completa la palabra" and the hangman keyboard. Pure. */
import { Rng } from '../rng';
import { toTiles } from '../text';

export interface Tile {
  id: number;
  ch: string;
}

const LETTERS = 'AEIOUSRNLTCDMPBGVFHJQYZÑ';
const DIGITS = '0123456789';

export function makeTiles(word: string, seed: number, decoys = 3): { answer: string[]; tiles: Tile[] } {
  const rng = new Rng(seed);
  const answer = toTiles(word);
  const numeric = answer.every((c) => /\d/.test(c));
  const source = numeric ? DIGITS : LETTERS;
  const extra: string[] = [];
  for (let i = 0; i < decoys; i++) extra.push(source[rng.int(0, source.length - 1)]!);
  const tiles = rng.shuffle([...answer, ...extra]).map((ch, id) => ({ id, ch }));
  return { answer, tiles };
}

/** Index of the first tile (not used yet) that matches the next missing letter, for hints. */
export function hintTile(answer: string[], placed: (Tile | null)[], tiles: Tile[]): { slot: number; tile: Tile } | null {
  const slot = placed.findIndex((p, i) => !p || p.ch !== answer[i]);
  if (slot < 0) return null;
  const used = new Set(placed.filter(Boolean).map((t) => t!.id));
  const tile = tiles.find((t) => t.ch === answer[slot] && !used.has(t.id)) ?? tiles.find((t) => t.ch === answer[slot]);
  return tile ? { slot, tile } : null;
}

export const HANGMAN_KEYS = 'ABCDEFGHIJKLMNÑOPQRSTUVWXYZ'.split('');
export const HANGMAN_LIVES = 6;

export interface HangmanRound {
  word: string;
  letters: string[];
  guessed: string[];
  wrong: number;
}

export function hangmanInit(word: string): HangmanRound {
  return { word, letters: toTiles(word), guessed: [], wrong: 0 };
}

export function hangmanGuess(r: HangmanRound, ch: string): HangmanRound {
  if (r.guessed.includes(ch)) return r;
  const hit = r.letters.includes(ch);
  return { ...r, guessed: [...r.guessed, ch], wrong: r.wrong + (hit ? 0 : 1) };
}

export const hangmanSolved = (r: HangmanRound) => r.letters.every((c) => r.guessed.includes(c) || /\d/.test(c));
export const hangmanLost = (r: HangmanRound) => r.wrong >= HANGMAN_LIVES;
