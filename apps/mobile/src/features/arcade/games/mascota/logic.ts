/**
 * "Mi Mascota Mochi": pure, seeded pet-care logic. Four needs (0–100) decay over a 3-minute
 * "day"; care actions refill them. Every second the current happiness (average of needs) is
 * added to the score, plus bonuses for granting Mochi's wishes in time.
 */
import { Rng } from '../../rng';
import type { Difficulty } from '../../types';

export const NEEDS = [
  { key: 'hambre', label: 'Comida', emoji: '🍎' },
  { key: 'diversion', label: 'Juego', emoji: '⚽' },
  { key: 'limpieza', label: 'Baño', emoji: '🛁' },
  { key: 'sueno', label: 'Sueño', emoji: '💤' },
] as const;
export type NeedIndex = 0 | 1 | 2 | 3;
export const FOOD = 0;
export const PLAY = 1;
export const CLEAN = 2;
export const SLEEP = 3;

export const DAY_SECONDS = 180;
const WISH_SECONDS = 12;

/** Points lost per second, per need. */
export const DECAY: Record<Difficulty, number[]> = {
  facil: [1.0, 1.1, 0.8, 0.7],
  normal: [1.5, 1.7, 1.2, 1.0],
  dificil: [2.2, 2.4, 1.8, 1.5],
};

export interface PetState {
  seed: number;
  difficulty: Difficulty;
  t: number;
  needs: number[];
  sleeping: boolean;
  /** Need Mochi wishes for (-1 none) and seconds left. */
  wish: number;
  wishLeft: number;
  wishIn: number;
  wishesDone: number;
  /** Accumulated happiness (sum of per-second averages). */
  happySum: number;
  happyTicks: number;
  bonus: number;
  over: boolean;
}

export type PetEvent = { type: 'wish'; need: number } | { type: 'wishMissed' } | { type: 'wishDone'; need: number } | { type: 'low'; need: number };

const clamp = (v: number) => (v < 0 ? 0 : v > 100 ? 100 : v);

export function initPet(seed: number, difficulty: Difficulty): PetState {
  return { seed, difficulty, t: 0, needs: [80, 80, 80, 80], sleeping: false, wish: -1, wishLeft: 0, wishIn: 8, wishesDone: 0, happySum: 0, happyTicks: 0, bonus: 0, over: false };
}

export const happiness = (s: Pick<PetState, 'needs'>) => s.needs.reduce((a, b) => a + b, 0) / s.needs.length;

export function stepPet(s: PetState, dt: number): { state: PetState; events: PetEvent[] } {
  if (s.over) return { state: s, events: [] };
  const events: PetEvent[] = [];
  const rates = DECAY[s.difficulty];
  const needs = s.needs.map((v, i) => {
    if (s.sleeping) return i === SLEEP ? clamp(v + 9 * dt) : clamp(v - rates[i] * 0.4 * dt);
    return clamp(v - rates[i] * dt);
  });
  needs.forEach((v, i) => {
    if (v < 25 && s.needs[i] >= 25) events.push({ type: 'low', need: i });
  });
  const t = s.t + dt;
  let { happySum, happyTicks, wish, wishLeft, wishIn, seed } = s;
  // integrate happiness once per whole second
  if (Math.floor(t) > Math.floor(s.t)) {
    happySum += happiness({ needs });
    happyTicks += 1;
  }
  if (wish >= 0) {
    wishLeft -= dt;
    if (wishLeft <= 0) {
      wish = -1;
      wishIn = 10;
      events.push({ type: 'wishMissed' });
    }
  } else if (!s.sleeping) {
    wishIn -= dt;
    if (wishIn <= 0 && t < DAY_SECONDS - WISH_SECONDS) {
      const rng = new Rng(seed);
      // wish for one of the two lowest needs
      const order = [0, 1, 2, 3].sort((a, b) => needs[a] - needs[b]);
      wish = order[rng.int(2)];
      seed = rng.seed;
      wishLeft = WISH_SECONDS;
      events.push({ type: 'wish', need: wish });
    }
  }
  const over = t >= DAY_SECONDS;
  return { state: { ...s, t: over ? DAY_SECONDS : t, needs, happySum, happyTicks, wish, wishLeft, wishIn, seed, over }, events };
}

function grantWish(s: PetState, need: number, events: PetEvent[]): PetState {
  if (s.wish !== need) return s;
  events.push({ type: 'wishDone', need });
  return { ...s, wish: -1, wishIn: 9, wishesDone: s.wishesDone + 1, bonus: s.bonus + 60 };
}

/** Care action: `amount` points for a need. Blocked while sleeping (except waking up). */
export function care(s: PetState, need: number, amount: number): { state: PetState; events: PetEvent[] } {
  const events: PetEvent[] = [];
  if (s.over || s.sleeping || need < 0 || need > 3) return { state: s, events };
  const needs = s.needs.slice();
  needs[need] = clamp(needs[need] + amount);
  let next: PetState = { ...s, needs };
  // a big enough care counts for the wish
  if (needs[need] >= 70 || amount >= 20) next = grantWish(next, need, events);
  return { state: next, events };
}

export function toggleSleep(s: PetState): { state: PetState; events: PetEvent[] } {
  const events: PetEvent[] = [];
  if (s.over) return { state: s, events };
  let next: PetState = { ...s, sleeping: !s.sleeping };
  // waking up rested grants a sleep wish
  if (s.sleeping && s.needs[SLEEP] >= 70) next = grantWish(next, SLEEP, events);
  return { state: next, events };
}

export function petScore(s: Pick<PetState, 'happySum' | 'bonus'>): number {
  return Math.round(s.happySum + s.bonus);
}

export function avgHappiness(s: Pick<PetState, 'happySum' | 'happyTicks' | 'needs'>): number {
  return s.happyTicks ? s.happySum / s.happyTicks : happiness(s);
}

export function petStars(s: Pick<PetState, 'happySum' | 'happyTicks' | 'needs'>): number {
  const a = avgHappiness(s);
  return a >= 75 ? 3 : a >= 55 ? 2 : a >= 30 ? 1 : 0;
}
