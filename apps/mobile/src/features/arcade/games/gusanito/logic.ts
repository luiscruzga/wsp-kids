/**
 * "Gusanito glotón": deterministic grid snake (pure TS, no React).
 * Functions return new state objects (the tick rate is low, copies are cheap).
 */
import { Rng } from '../../rng';
import type { Difficulty } from '../../types';

export type Dir = 'up' | 'down' | 'left' | 'right';
export interface Cell {
  x: number;
  y: number;
}
export type SnakeEvent = 'eat' | 'die' | 'full';

export const FOOD_EMOJI = ['🍎', '🍓', '🍇', '🍌', '🍒', '🥝'] as const;
export const DELTA: Record<Dir, [number, number]> = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] };
export const OPPOSITE: Record<Dir, Dir> = { up: 'down', down: 'up', left: 'right', right: 'left' };

const SPEED = { facil: { interval: 0.22, min: 0.13, points: 10 }, normal: { interval: 0.13, min: 0.07, points: 15 }, dificil: { interval: 0.095, min: 0.055, points: 20 } } as const;

export interface SnakeState {
  n: number;
  /** Head first. */
  body: Cell[];
  dir: Dir;
  /** Up to 2 buffered turns. */
  queue: Dir[];
  food: Cell & { kind: number };
  wrap: boolean;
  alive: boolean;
  score: number;
  eaten: number;
  seed: number;
  acc: number;
  interval: number;
  minInterval: number;
  points: number;
  events: SnakeEvent[];
  moves: number;
}

function placeFood(s: SnakeState): SnakeState {
  const rng = new Rng(s.seed);
  const taken = new Set(s.body.map((c) => c.y * s.n + c.x));
  const free: number[] = [];
  for (let i = 0; i < s.n * s.n; i++) if (!taken.has(i)) free.push(i);
  if (!free.length) return { ...s, alive: false, events: [...s.events, 'full'] };
  const cell = free[rng.int(free.length)];
  const kind = rng.int(FOOD_EMOJI.length);
  return { ...s, food: { x: cell % s.n, y: Math.floor(cell / s.n), kind }, seed: rng.seed };
}

export function initSnake(seed: number, difficulty: Difficulty, n = 17): SnakeState {
  const c = Math.floor(n / 2);
  const sp = SPEED[difficulty];
  const s: SnakeState = {
    n,
    body: [
      { x: c, y: c },
      { x: c - 1, y: c },
      { x: c - 2, y: c },
    ],
    dir: 'right',
    queue: [],
    food: { x: 0, y: 0, kind: 0 },
    wrap: difficulty === 'facil',
    alive: true,
    score: 0,
    eaten: 0,
    seed,
    acc: 0,
    interval: sp.interval,
    minInterval: sp.min,
    points: sp.points,
    events: [],
    moves: 0,
  };
  return placeFood(s);
}

/** Buffers a turn. Ignores repeats, 180° reversals and more than 2 queued turns. */
export function turn(s: SnakeState, d: Dir): SnakeState {
  const last = s.queue.length ? s.queue[s.queue.length - 1] : s.dir;
  if (!s.alive || d === last || d === OPPOSITE[last] || s.queue.length >= 2) return s;
  return { ...s, queue: [...s.queue, d] };
}

/** Moves one cell. */
export function advance(s: SnakeState): SnakeState {
  if (!s.alive) return s;
  const [dir, ...queue] = s.queue.length ? s.queue : [s.dir];
  const [dx, dy] = DELTA[dir];
  let x = s.body[0].x + dx;
  let y = s.body[0].y + dy;
  if (s.wrap) {
    x = (x + s.n) % s.n;
    y = (y + s.n) % s.n;
  } else if (x < 0 || y < 0 || x >= s.n || y >= s.n) {
    return { ...s, dir, queue, alive: false, events: [...s.events, 'die'] };
  }
  const grow = x === s.food.x && y === s.food.y;
  const body = [{ x, y }, ...s.body];
  if (!grow) body.pop();
  if (body.slice(1).some((c) => c.x === x && c.y === y)) {
    return { ...s, dir, queue, alive: false, events: [...s.events, 'die'] };
  }
  const next: SnakeState = { ...s, body, dir, queue, moves: s.moves + 1 };
  if (!grow) return next;
  return placeFood({
    ...next,
    score: s.score + s.points,
    eaten: s.eaten + 1,
    interval: Math.max(s.minInterval, s.interval * 0.97),
    events: [...s.events, 'eat'],
  });
}

/** Fixed-step driver: advances as many cells as the elapsed time allows. */
export function stepSnake(s: SnakeState, dt: number): SnakeState {
  let st: SnakeState = { ...s, acc: s.acc + dt };
  while (st.alive && st.acc >= st.interval) {
    const acc = st.acc - st.interval;
    st = { ...advance(st), acc };
  }
  return st;
}
