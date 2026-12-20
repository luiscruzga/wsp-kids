/** Puzzle deslizante (sliding puzzle). Pure logic. 0 is the gap. */
import { Rng } from '../../rng';

export interface SlideState {
  n: number;
  tiles: number[];
  moves: number;
  time: number;
  pic: boolean;
}

export const solved = (n: number) => [...Array.from({ length: n * n - 1 }, (_, i) => i + 1), 0];
export const isSolved = (tiles: number[]) => tiles.every((t, i) => (i === tiles.length - 1 ? t === 0 : t === i + 1));

export function parseVariant(v: string | undefined): { n: number; pic: boolean } {
  const [size, kind] = (v ?? '3-num').split('-');
  return { n: size === '4' ? 4 : 3, pic: kind === 'emoji' };
}

/** Standard solvability check (inversions + gap row for even widths). */
export function isSolvable(tiles: number[], n: number): boolean {
  const arr = tiles.filter((t) => t !== 0);
  let inv = 0;
  for (let i = 0; i < arr.length; i++) for (let j = i + 1; j < arr.length; j++) if (arr[i] > arr[j]) inv++;
  if (n % 2 === 1) return inv % 2 === 0;
  const gapRowFromBottom = n - Math.floor(tiles.indexOf(0) / n);
  return (inv + gapRowFromBottom) % 2 === 1;
}

/** Shuffles with random legal moves (always solvable), never already solved. */
export function shuffled(n: number, seed: number): number[] {
  const rng = new Rng(seed);
  let tiles = solved(n);
  let prev = -1;
  const steps = n === 3 ? 160 : 400;
  for (let k = 0; k < steps || isSolved(tiles); k++) {
    const gap = tiles.indexOf(0);
    const opts = adjacent(n, gap).filter((i) => i !== prev);
    const pick = rng.pick(opts);
    prev = gap;
    tiles = slide(tiles, n, pick) ?? tiles;
  }
  return tiles;
}

export function adjacent(n: number, i: number): number[] {
  const x = i % n;
  const y = Math.floor(i / n);
  const out: number[] = [];
  if (x > 0) out.push(i - 1);
  if (x < n - 1) out.push(i + 1);
  if (y > 0) out.push(i - n);
  if (y < n - 1) out.push(i + n);
  return out;
}

/** Slides the tile at `i` (and any tiles between it and the gap, same row/col) toward the gap. null if illegal. */
export function slide(tiles: number[], n: number, i: number): number[] | null {
  const gap = tiles.indexOf(0);
  if (i === gap) return null;
  const gx = gap % n;
  const gy = Math.floor(gap / n);
  const x = i % n;
  const y = Math.floor(i / n);
  if (gx !== x && gy !== y) return null;
  const step = gx === x ? (y > gy ? n : -n) : x > gx ? 1 : -1;
  const out = tiles.slice();
  let g = gap;
  while (g !== i) {
    out[g] = out[g + step];
    g += step;
  }
  out[i] = 0;
  return out;
}

/** Number of tiles a slide at `i` would move (0 if illegal). */
export function slideCount(tiles: number[], n: number, i: number): number {
  const gap = tiles.indexOf(0);
  if (!slide(tiles, n, i)) return 0;
  return gap % n === i % n ? Math.abs(Math.floor(gap / n) - Math.floor(i / n)) : Math.abs(gap - i);
}

export function starsFor(n: number, moves: number): number {
  const par = n === 3 ? 60 : 220;
  return moves <= par ? 3 : moves <= par * 2 ? 2 : 1;
}
