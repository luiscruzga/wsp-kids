/**
 * Server copy of the Mundo Pandi walk rules needed to check a conquest run.
 * MIRRORS apps/mobile/src/features/mundo/logic.ts (world format) and walk/physics.ts (star
 * placement): the same world must give the same stars on both sides. tests/conquest.test.ts
 * imports the app file and compares, so a change on one side fails the API tests.
 */

// Grid and island rules: keep in sync with apps/mobile/src/features/mundo/logic.ts.
export const SX = 160;
export const SY = 40;
export const SZ = 160;
/** Highest block index the app knows (BLOCKS.length in the app): unknown blocks are skipped like the app does. */
export const BLOCK_COUNT = 19;
const WATER = 8;
const PORTAL = 19;
const MAX_BLOCKS = 30_000;
const OLD = { sx: 24, sy: 16, sz: 24 } as const;
const LEGACY_OFFSET = (SX - OLD.sx) / 2;
const CENTER = SX / 2;
const GROW_MARGIN = 10;
const GROW_STEP = 8;
/** Horizontal walking speed (blocks/s): velocity eases toward it and never goes above. */
export const WALK_SPEED = 4.6;
/** How close (per axis) the walker must be to a star's centre to take it. */
const TOUCH = 0.75;

export type World = Map<number, number> & { start: number; legacy: boolean };
export interface Spot {
  x: number;
  y: number;
  z: number;
}
interface Area {
  x0: number;
  z0: number;
  x1: number;
  z1: number;
}

const inBounds = (x: number, y: number, z: number) => x >= 0 && y >= 0 && z >= 0 && x < SX && y < SY && z < SZ;
const keyOf = (x: number, y: number, z: number) => x + z * SX + y * SX * SZ;
const getBlock = (w: World, x: number, y: number, z: number) => (inBounds(x, y, z) ? (w.get(keyOf(x, y, z)) ?? 0) : 0);
const clampStart = (n: number) => Math.max(16, Math.min(SX, Math.round(n / 2) * 2 || 48));
const newWorld = (start: number): World => Object.assign(new Map<number, number>(), { start: clampStart(start), legacy: false });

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

/** `m1;runs` (old 24 × 16 × 24, placed in the middle) or `m2;start;runs;portals`. */
export function deserialize(text: string | null | undefined, maxBlock = BLOCK_COUNT): World {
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
  if (!text?.startsWith('m2;')) return newWorld(48);
  const [, startS = '', runs = ''] = text.split(';');
  const w = newWorld(parseInt(startS, 36) || 48);
  readRuns(runs, maxBlock, SX, SX * SY * SZ, (k, b) => w.size < MAX_BLOCKS && w.set(k, b));
  return w;
}

function areaOf(w: World): Area {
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
const inArea = (a: Area, x: number, z: number) => x >= a.x0 && z >= a.z0 && x < a.x1 && z < a.z1;

const solidAt = (w: World, x: number, y: number, z: number): boolean => {
  if (y < 0) return true;
  const b = getBlock(w, x, y, z);
  return b !== 0 && b !== WATER && b !== PORTAL;
};

const canStand = (w: World, x: number, y: number, z: number, area: Area) =>
  inArea(area, x, z) && y >= 0 && y < SY + 2 && !solidAt(w, x, y, z) && !solidAt(w, x, y + 1, z) && solidAt(w, x, y - 1, z);

function mulberry(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Cells hashed with the old 24 × 24 key: worlds made before the big grid keep their stars. */
function worldSeed(w: World): number {
  let h = 2166136261;
  for (const k of [...w.keys()].sort((a, b) => a - b)) {
    const x = k % SX;
    const z = Math.floor(k / SX) % SZ;
    const y = Math.floor(k / (SX * SZ));
    h = Math.imul(h ^ (x - LEGACY_OFFSET + (z - LEGACY_OFFSET) * 24 + y * 576), 16777619);
    h = Math.imul(h ^ (w.get(k) ?? 0), 16777619);
  }
  return h >>> 0;
}

function spawnSpot(w: World, area: Area): Spot {
  const cx = Math.floor((area.x0 + area.x1) / 2);
  const wide = area.x1 - area.x0;
  for (let r = 0; r < wide; r++)
    for (let z = area.z1 - 1; z >= Math.max(area.z0, area.z1 - 1 - r); z--)
      for (const x of [cx - r, cx + r]) if (x >= area.x0 && x < area.x1 && canStand(w, x, 0, z, area)) return { x, y: 0, z };
  for (let y = 0; y < SY + 1; y++) for (let z = area.z0; z < area.z1; z++) for (let x = area.x0; x < area.x1; x++) if (canStand(w, x, y, z, area)) return { x, y, z };
  return { x: cx, y: SY, z: area.z1 - 1 };
}

const sk = (x: number, y: number, z: number) => x + z * 256 + y * 65536;

function reachable(w: World, from: Spot, area: Area): Spot[] {
  const seen = new Set<number>([sk(from.x, from.y, from.z)]);
  const out: Spot[] = [from];
  for (let i = 0; i < out.length; i++) {
    const c = out[i]!;
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
      const x = c.x + dx;
      const z = c.z + dz;
      if (!inArea(area, x, z)) continue;
      let y = -1;
      if (canStand(w, x, c.y, z, area)) y = c.y;
      else if (canStand(w, x, c.y + 1, z, area) && !solidAt(w, c.x, c.y + 2, c.z)) y = c.y + 1;
      else if (!solidAt(w, x, c.y, z) && !solidAt(w, x, c.y + 1, z)) {
        let yy = c.y - 1;
        while (yy >= 0 && !solidAt(w, x, yy - 1, z) && !solidAt(w, x, yy, z)) yy--;
        if (yy >= 0 && canStand(w, x, yy, z, area)) y = yy;
      }
      if (y < 0) continue;
      const key = sk(x, y, z);
      if (seen.has(key)) continue;
      seen.add(key);
      out.push({ x, y, z });
    }
  }
  return out;
}

export function placeStars(w: World, n = 5): { spawn: Spot; stars: Spot[] } {
  const area = areaOf(w);
  const spawn = spawnSpot(w, area);
  const cells = reachable(w, spawn, area).filter((c) => Math.abs(c.x - spawn.x) + Math.abs(c.z - spawn.z) + c.y >= 4);
  const rnd = mulberry(worldSeed(w) ^ 0x51ed270b);
  const stars: Spot[] = [];
  const pool = cells.map((c) => ({ c, r: rnd() }));
  while (stars.length < n && pool.length) {
    let best = -1;
    let bestScore = -Infinity;
    for (let i = 0; i < pool.length; i++) {
      const { c, r } = pool[i]!;
      let near = Math.hypot(c.x - spawn.x, c.z - spawn.z);
      for (const s of stars) near = Math.min(near, Math.hypot(c.x - s.x, c.z - s.z) + Math.abs(c.y - s.y));
      const score = Math.min(near, 12) + c.y * 1.6 + r * 3;
      if (score > bestScore) {
        bestScore = score;
        best = i;
      }
    }
    stars.push(pool[best]!.c);
    pool.splice(best, 1);
  }
  return { spawn, stars };
}

/**
 * The fastest a perfect walker could take every star (ms). Strict lower bound: horizontal
 * speed never passes WALK_SPEED, so the shortest straight-line tour (walls ignored, every star
 * taken from the edge of its touch box) can't be beaten.
 */
export function minRunMs(spawn: Spot, stars: Spot[]): number {
  if (!stars.length) return 0;
  const reach = Math.SQRT2 * TOUCH;
  const pts = [{ x: spawn.x + 0.5, z: spawn.z + 0.5 }, ...stars.map((s) => ({ x: s.x + 0.5, z: s.z + 0.5 }))];
  const d = (a: number, b: number) => Math.hypot(pts[a]!.x - pts[b]!.x, pts[a]!.z - pts[b]!.z);
  // exact shortest open tour from the spawn (≤ 5 stars → ≤ 120 orders)
  let best = Infinity;
  const order = stars.map((_, i) => i + 1);
  const permute = (k: number) => {
    if (k === order.length) {
      let len = Math.max(0, d(0, order[0]!) - reach);
      for (let i = 1; i < order.length; i++) len += Math.max(0, d(order[i - 1]!, order[i]!) - 2 * reach);
      best = Math.min(best, len);
      return;
    }
    for (let i = k; i < order.length; i++) {
      [order[k], order[i]] = [order[i]!, order[k]!];
      permute(k + 1);
      [order[k], order[i]] = [order[i]!, order[k]!];
    }
  };
  permute(0);
  return Math.floor((best / WALK_SPEED) * 1000);
}
