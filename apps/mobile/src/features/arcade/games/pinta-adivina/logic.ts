/**
 * "Pinta y Adivina": pure, seeded party logic for 2–4 kids on one device.
 * Each round one kid draws a secret word; whoever guesses first gets a point and so does the
 * drawer. Every kid draws the same number of times.
 */
import { Rng } from '../../rng';
import type { Difficulty } from '../../types';

export const THEMES: Record<string, { label: string; words: string[] }> = {
  animales: { label: '🐾 Animales', words: ['Gato', 'Perro', 'Pez', 'Jirafa', 'Elefante', 'Serpiente', 'Caracol', 'Pájaro', 'Tortuga', 'Araña', 'Conejo', 'Pulpo', 'Ballena', 'Mariposa', 'Pingüino', 'Vaca', 'Cerdo', 'León'] },
  comida: { label: '🍕 Comida', words: ['Pizza', 'Helado', 'Manzana', 'Plátano', 'Torta', 'Sandía', 'Huevo', 'Pan', 'Completo', 'Empanada', 'Uva', 'Zanahoria', 'Queso', 'Galleta', 'Frutilla', 'Choclo'] },
  cosas: { label: '🏠 Cosas', words: ['Casa', 'Sol', 'Luna', 'Árbol', 'Auto', 'Bicicleta', 'Pelota', 'Reloj', 'Paraguas', 'Lápiz', 'Libro', 'Cohete', 'Barco', 'Flor', 'Estrella', 'Nube', 'Silla', 'Guitarra', 'Corona', 'Llave'] },
  mezcla: { label: '🎲 De todo', words: [] },
};
THEMES.mezcla.words = [...THEMES.animales.words, ...THEMES.comida.words, ...THEMES.cosas.words];

export const DRAW_SECONDS: Record<Difficulty, number> = { facil: 90, normal: 60, dificil: 45 };

export interface PintaState {
  players: number;
  /** Times each kid draws. */
  turnsEach: number;
  round: number;
  words: string[];
  scores: number[];
  /** Who guessed each finished round (-1 nobody). */
  history: number[];
}

export function initPinta(players: number, seed: number, theme = 'mezcla', turnsEach = 2): PintaState {
  const list = (THEMES[theme] ?? THEMES.mezcla).words;
  const rounds = players * turnsEach;
  const rng = new Rng(seed);
  const shuffled = rng.shuffle(list);
  const words = Array.from({ length: rounds }, (_, i) => shuffled[i % shuffled.length]);
  return { players, turnsEach, round: 0, words, scores: Array.from({ length: players }, () => 0), history: [] };
}

export const totalRounds = (s: PintaState) => s.players * s.turnsEach;
export const drawerOf = (s: PintaState, round = s.round) => round % s.players;
export const currentWord = (s: PintaState) => s.words[s.round] ?? '';
export const isOver = (s: PintaState) => s.round >= totalRounds(s);

/** Close the round: `guesser` = player index who guessed first, or -1 for nobody. */
export function resolveRound(s: PintaState, guesser: number): PintaState {
  if (isOver(s)) return s;
  const drawer = drawerOf(s);
  if (guesser === drawer || guesser < -1 || guesser >= s.players) return s;
  const scores = s.scores.slice();
  if (guesser >= 0) {
    scores[guesser] += 1;
    scores[drawer] += 1;
  }
  return { ...s, scores, round: s.round + 1, history: [...s.history, guesser] };
}

export function ranking(s: PintaState): number[] {
  return s.scores.map((_, i) => i).sort((a, b) => s.scores[b] - s.scores[a] || a - b);
}

/** Drop points that are too close to the previous one (keeps SVG paths light). */
export function shouldAddPoint(prev: { x: number; y: number } | undefined, x: number, y: number, minDist = 3): boolean {
  if (!prev) return true;
  const dx = x - prev.x;
  const dy = y - prev.y;
  return dx * dx + dy * dy >= minDist * minDist;
}

/** Smooth-ish SVG path through points (quadratic midpoints). */
export function pathFrom(points: { x: number; y: number }[]): string {
  if (!points.length) return '';
  const r = (n: number) => Math.round(n * 10) / 10;
  if (points.length === 1) return `M${r(points[0].x)} ${r(points[0].y)} l0.1 0.1`;
  let d = `M${r(points[0].x)} ${r(points[0].y)}`;
  for (let i = 1; i < points.length - 1; i++) {
    const mx = (points[i].x + points[i + 1].x) / 2;
    const my = (points[i].y + points[i + 1].y) / 2;
    d += ` Q${r(points[i].x)} ${r(points[i].y)} ${r(mx)} ${r(my)}`;
  }
  const last = points[points.length - 1];
  return `${d} L${r(last.x)} ${r(last.y)}`;
}
