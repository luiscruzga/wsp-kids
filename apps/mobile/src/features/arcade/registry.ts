/** All Arcade games, in hub order. */
import { def as ahorcado } from './games/ahorcado';
import { def as atrapa } from './games/atrapa';
import { def as batalla } from './games/batalla';
import { def as bombitas } from './games/bombitas';
import { def as cuatro } from './games/cuatro';
import { def as damas } from './games/damas';
import { def as deslizante } from './games/deslizante';
import { def as empujones } from './games/empujones';
import { def as equipos } from './games/equipos';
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
import { def as burbujas } from './games/burbujas';
import { def as carrera } from './games/carrera';
import { def as cocina } from './games/cocina';
import { def as laberinto } from './games/laberinto';
import { def as pandiSalta } from './games/pandi-salta';
import { def as pesca } from './games/pesca';
import { def as ritmo } from './games/ritmo';
import { def as topos } from './games/topos';
import { def as torre } from './games/torre';
import { def as creaBicho } from './games/crea-bicho';
import { def as mascota } from './games/mascota';
import { def as pintaAdivina } from './games/pinta-adivina';
import { def as torreRebote } from './games/torre-rebote';
import { def as trineo } from './games/trineo';
import { def as cortaFrutas } from './games/corta-frutas';
import { def as minigolf } from './games/minigolf';
import { def as rompehielos } from './games/rompehielos';
import { def as laultima } from './games/laultima';
import { def as tuercas } from './games/tuercas';
import { def as spider } from './games/spider';
import { def as bloques } from './games/bloques';
import { def as naval } from './games/naval';
import { daySeed } from './rng';
import type { Category, GameDef } from './types';

export const GAMES: GameDef[] = [
  // newest: alone, against bots or online in a call
  rompehielos,
  laultima,
  tuercas,
  bloques,
  spider,
  naval,
  // newest action games
  torreRebote,
  trineo,
  cortaFrutas,
  minigolf,
  // new games with characters
  pandiSalta,
  topos,
  ritmo,
  carrera,
  pesca,
  burbujas,
  laberinto,
  torre,
  cocina,
  mascota,
  pintaAdivina,
  creaBicho,
  // fiesta first: the most fun with friends
  batalla,
  equipos,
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
