/**
 * Mundo Pandi: pure world logic (no React, no three.js).
 *
 * A world is a sparse map of voxels inside a fixed box (SX × SY × SZ). Every edit goes through
 * `applyEdits`, which returns the list of real changes so the history can undo/redo them.
 */

export const SX = 24;
export const SY = 16;
export const SZ = 24;
export const MAX_HISTORY = 60;

/** key → block index (1-based; see blocks.ts). */
export type World = Map<number, number>;
export interface Cell {
  x: number;
  y: number;
  z: number;
}
/** A voxel write: block 0 removes. */
export interface Edit extends Cell {
  b: number;
}
export interface Change {
  k: number;
  from: number;
  to: number;
}

export const inBounds = (x: number, y: number, z: number) => x >= 0 && y >= 0 && z >= 0 && x < SX && y < SY && z < SZ;
export const keyOf = (x: number, y: number, z: number) => x + z * SX + y * SX * SZ;
export const cellOf = (k: number): Cell => ({ x: k % SX, z: Math.floor(k / SX) % SZ, y: Math.floor(k / (SX * SZ)) });
export const getBlock = (w: World, x: number, y: number, z: number) => (inBounds(x, y, z) ? (w.get(keyOf(x, y, z)) ?? 0) : 0);

/** Writes the edits that are inside the world and actually change something. */
export function applyEdits(w: World, edits: Edit[]): Change[] {
  const changes: Change[] = [];
  for (const e of edits) {
    if (!inBounds(e.x, e.y, e.z)) continue;
    const k = keyOf(e.x, e.y, e.z);
    const from = w.get(k) ?? 0;
    if (from === e.b) continue;
    if (e.b) w.set(k, e.b);
    else w.delete(k);
    changes.push({ k, from, to: e.b });
  }
  return changes;
}

function replay(w: World, changes: Change[], forward: boolean) {
  for (const c of forward ? changes : [...changes].reverse()) {
    const v = forward ? c.to : c.from;
    if (v) w.set(c.k, v);
    else w.delete(c.k);
  }
}

export interface History {
  undo: Change[][];
  redo: Change[][];
}
export const newHistory = (): History => ({ undo: [], redo: [] });

/** Records a step (call after `applyEdits`). Empty steps are ignored. */
export function pushHistory(h: History, changes: Change[]) {
  if (!changes.length) return;
  h.undo.push(changes);
  if (h.undo.length > MAX_HISTORY) h.undo.shift();
  h.redo.length = 0;
}

/** Returns the changes that were reverted (null when there is nothing to undo). */
export function undo(w: World, h: History): Change[] | null {
  const step = h.undo.pop();
  if (!step) return null;
  replay(w, step, false);
  h.redo.push(step);
  return step;
}

export function redo(w: World, h: History): Change[] | null {
  const step = h.redo.pop();
  if (!step) return null;
  replay(w, step, true);
  h.undo.push(step);
  return step;
}

export const clearEdits = (w: World): Edit[] => [...w.keys()].map((k) => ({ ...cellOf(k), b: 0 }));

// ───────────────────────── serialization ─────────────────────────

const VERSION = 'm1';

/** Compact text: runs along x of the same block, `key.block[.length]` in base 36. */
export function serialize(w: World): string {
  const keys = [...w.keys()].sort((a, b) => a - b);
  const runs: string[] = [];
  let i = 0;
  while (i < keys.length) {
    const k = keys[i]!;
    const b = w.get(k)!;
    let len = 1;
    // a run never wraps to the next row
    while (i + len < keys.length && keys[i + len] === k + len && w.get(k + len) === b && ((k + len) % SX) !== 0) len++;
    runs.push(`${k.toString(36)}.${b.toString(36)}${len > 1 ? `.${len.toString(36)}` : ''}`);
    i += len;
  }
  return `${VERSION};${runs.join(',')}`;
}

/** Tolerant: bad or out-of-range entries are skipped. `maxBlock` = highest valid block index. */
export function deserialize(text: string | null | undefined, maxBlock = 255): World {
  const w: World = new Map();
  if (!text || !text.startsWith(`${VERSION};`)) return w;
  const total = SX * SY * SZ;
  for (const run of text.slice(VERSION.length + 1).split(',')) {
    if (!run) continue;
    const [ks, bs, ls] = run.split('.');
    const k = parseInt(ks ?? '', 36);
    const b = parseInt(bs ?? '', 36);
    const len = ls ? parseInt(ls, 36) : 1;
    if (!Number.isInteger(k) || !Number.isInteger(b) || !Number.isInteger(len) || b < 1 || b > maxBlock || len < 1 || len > SX) continue;
    for (let j = 0; j < len; j++) if (k + j >= 0 && k + j < total) w.set(k + j, b);
  }
  return w;
}

// ───────────────────────── picking ─────────────────────────

export interface Hit {
  /** The solid cell that was hit (null = the ground). */
  cell: Cell | null;
  /** The empty cell in front of the hit face (where a new block goes). Null if it would be outside. */
  place: Cell | null;
}

/**
 * Voxel ray march (Amanatides & Woo) in world units where cell (x,y,z) spans [x,x+1)…
 * Hits the first block, or the ground plane y = 0 inside the world.
 */
export function raycast(w: World, o: [number, number, number], d: [number, number, number], maxDist = 200): Hit | null {
  // move the origin to the world box if it starts outside
  let t0 = 0;
  const min = [0, 0, 0];
  const max = [SX, SY, SZ];
  let tMax = maxDist;
  for (let a = 0; a < 3; a++) {
    if (Math.abs(d[a]!) < 1e-9) {
      if (o[a]! < min[a]! || o[a]! > max[a]!) return null;
      continue;
    }
    let t1 = (min[a]! - o[a]!) / d[a]!;
    let t2 = (max[a]! - o[a]!) / d[a]!;
    if (t1 > t2) [t1, t2] = [t2, t1];
    t0 = Math.max(t0, t1);
    tMax = Math.min(tMax, t2);
  }
  if (t0 > tMax) return null;
  const eps = 1e-4;
  const p = [o[0] + d[0] * (t0 + eps), o[1] + d[1] * (t0 + eps), o[2] + d[2] * (t0 + eps)];
  const c = [Math.floor(p[0]!), Math.floor(p[1]!), Math.floor(p[2]!)];
  const step = [Math.sign(d[0]), Math.sign(d[1]), Math.sign(d[2])];
  const tDelta = [0, 1, 2].map((a) => (d[a] ? Math.abs(1 / d[a]!) : Infinity));
  const tNext = [0, 1, 2].map((a) => {
    if (!d[a]) return Infinity;
    const edge = step[a]! > 0 ? c[a]! + 1 : c[a]!;
    return t0 + eps + (edge - p[a]!) / d[a]!;
  });
  let prev: Cell | null = null;
  for (let i = 0; i < 4 * (SX + SY + SZ); i++) {
    const [x, y, z] = c as [number, number, number];
    if (!inBounds(x, y, z)) {
      // left through the floor → ground hit under the last cell
      if (y < 0 && prev && prev.y === 0) return { cell: null, place: prev };
      return null;
    }
    if (w.has(keyOf(x, y, z))) return { cell: { x, y, z }, place: prev };
    prev = { x, y, z };
    const a = tNext[0]! <= tNext[1]! && tNext[0]! <= tNext[2]! ? 0 : tNext[1]! <= tNext[2]! ? 1 : 2;
    if (tNext[a]! > tMax + 1) return null;
    c[a]! += step[a]!;
    tNext[a]! += tDelta[a]!;
  }
  return null;
}

/** Occupied bounding box (null for an empty world). */
export function bounds(w: World): { min: Cell; max: Cell } | null {
  if (!w.size) return null;
  const min = { x: SX, y: SY, z: SZ };
  const max = { x: 0, y: 0, z: 0 };
  for (const k of w.keys()) {
    const c = cellOf(k);
    min.x = Math.min(min.x, c.x);
    min.y = Math.min(min.y, c.y);
    min.z = Math.min(min.z, c.z);
    max.x = Math.max(max.x, c.x);
    max.y = Math.max(max.y, c.y);
    max.z = Math.max(max.z, c.z);
  }
  return { min, max };
}
