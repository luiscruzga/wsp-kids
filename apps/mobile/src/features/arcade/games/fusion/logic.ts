/**
 * "Fusión" logic (pure): slide-and-merge tiles on an n×n board. Two equal creatures merge
 * into the next one of the evolution chain. Original theme (egg → chick → … → unicorn).
 */
import { Rng } from '../../rng';

export type Dir = 'up' | 'down' | 'left' | 'right';

export const CHAIN = [
  { emoji: '🥚', name: 'Huevito' },
  { emoji: '🐣', name: 'Pollito' },
  { emoji: '🐥', name: 'Pío' },
  { emoji: '🐔', name: 'Gallina' },
  { emoji: '🦆', name: 'Pato' },
  { emoji: '🦢', name: 'Cisne' },
  { emoji: '🦩', name: 'Flamenco' },
  { emoji: '🦚', name: 'Pavo real' },
  { emoji: '🦉', name: 'Búho' },
  { emoji: '🦅', name: 'Águila' },
  { emoji: '🐉', name: 'Dragón' },
  { emoji: '🦄', name: 'Unicornio' },
  { emoji: '🌈', name: 'Arcoíris' },
  { emoji: '⭐', name: 'Estrella' },
  { emoji: '🌟', name: 'Superestrella' },
  { emoji: '👑', name: 'Corona' },
] as const;

/** Level is 1-based (1 = 🥚). */
export const creature = (level: number) => CHAIN[Math.min(CHAIN.length, Math.max(1, level)) - 1];

export interface FusionTile {
  id: number;
  v: number;
  /** Set when the tile was created by a merge in the last move (for the pop animation). */
  merged?: boolean;
  fresh?: boolean;
}

interface Snapshot {
  grid: (FusionTile | null)[];
  score: number;
  seed: number;
  nextId: number;
  best: number;
}

export interface FusionState extends Snapshot {
  n: number;
  target: number;
  reachedTarget: boolean;
  keepPlaying: boolean;
  undosLeft: number;
  history: Snapshot[];
  moves: number;
  lastGain: number;
  status: 'playing' | 'over';
}

export const targetFor = (n: number) => (n >= 5 ? 9 : 8);

function spawn(grid: (FusionTile | null)[], rng: Rng, nextId: number): number {
  const empty = grid.map((t, i) => (t ? -1 : i)).filter((i) => i >= 0);
  if (!empty.length) return nextId;
  const i = rng.pick(empty);
  grid[i] = { id: nextId, v: rng.next() < 0.9 ? 1 : 2, fresh: true };
  return nextId + 1;
}

export function newGame(n: number, seed: number): FusionState {
  const rng = new Rng(seed);
  const grid: (FusionTile | null)[] = new Array(n * n).fill(null);
  let nextId = 1;
  nextId = spawn(grid, rng, nextId);
  nextId = spawn(grid, rng, nextId);
  return { n, grid, score: 0, seed: rng.seed, nextId, best: Math.max(...grid.map((t) => t?.v ?? 0)), target: targetFor(n), reachedTarget: false, keepPlaying: false, undosLeft: 3, history: [], moves: 0, lastGain: 0, status: 'playing' };
}

/** Index lines in the order tiles slide toward. */
function lines(n: number, dir: Dir): number[][] {
  const out: number[][] = [];
  for (let a = 0; a < n; a++) {
    const line: number[] = [];
    for (let b = 0; b < n; b++) {
      if (dir === 'left') line.push(a * n + b);
      else if (dir === 'right') line.push(a * n + (n - 1 - b));
      else if (dir === 'up') line.push(b * n + a);
      else line.push((n - 1 - b) * n + a);
    }
    out.push(line);
  }
  return out;
}

export function canMove(s: FusionState): boolean {
  const { n, grid } = s;
  for (let i = 0; i < n * n; i++) {
    const t = grid[i];
    if (!t) return true;
    const r = Math.floor(i / n);
    const c = i % n;
    if (c < n - 1 && grid[i + 1]?.v === t.v) return true;
    if (r < n - 1 && grid[i + n]?.v === t.v) return true;
  }
  return false;
}

export function move(s: FusionState, dir: Dir): FusionState {
  if (s.status !== 'playing') return s;
  const grid: (FusionTile | null)[] = new Array(s.n * s.n).fill(null);
  let gain = 0;
  let moved = false;
  let nextId = s.nextId;
  for (const line of lines(s.n, dir)) {
    const tiles = line.map((i) => s.grid[i]).filter((t): t is FusionTile => !!t);
    const merged: FusionTile[] = [];
    for (let k = 0; k < tiles.length; k++) {
      const t = tiles[k];
      const nx = tiles[k + 1];
      if (nx && nx.v === t.v) {
        const v = t.v + 1;
        merged.push({ id: t.id, v, merged: true });
        gain += 2 ** v;
        k++;
      } else merged.push({ id: t.id, v: t.v });
    }
    merged.forEach((t, k) => (grid[line[k]] = t));
    line.forEach((i, k) => {
      const before = s.grid[i];
      const after = grid[line[k]];
      if ((before?.id ?? 0) !== (after?.id ?? 0) || (before?.v ?? 0) !== (after?.v ?? 0)) moved = true;
    });
  }
  if (!moved) return s;
  const rng = new Rng(s.seed);
  nextId = spawn(grid, rng, nextId);
  const best = Math.max(s.best, ...grid.map((t) => t?.v ?? 0));
  const snap: Snapshot = { grid: s.grid, score: s.score, seed: s.seed, nextId: s.nextId, best: s.best };
  const next: FusionState = {
    ...s,
    grid,
    score: s.score + gain,
    seed: rng.seed,
    nextId,
    best,
    history: [...s.history, snap].slice(-3),
    moves: s.moves + 1,
    lastGain: gain,
    reachedTarget: s.reachedTarget || best >= s.target,
  };
  if (!canMove(next)) next.status = 'over';
  return next;
}

export function undo(s: FusionState): FusionState {
  if (s.undosLeft <= 0 || !s.history.length) return s;
  const prev = s.history[s.history.length - 1];
  return { ...s, ...prev, grid: prev.grid.map((t) => (t ? { id: t.id, v: t.v } : null)), history: s.history.slice(0, -1), undosLeft: s.undosLeft - 1, status: 'playing', lastGain: 0 };
}

export function isFusionState(x: unknown): x is FusionState {
  const s = x as FusionState;
  return !!s && typeof s === 'object' && typeof s.n === 'number' && Array.isArray(s.grid) && s.grid.length === s.n * s.n && s.status === 'playing';
}

export function starsFor(s: FusionState): number {
  return s.best >= s.target ? 3 : s.best >= s.target - 1 ? 2 : s.best >= s.target - 2 ? 1 : 0;
}
