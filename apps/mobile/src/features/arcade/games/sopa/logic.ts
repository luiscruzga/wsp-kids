/** Sopa de letras (word search). Pure logic. */
import type { Difficulty } from '../../types';
import { Rng } from '../../rng';

export const THEMES: Record<string, { label: string; emoji: string; words: string[] }> = {
  animales: { label: 'Animales', emoji: '🐾', words: ['GATO', 'PERRO', 'LEON', 'TIGRE', 'PATO', 'OSO', 'CABRA', 'RANA', 'PUMA', 'BURRO', 'CONEJO', 'ZORRO', 'LORO', 'VACA', 'CEBRA', 'MONO', 'BALLENA', 'PINGUINO', 'CONDOR', 'HUEMUL', 'DELFIN', 'JIRAFA'] },
  comida: { label: 'Comida', emoji: '🍎', words: ['PAN', 'QUESO', 'LECHE', 'ARROZ', 'POROTOS', 'PAPAS', 'MANZANA', 'PERA', 'UVA', 'SOPA', 'TORTA', 'HUEVO', 'PALTA', 'CHOCLO', 'EMPANADA', 'MELON', 'SANDIA', 'TOMATE', 'GALLETA', 'YOGUR'] },
  juegos: { label: 'Juegos', emoji: '🎲', words: ['PELOTA', 'TROMPO', 'VOLANTIN', 'BOLITA', 'CARTAS', 'DADO', 'PUZZLE', 'LUCHE', 'RONDA', 'COLUMPIO', 'TOBOGAN', 'MUÑECA', 'COMETA', 'YOYO', 'TABLERO', 'GLOBO', 'CUERDA', 'PATINES'] },
  colores: { label: 'Colores', emoji: '🎨', words: ['ROJO', 'AZUL', 'VERDE', 'ROSADO', 'NEGRO', 'BLANCO', 'GRIS', 'CAFE', 'MORADO', 'CELESTE', 'NARANJO', 'AMARILLO', 'DORADO', 'LILA', 'TURQUESA', 'PLATEADO'] },
};

export const ALPHABET = 'ABCDEFGHIJLMNOPRSTUVYZÑ';

export interface Placed {
  word: string;
  /** Cell indices from first to last letter. */
  cells: number[];
}

export interface SopaState {
  size: number;
  grid: string[];
  words: Placed[];
  found: boolean[];
  time: number;
  theme: string;
}

const DIRS_ALL: [number, number][] = [
  [1, 0],
  [0, 1],
  [1, 1],
  [1, -1],
  [-1, 0],
  [0, -1],
  [-1, -1],
  [-1, 1],
];

export function config(d: Difficulty) {
  if (d === 'facil') return { size: 8, count: 5, dirs: DIRS_ALL.slice(0, 2) };
  if (d === 'dificil') return { size: 11, count: 9, dirs: DIRS_ALL };
  return { size: 10, count: 7, dirs: DIRS_ALL.slice(0, 4) };
}

export function generate(theme: string, d: Difficulty, seed: number): SopaState {
  const { size, count, dirs } = config(d);
  const rng = new Rng(seed);
  const list = (THEMES[theme] ?? THEMES.animales).words.filter((w) => w.length <= size);
  for (let attempt = 0; attempt < 30; attempt++) {
    const grid: string[] = new Array(size * size).fill('');
    const words: Placed[] = [];
    // longest first fits better
    const pool = rng.shuffle(list).slice(0, count + 4).sort((a, b) => b.length - a.length);
    for (const word of pool) {
      if (words.length >= count) break;
      const placed = tryPlace(grid, size, word, dirs, rng);
      if (placed) words.push(placed);
    }
    if (words.length < count) continue;
    for (let i = 0; i < grid.length; i++) if (!grid[i]) grid[i] = ALPHABET[rng.int(ALPHABET.length)];
    return { size, grid, words, found: words.map(() => false), time: 0, theme };
  }
  throw new Error('sopa: could not generate');
}

function tryPlace(grid: string[], size: number, word: string, dirs: [number, number][], rng: Rng): Placed | null {
  for (let t = 0; t < 120; t++) {
    const [dx, dy] = rng.pick(dirs);
    const x0 = rng.int(size);
    const y0 = rng.int(size);
    const x1 = x0 + dx * (word.length - 1);
    const y1 = y0 + dy * (word.length - 1);
    if (x1 < 0 || y1 < 0 || x1 >= size || y1 >= size) continue;
    const cells: number[] = [];
    let ok = true;
    for (let k = 0; k < word.length; k++) {
      const i = (y0 + dy * k) * size + (x0 + dx * k);
      if (grid[i] && grid[i] !== word[k]) {
        ok = false;
        break;
      }
      cells.push(i);
    }
    if (!ok) continue;
    cells.forEach((i, k) => (grid[i] = word[k]));
    return { word, cells };
  }
  return null;
}

/** Cells from `a` to `b` if they form a straight line (8 directions), else null. */
export function lineCells(size: number, a: number, b: number): number[] | null {
  const ax = a % size;
  const ay = Math.floor(a / size);
  const bx = b % size;
  const by = Math.floor(b / size);
  const dx = bx - ax;
  const dy = by - ay;
  if (dx !== 0 && dy !== 0 && Math.abs(dx) !== Math.abs(dy)) return null;
  const steps = Math.max(Math.abs(dx), Math.abs(dy));
  const sx = Math.sign(dx);
  const sy = Math.sign(dy);
  return Array.from({ length: steps + 1 }, (_, k) => (ay + sy * k) * size + (ax + sx * k));
}

/** Snaps a drag from cell `a` toward point (fx, fy) (in cell units) to the nearest of 8 directions. */
export function snapLine(size: number, a: number, fx: number, fy: number): number[] {
  const ax = a % size;
  const ay = Math.floor(a / size);
  const dx = fx - (ax + 0.5);
  const dy = fy - (ay + 0.5);
  const dist = Math.sqrt(dx * dx + dy * dy);
  if (dist < 0.5) return [a];
  const ang = Math.round(Math.atan2(dy, dx) / (Math.PI / 4));
  const sx = Math.round(Math.cos((ang * Math.PI) / 4));
  const sy = Math.round(Math.sin((ang * Math.PI) / 4));
  const diag = sx !== 0 && sy !== 0;
  let steps = Math.round(diag ? dist / Math.SQRT2 : dist);
  // clamp inside grid
  while (steps > 0) {
    const ex = ax + sx * steps;
    const ey = ay + sy * steps;
    if (ex >= 0 && ey >= 0 && ex < size && ey < size) break;
    steps--;
  }
  return Array.from({ length: steps + 1 }, (_, k) => (ay + sy * k) * size + (ax + sx * k));
}

/** Index of the (not yet found) word matching the selection in either direction, or -1. */
export function matchSelection(st: SopaState, cells: number[]): number {
  if (cells.length < 2) return -1;
  const key = cells.join(',');
  const rev = cells.slice().reverse().join(',');
  const exact = st.words.findIndex((w, i) => !st.found[i] && (w.cells.join(',') === key || w.cells.join(',') === rev));
  if (exact >= 0) return exact;
  // The word may also appear by chance somewhere else: accept it by its letters.
  const text = cells.map((c) => st.grid[c]).join('');
  const back = text.split('').reverse().join('');
  return st.words.findIndex((w, i) => !st.found[i] && (w.word === text || w.word === back));
}

export function starsFor(d: Difficulty, secs: number): number {
  const target = d === 'facil' ? 90 : d === 'dificil' ? 300 : 180;
  return secs <= target ? 3 : secs <= target * 2 ? 2 : 1;
}
