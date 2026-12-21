/**
 * Server copy of the Mundo Pandi walk rules needed to check a conquest run.
 * MIRRORS apps/mobile/src/features/mundo/logic.ts (world format) and walk/physics.ts (star
 * placement): the same world must give the same stars on both sides. tests/conquest.test.ts
 * imports the app file and compares, so a change on one side fails the API tests.
 */

export const SX = 24;
export const SY = 16;
export const SZ = 24;
/** Highest block index the app knows (BLOCKS.length in the app): unknown blocks are skipped like the app does. */
export const BLOCK_COUNT = 18;
const WATER = 8;
/** Horizontal walking speed (blocks/s): velocity eases toward it and never goes above. */
export const WALK_SPEED = 4.6;
/** How close (per axis) the walker must be to a star's centre to take it. */
const TOUCH = 0.75;

export type World = Map<number, number>;
export interface Spot {
  x: number;
  y: number;
  z: number;
}

const inBounds = (x: number, y: number, z: number) => x >= 0 && y >= 0 && z >= 0 && x < SX && y < SY && z < SZ;
const keyOf = (x: number, y: number, z: number) => x + z * SX + y * SX * SZ;
const getBlock = (w: World, x: number, y: number, z: number) => (inBounds(x, y, z) ? (w.get(keyOf(x, y, z)) ?? 0) : 0);

export function deserialize(text: string | null | undefined, maxBlock = BLOCK_COUNT): World {
  const w: World = new Map();
  if (!text || !text.startsWith('m1;')) return w;
  const total = SX * SY * SZ;
  for (const run of text.slice(3).split(',')) {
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

const solidAt = (w: World, x: number, y: number, z: number): boolean => {
  if (y < 0) return true;
  const b = getBlock(w, x, y, z);
  return b !== 0 && b !== WATER;
};

const canStand = (w: World, x: number, y: number, z: number) =>
  x >= 0 && z >= 0 && x < SX && z < SZ && y >= 0 && y < SY + 2 && !solidAt(w, x, y, z) && !solidAt(w, x, y + 1, z) && solidAt(w, x, y - 1, z);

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

function worldSeed(w: World): number {
  let h = 2166136261;
  for (const k of [...w.keys()].sort((a, b) => a - b)) {
    h = Math.imul(h ^ k, 16777619);
    h = Math.imul(h ^ (w.get(k) ?? 0), 16777619);
  }
  return h >>> 0;
}

function spawnSpot(w: World): Spot {
  const cx = Math.floor(SX / 2);
  for (let r = 0; r < SX; r++)
    for (let z = SZ - 1; z >= Math.max(0, SZ - 1 - r); z--)
      for (const x of [cx - r, cx + r]) if (x >= 0 && x < SX && canStand(w, x, 0, z)) return { x, y: 0, z };
  for (let y = 0; y < SY + 1; y++) for (let z = 0; z < SZ; z++) for (let x = 0; x < SX; x++) if (canStand(w, x, y, z)) return { x, y, z };
  return { x: cx, y: SY, z: SZ - 1 };
}

const sk = (x: number, y: number, z: number) => x + z * 32 + y * 1024;

function reachable(w: World, from: Spot): Spot[] {
  const seen = new Set<number>([sk(from.x, from.y, from.z)]);
  const out: Spot[] = [from];
  for (let i = 0; i < out.length; i++) {
    const c = out[i]!;
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
      const x = c.x + dx;
      const z = c.z + dz;
      if (x < 0 || z < 0 || x >= SX || z >= SZ) continue;
      let y = -1;
      if (canStand(w, x, c.y, z)) y = c.y;
      else if (canStand(w, x, c.y + 1, z) && !solidAt(w, c.x, c.y + 2, c.z)) y = c.y + 1;
      else if (!solidAt(w, x, c.y, z) && !solidAt(w, x, c.y + 1, z)) {
        let yy = c.y - 1;
        while (yy >= 0 && !solidAt(w, x, yy - 1, z) && !solidAt(w, x, yy, z)) yy--;
        if (yy >= 0 && canStand(w, x, yy, z)) y = yy;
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
  const spawn = spawnSpot(w);
  const cells = reachable(w, spawn).filter((c) => Math.abs(c.x - spawn.x) + Math.abs(c.z - spawn.z) + c.y >= 4);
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
