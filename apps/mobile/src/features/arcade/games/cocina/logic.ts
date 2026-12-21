/**
 * "Cocina Loca": pure, seeded cooking-rush logic (no React).
 * Critter customers arrive with an order (a stack of ingredients, bottom → top) and a patience
 * timer. The kid stacks ingredients on the plate and serves; the plate goes to the customer
 * whose order matches (or the most impatient one, which then counts as a mistake).
 */
import { Rng } from '../../rng';
import type { Difficulty } from '../../types';

export const INGREDIENTS = [
  { emoji: '🍞', name: 'Pan' },
  { emoji: '🧀', name: 'Queso' },
  { emoji: '🍅', name: 'Tomate' },
  { emoji: '🥬', name: 'Lechuga' },
  { emoji: '🥚', name: 'Huevo' },
  { emoji: '🥑', name: 'Palta' },
  { emoji: '🍓', name: 'Frutilla' },
  { emoji: '🍌', name: 'Plátano' },
] as const;
export const BREAD = 0;

export const SHIFT_SECONDS = 120;
export const SLOTS = 3;

export interface Customer {
  id: number;
  /** Index into the UI's looks list. */
  look: number;
  slot: number;
  /** Ingredients bottom → top. */
  order: number[];
  patience: number;
  maxPatience: number;
}

export type CocinaEvent = { type: 'arrive' | 'leave'; id: number; slot: number };

export interface CocinaState {
  seed: number;
  difficulty: Difficulty;
  t: number;
  customers: Customer[];
  plate: number[];
  score: number;
  served: number;
  missed: number;
  mistakes: number;
  combo: number;
  bestCombo: number;
  level: number;
  nextId: number;
  spawnIn: number;
  over: boolean;
}

export const DIFF: Record<Difficulty, { patience: number; maxIng: number; maxCustomers: number; spawn: number; pool: number }> = {
  facil: { patience: 45, maxIng: 3, maxCustomers: 2, spawn: 6, pool: 5 },
  normal: { patience: 30, maxIng: 4, maxCustomers: 3, spawn: 4.5, pool: 7 },
  dificil: { patience: 22, maxIng: 5, maxCustomers: 3, spawn: 3.5, pool: 8 },
};

export const LOOK_COUNT = 6;

export function initCocina(seed: number, difficulty: Difficulty): CocinaState {
  return { seed, difficulty, t: 0, customers: [], plate: [], score: 0, served: 0, missed: 0, mistakes: 0, combo: 0, bestCombo: 0, level: 1, nextId: 1, spawnIn: 0.8, over: false };
}

/** Order length grows with the level up to the difficulty cap. */
export function orderLength(s: Pick<CocinaState, 'level' | 'difficulty'>): number {
  return Math.min(DIFF[s.difficulty].maxIng, 1 + Math.ceil(s.level / 2));
}

export function makeOrder(rng: Rng, len: number, pool: number): number[] {
  // Sandwich-ish (bread at the bottom) or a fruit/topping cup; never the same ingredient twice in a row.
  const order: number[] = [];
  const sandwich = len >= 3 && rng.next() < 0.5;
  if (sandwich) order.push(BREAD);
  while (order.length < len) {
    const prev = order[order.length - 1];
    let ing = 1 + rng.int(pool - 1);
    if (ing === prev) ing = 1 + (ing % (pool - 1));
    order.push(ing);
  }
  return order;
}

function freeSlot(s: CocinaState): number {
  for (let i = 0; i < SLOTS; i++) if (!s.customers.some((c) => c.slot === i)) return i;
  return -1;
}

/** Advance time. Returns the new state and arrival/leave events. */
export function stepCocina(s: CocinaState, dt: number): { state: CocinaState; events: CocinaEvent[] } {
  if (s.over) return { state: s, events: [] };
  const d = DIFF[s.difficulty];
  const events: CocinaEvent[] = [];
  const t = s.t + dt;
  let missed = s.missed;
  let combo = s.combo;
  const customers: Customer[] = [];
  for (const c of s.customers) {
    const patience = c.patience - dt;
    if (patience <= 0) {
      missed++;
      combo = 0;
      events.push({ type: 'leave', id: c.id, slot: c.slot });
    } else customers.push({ ...c, patience });
  }
  let next: CocinaState = { ...s, t, customers, missed, combo, spawnIn: s.spawnIn - dt };
  const max = Math.min(d.maxCustomers, next.level >= 3 ? d.maxCustomers : 2);
  if ((next.spawnIn <= 0 || customers.length === 0) && customers.length < max && t < SHIFT_SECONDS - 4) {
    const slot = freeSlot(next);
    if (slot >= 0) {
      const rng = new Rng(next.seed);
      const order = makeOrder(rng, orderLength(next), d.pool);
      const look = rng.int(LOOK_COUNT);
      const maxPatience = Math.max(12, d.patience * (1 - (next.level - 1) * 0.04)) + order.length * 2;
      const c: Customer = { id: next.nextId, look, slot, order, patience: maxPatience, maxPatience };
      next = { ...next, seed: rng.seed, customers: [...next.customers, c], nextId: next.nextId + 1, spawnIn: d.spawn * (0.8 + rng.next() * 0.5) };
      events.push({ type: 'arrive', id: c.id, slot });
    }
  }
  if (t >= SHIFT_SECONDS) next = { ...next, t: SHIFT_SECONDS, over: true };
  return { state: next, events };
}

export function addIngredient(s: CocinaState, ing: number): CocinaState {
  if (s.over || s.plate.length >= 6 || ing < 0 || ing >= DIFF[s.difficulty].pool) return s;
  return { ...s, plate: [...s.plate, ing] };
}

export function undoIngredient(s: CocinaState): CocinaState {
  return s.plate.length ? { ...s, plate: s.plate.slice(0, -1) } : s;
}

export function clearPlate(s: CocinaState): CocinaState {
  return s.plate.length ? { ...s, plate: [] } : s;
}

const same = (a: number[], b: number[]) => a.length === b.length && a.every((v, i) => v === b[i]);

export function pointsFor(c: Customer, combo: number): number {
  const base = 40 + c.order.length * 15;
  const speed = Math.round((c.patience / c.maxPatience) * 30);
  return Math.round((base + speed) * (1 + Math.min(combo, 5) * 0.2));
}

export type ServeResult = { kind: 'ok'; customer: Customer; points: number } | { kind: 'wrong'; customer: Customer } | { kind: 'empty' };

/** Serve the plate. Matches any waiting customer; otherwise it's a mistake for the most impatient one. */
export function serve(s: CocinaState): { state: CocinaState; result: ServeResult } {
  if (s.over || !s.plate.length || !s.customers.length) return { state: s, result: { kind: 'empty' } };
  const match = s.customers.find((c) => same(c.order, s.plate));
  if (match) {
    const combo = s.combo + 1;
    const points = pointsFor(match, s.combo);
    const served = s.served + 1;
    const level = 1 + Math.floor(served / 4);
    return {
      state: { ...s, customers: s.customers.filter((c) => c.id !== match.id), plate: [], score: s.score + points, served, combo, bestCombo: Math.max(s.bestCombo, combo), level, spawnIn: Math.min(s.spawnIn, 1.2) },
      result: { kind: 'ok', customer: match, points },
    };
  }
  const target = s.customers.reduce((a, b) => (b.patience < a.patience ? b : a));
  // a wrong dish costs patience, not the game
  const customers = s.customers.map((c) => (c.id === target.id ? { ...c, patience: Math.max(1, c.patience - 4) } : c));
  return { state: { ...s, customers, plate: [], combo: 0, mistakes: s.mistakes + 1 }, result: { kind: 'wrong', customer: target } };
}

export function cocinaStars(s: Pick<CocinaState, 'score' | 'difficulty'>): number {
  const k = s.difficulty === 'facil' ? 0.6 : s.difficulty === 'dificil' ? 1.4 : 1;
  return s.score >= 1400 * k ? 3 : s.score >= 800 * k ? 2 : s.score >= 250 * k ? 1 : 0;
}
