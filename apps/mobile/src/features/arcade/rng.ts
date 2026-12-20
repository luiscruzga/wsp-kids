/**
 * Seeded, serializable RNG (mulberry32). Reducers keep `seed: number` in their state and
 * thread it through these helpers, so the same seed + actions always give the same game
 * (needed for host-authoritative play over a call). Never use Math.random inside logic.
 */

/** Returns [float in [0,1), nextSeed]. */
export function rand(seed: number): [number, number] {
  let t = (seed + 0x6d2b79f5) | 0;
  const next = t;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return [((t ^ (t >>> 14)) >>> 0) / 4294967296, next];
}

/** Returns [int in [0,n), nextSeed]. */
export function randInt(seed: number, n: number): [number, number] {
  const [f, s] = rand(seed);
  return [Math.floor(f * n), s];
}

/** Fisher–Yates on a copy. Returns [shuffled, nextSeed]. */
export function shuffle<T>(arr: readonly T[], seed: number): [T[], number] {
  const a = arr.slice();
  let s = seed;
  for (let i = a.length - 1; i > 0; i--) {
    let j: number;
    [j, s] = randInt(s, i + 1);
    [a[i], a[j]] = [a[j], a[i]];
  }
  return [a, s];
}

export function pick<T>(arr: readonly T[], seed: number): [T, number] {
  const [i, s] = randInt(seed, arr.length);
  return [arr[i], s];
}

/** Mutable wrapper for generators that run once (puzzle creation, arena sims). */
export class Rng {
  constructor(public seed: number) {}
  next(): number {
    const [f, s] = rand(this.seed);
    this.seed = s;
    return f;
  }
  int(n: number): number {
    return Math.floor(this.next() * n);
  }
  range(a: number, b: number): number {
    return a + this.next() * (b - a);
  }
  pick<T>(arr: readonly T[]): T {
    return arr[this.int(arr.length)];
  }
  shuffle<T>(arr: readonly T[]): T[] {
    const [a, s] = shuffle(arr, this.seed);
    this.seed = s;
    return a;
  }
}

/** Fresh seed for a new game (the only place Math.random is allowed). */
export function newSeed(): number {
  return (Math.random() * 2 ** 31) | 0;
}

/** Stable seed for a calendar day ("Juego del día"). */
export function daySeed(d = new Date()): number {
  return d.getFullYear() * 10000 + (d.getMonth() + 1) * 100 + d.getDate();
}
