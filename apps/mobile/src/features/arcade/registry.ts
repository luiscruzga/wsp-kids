/** All Arcade games, in hub order. */
import { def as ahorcado } from './games/ahorcado';
import { def as atrapa } from './games/atrapa';
import { def as bombitas } from './games/bombitas';
import { def as cuatro } from './games/cuatro';
import { def as damas } from './games/damas';
import { def as deslizante } from './games/deslizante';
import { def as empujones } from './games/empujones';
import { def as fusion } from './games/fusion';
import { def as gato } from './games/gato';
import { def as guerra } from './games/guerra';
import { def as gusanito } from './games/gusanito';
import { def as memorice } from './games/memorice';
import { def as monedas } from './games/monedas';
import { def as ocholocos } from './games/ocholocos';
import { def as pelota } from './games/pelota';
import { def as pintapiso } from './games/pintapiso';
import { def as rompebloques } from './games/rompebloques';
import { def as solitario } from './games/solitario';
import { def as sopa } from './games/sopa';
import { def as suma10 } from './games/suma10';
import { def as sudoku } from './games/sudoku';
import { def as timbiriche } from './games/timbiriche';
import { daySeed } from './rng';
import type { Category, GameDef } from './types';

export const GAMES: GameDef[] = [
  // fiesta first: the most fun with friends
  empujones,
  monedas,
  pelota,
  pintapiso,
  // puzzle
  sudoku,
  suma10,
  fusion,
  bombitas,
  deslizante,
  sopa,
  memorice,
  // cartas
  ocholocos,
  solitario,
  guerra,
  // tablero
  gato,
  cuatro,
  timbiriche,
  damas,
  ahorcado,
  // arcade
  gusanito,
  atrapa,
  rompebloques,
];

export const CATEGORIES: { value: Category | 'all'; label: string }[] = [
  { value: 'all', label: 'Todos' },
  { value: 'puzzle', label: '🧩 Puzzle' },
  { value: 'cartas', label: '🃏 Cartas' },
  { value: 'tablero', label: '♟️ Tablero' },
  { value: 'arcade', label: '🕹️ Arcade' },
  { value: 'fiesta', label: '🎉 Fiesta' },
];

export function gameById(id: string | undefined): GameDef | undefined {
  return GAMES.find((g) => g.id === id);
}

export function gameOfTheDay(d = new Date()): GameDef {
  return GAMES[daySeed(d) % GAMES.length];
}
