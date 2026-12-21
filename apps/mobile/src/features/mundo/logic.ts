/**
 * Mundo Pandi: pure world logic (no React, no three.js).
 *
 * A world is a sparse map of voxels inside a big fixed grid (SX × SY × SZ). Kids don't see the
 * whole grid: they build on a meadow ("the area") that starts at the size they chose and grows on
 * its own as they build near its edges, up to the full grid. Every edit goes through
 * `applyEdits`, which returns the list of real changes so the history can undo/redo them.
 *
 * Portals: a 2-block column of the portal block whose base can be linked to another world.
 *
 * The API mirrors the format and the area rules in apps/api/src/services/mundo-walk.ts and
 * services/creations.ts (tests/mundo-walk.parity.test.ts compares both sides).
 */

/** Full grid ("gigante" worlds can grow up to here). */
export const SX = 160;
export const SY = 40;
export const SZ = 160;
export const MAX_HISTORY = 60;
/** Most blocks one world can hold (keeps phones fast and shared worlds small). */
export const MAX_BLOCKS = 30_000;
export const MAX_PORTALS = 24;

/** Starting meadow sizes the kid can pick. */
export const START_SIZES = { grande: 48, gigante: 96 } as const;
export type WorldSize = keyof typeof START_SIZES;
/** Free meadow kept around what is built: building near the edge makes the world grow. */
export const GROW_MARGIN = 10;
/** The meadow grows in steps of this many blocks (a visible "¡creció!"). */
export const GROW_STEP = 8;

/** Block index of the portal (blocks.ts) and its height. Literal so the API can mirror it. */
export const PORTAL = 19;
export const PORTAL_H = 2;

// Old worlds (format m1) were a 24 × 16 × 24 grid: they sit in the middle of the new one.
const OLD = { sx: 24, sy: 16, sz: 24 } as const;
export const LEGACY_OFFSET = (SX - OLD.sx) / 2;
const CENTER = SX / 2;

/** key → block index (1-based; see blocks.ts), plus what makes the world itself. */
export type World = Map<number, number> & {
  /** Side of the meadow the world started with. */
  start: number;
  /** An m1 world not edited since: keeps its exact old island so its stars don't move. */
  legacy: boolean;
  /** Portal base key → where it leads (`L<local world id>` or `C<shared creation id>`). */
  portals: Map<number, string>;
};

export const newWorld = (start: number = START_SIZES.grande): World => Object.assign(new Map<number, number>(), { start: clampStart(start), legacy: false, portals: new Map<number, string>() });

const clampStart = (n: number) => Math.max(16, Math.min(SX, Math.round(n / 2) * 2 || START_SIZES.grande));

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
/** The meadow: [x0, x1) × [z0, z1). */
export interface Area {
  x0: number;
  z0: number;
  x1: number;
  z1: number;
}

export const inBounds = (x: number, y: number, z: number) => x >= 0 && y >= 0 && z >= 0 && x < SX && y < SY && z < SZ;
export const keyOf = (x: number, y: number, z: number) => x + z * SX + y * SX * SZ;
export const cellOf = (k: number): Cell => ({ x: k % SX, z: Math.floor(k / SX) % SZ, y: Math.floor(k / (SX * SZ)) });
export const getBlock = (w: Map<number, number>, x: number, y: number, z: number) => (inBounds(x, y, z) ? (w.get(keyOf(x, y, z)) ?? 0) : 0);

/** The meadow the kid builds on: the starting square, grown to keep a margin around every block. */
export function areaOf(w: World): Area {
  if (w.legacy) return { x0: LEGACY_OFFSET, z0: LEGACY_OFFSET, x1: LEGACY_OFFSET + OLD.sx, z1: LEGACY_OFFSET + OLD.sz };
  const h = clampStart(w.start) / 2;
  let x0 = CENTER - h;
  let x1 = CENTER + h;
  let z0 = CENTER - h;
  let z1 = CENTER + h;
  for (const k of w.keys()) {
    const x = k % SX;
    const z = Math.floor(k / SX) % SZ;
    if (x - GROW_MARGIN < x0) x0 = x - GROW_MARGIN;
    if (x + 1 + GROW_MARGIN > x1) x1 = x + 1 + GROW_MARGIN;
    if (z - GROW_MARGIN < z0) z0 = z - GROW_MARGIN;
    if (z + 1 + GROW_MARGIN > z1) z1 = z + 1 + GROW_MARGIN;
  }
  const lo = (n: number) => Math.max(0, Math.floor(n / GROW_STEP) * GROW_STEP);
  const hi = (n: number) => Math.min(SX, Math.ceil(n / GROW_STEP) * GROW_STEP);
  return { x0: lo(x0), z0: lo(z0), x1: hi(x1), z1: hi(z1) };
}

export const inArea = (a: Area, x: number, z: number) => x >= a.x0 && z >= a.z0 && x < a.x1 && z < a.z1;
export const sameArea = (a: Area, b: Area) => a.x0 === b.x0 && a.x1 === b.x1 && a.z0 === b.z0 && a.z1 === b.z1;

/** Writes the edits that are inside the grid and actually change something (new blocks stop at MAX_BLOCKS). */
export function applyEdits(w: World, edits: Edit[]): Change[] {
  const changes: Change[] = [];
  for (const e of edits) {
    if (!inBounds(e.x, e.y, e.z)) continue;
    const k = keyOf(e.x, e.y, e.z);
    const from = w.get(k) ?? 0;
    if (from === e.b) continue;
    if (!from && w.size >= MAX_BLOCKS) continue;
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

// ───────────────────────── portals ─────────────────────────

export type PortalTarget = { kind: 'local' | 'shared'; id: string };
const TARGET_RE = /^[LC][A-Za-z0-9_-]{1,64}$/;
export const isTarget = (t: string) => TARGET_RE.test(t);
export const localTarget = (id: string) => `L${id}`;
export const sharedTarget = (id: string) => `C${id}`;
export const parseTarget = (t: string): PortalTarget | null => (isTarget(t) ? { kind: t[0] === 'L' ? 'local' : 'shared', id: t.slice(1) } : null);

/** Base cell key of the portal column that holds (x, y, z), or null when it isn't a portal. */
export function portalBaseKey(w: World, x: number, y: number, z: number): number | null {
  if (getBlock(w, x, y, z) !== PORTAL) return null;
  while (y > 0 && getBlock(w, x, y - 1, z) === PORTAL) y--;
  return keyOf(x, y, z);
}

/** All the cells of the portal column standing on `base`. */
export function portalCells(w: World, base: Cell): Cell[] {
  const out: Cell[] = [];
  for (let y = base.y; y < SY && getBlock(w, base.x, y, base.z) === PORTAL; y++) out.push({ x: base.x, y, z: base.z });
  return out;
}

/** Linked portals that still stand in the world. */
export function livePortals(w: World): { base: Cell; key: number; target: string }[] {
  const out: { base: Cell; key: number; target: string }[] = [];
  for (const [key, target] of w.portals) {
    const c = cellOf(key);
    if (getBlock(w, c.x, c.y, c.z) === PORTAL && (c.y === 0 || getBlock(w, c.x, c.y - 1, c.z) !== PORTAL)) out.push({ base: c, key, target });
  }
  return out.sort((a, b) => a.key - b.key);
}

/** The edits for a portal column standing on `base`. */
export const portalEdits = (base: Cell, b = PORTAL): Edit[] => Array.from({ length: PORTAL_H }, (_, i) => ({ x: base.x, y: base.y + i, z: base.z, b }));

/** Room for a portal on `base`: free cells and something to stand on. */
export const fitsPortal = (w: World, base: Cell) => portalEdits(base).filter((c) => inBounds(c.x, c.y, c.z)).length === PORTAL_H && portalEdits(base).every((e) => !getBlock(w, e.x, e.y, e.z));

/**
 * Puts a linked portal near the front-middle of the island, on the meadow, a few steps from where
 * visitors appear. Returns false when there is no room.
 */
export function placeArrivalPortal(w: World, target: string): boolean {
  const a = areaOf(w);
  const cx = Math.floor((a.x0 + a.x1) / 2);
  for (let back = 3; back < a.z1 - a.z0; back++) {
    const z = a.z1 - 1 - back;
    for (let r = 2; r < (a.x1 - a.x0) / 2; r++)
      for (const x of [cx + r, cx - r]) {
        const base = { x, y: 0, z };
        if (x < a.x0 || x >= a.x1 || !fitsPortal(w, base)) continue;
        for (const e of portalEdits(base)) w.set(keyOf(e.x, e.y, e.z), e.b);
        w.portals.set(keyOf(x, 0, z), target);
        return true;
      }
  }
  return false;
}

// ───────────────────────── serialization ─────────────────────────

/**
 * `m2;<start>;<runs>;<portals>` (numbers in base 36):
 *   runs: `key.block[.length]` along x (a run never wraps to the next row), comma separated;
 *   portals: `key:target`, comma separated.
 * The old `m1;<runs>` (24 × 16 × 24) is still read: those worlds land in the middle of the grid.
 */
export function serialize(w: World): string {
  const keys = [...w.keys()].sort((a, b) => a - b);
  const runs: string[] = [];
  let i = 0;
  while (i < keys.length) {
    const k = keys[i]!;
    const b = w.get(k)!;
    let len = 1;
    while (i + len < keys.length && keys[i + len] === k + len && w.get(k + len) === b && (k + len) % SX !== 0) len++;
    runs.push(`${k.toString(36)}.${b.toString(36)}${len > 1 ? `.${len.toString(36)}` : ''}`);
    i += len;
  }
  const portals = livePortals(w)
    .filter((p) => isTarget(p.target))
    .slice(0, MAX_PORTALS)
    .map((p) => `${p.key.toString(36)}:${p.target}`);
  return `m2;${clampStart(w.start).toString(36)};${runs.join(',')};${portals.join(',')}`;
}

function readRuns(body: string, maxBlock: number, rowLen: number, total: number, put: (k: number, b: number) => void) {
  for (const run of body.split(',')) {
    if (!run) continue;
    const [ks, bs, ls] = run.split('.');
    const k = parseInt(ks ?? '', 36);
    const b = parseInt(bs ?? '', 36);
    const len = ls ? parseInt(ls, 36) : 1;
    if (!Number.isInteger(k) || !Number.isInteger(b) || !Number.isInteger(len) || b < 1 || b > maxBlock || len < 1 || len > rowLen) continue;
    for (let j = 0; j < len; j++) if (k + j >= 0 && k + j < total) put(k + j, b);
  }
}

/** Tolerant: bad or out-of-range entries are skipped. `maxBlock` = highest valid block index. */
export function deserialize(text: string | null | undefined, maxBlock = 255): World {
  if (text?.startsWith('m1;')) {
    const w = newWorld(32);
    w.legacy = true;
    readRuns(text.slice(3), maxBlock, OLD.sx, OLD.sx * OLD.sy * OLD.sz, (k, b) => {
      const x = k % OLD.sx;
      const z = Math.floor(k / OLD.sx) % OLD.sz;
      const y = Math.floor(k / (OLD.sx * OLD.sz));
      w.set(keyOf(x + LEGACY_OFFSET, y, z + LEGACY_OFFSET), b);
    });
    return w;
  }
  if (!text?.startsWith('m2;')) return newWorld();
  const [, startS = '', runs = '', portals = ''] = text.split(';');
  const w = newWorld(parseInt(startS, 36) || START_SIZES.grande);
  const total = SX * SY * SZ;
  readRuns(runs, maxBlock, SX, total, (k, b) => w.size < MAX_BLOCKS && w.set(k, b));
  for (const entry of portals.split(',')) {
    const at = entry.indexOf(':');
    if (at < 1 || w.portals.size >= MAX_PORTALS) continue;
    const k = parseInt(entry.slice(0, at), 36);
    const target = entry.slice(at + 1);
    if (Number.isInteger(k) && k >= 0 && k < total && isTarget(target)) w.portals.set(k, target);
  }
  return w;
}

/** A copy of the blocks (and start size) without portals: for remixes. */
export function withoutPortals(w: World): World {
  const c = newWorld(w.start);
  for (const [k, b] of w) if (b !== PORTAL) c.set(k, b);
  return c;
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
 * Hits the first block, or the meadow (y = 0) inside the area.
 */
export function raycast(w: World, o: [number, number, number], d: [number, number, number], area: Area = areaOf(w), maxDist = 600): Hit | null {
  // move the origin to the area box if it starts outside
  let t0 = 0;
  const min = [area.x0, 0, area.z0];
  const max = [area.x1, SY, area.z1];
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
  const inside = (x: number, y: number, z: number) => y >= 0 && y < SY && inArea(area, x, z);
  for (let i = 0; i < 4 * (area.x1 - area.x0 + SY + area.z1 - area.z0); i++) {
    const [x, y, z] = c as [number, number, number];
    if (!inside(x, y, z)) {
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
export function bounds(w: Map<number, number>): { min: Cell; max: Cell } | null {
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
