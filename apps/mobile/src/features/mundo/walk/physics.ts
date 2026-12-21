/**
 * Walking around a Mundo Pandi world (pure logic, no three.js / React).
 *
 * Grid space: block (x, y, z) fills [x, x+1] × [y, y+1] × [z, z+1]; the meadow is the plane y = 0.
 * The walker is an axis-aligned box standing on its feet point. Kid-friendly rules: it hops one
 * block up on its own when it walks into a step, it can't leave the island and falling never hurts.
 *
 * "Conquista": every world gets star spots chosen deterministically from its blocks among the
 * places a walker can really reach, so any shared world can be conquered without the owner
 * setting anything up. Whoever collects them all fastest holds the world's flag.
 */
import { areaOf, cellOf, getBlock, inArea, keyOf, LEGACY_OFFSET, livePortals, PORTAL, SY, type Area, type Cell, type World } from '../logic';

export const HALF = 0.3;
export const HEIGHT = 1.5;
const GRAVITY = 24;
const JUMP = 8.6; // reaches ~1.5 blocks
const SPEED = 4.6;
/** Block index of 'agua' (blocks.ts). Kept literal so this file has no app imports: the API mirrors it (services/mundo-walk.ts). */
const WATER = 8;
const EPS = 1e-4;

export interface Walker {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  onGround: boolean;
  /** Facing angle (radians, 0 = +z), for the model. */
  yaw: number;
  /** In water: slower, floaty. */
  wet: boolean;
}

export interface WalkInput {
  /** Move direction in world axes, length ≤ 1. */
  x: number;
  z: number;
  jump: boolean;
}

export const solidAt = (w: World, x: number, y: number, z: number): boolean => {
  if (y < 0) return true; // the meadow
  const b = getBlock(w, x, y, z);
  return b !== 0 && b !== WATER && b !== PORTAL;
};

/** Standable cell: free for the body, solid (or meadow) under it, on the island. */
export const canStand = (w: World, x: number, y: number, z: number, area: Area = areaOf(w)) =>
  inArea(area, x, z) && y >= 0 && y < SY + 2 && !solidAt(w, x, y, z) && !solidAt(w, x, y + 1, z) && solidAt(w, x, y - 1, z);

function hits(w: World, x: number, y: number, z: number): boolean {
  const x0 = Math.floor(x - HALF + EPS);
  const x1 = Math.floor(x + HALF - EPS);
  const z0 = Math.floor(z - HALF + EPS);
  const z1 = Math.floor(z + HALF - EPS);
  const y0 = Math.floor(y + EPS);
  const y1 = Math.floor(y + HEIGHT - EPS);
  for (let yy = y0; yy <= y1; yy++) for (let zz = z0; zz <= z1; zz++) for (let xx = x0; xx <= x1; xx++) if (solidAt(w, xx, yy, zz)) return true;
  return false;
}

export function makeWalker(spawn: { x: number; y: number; z: number }): Walker {
  return { x: spawn.x + 0.5, y: spawn.y, z: spawn.z + 0.5, vx: 0, vy: 0, vz: 0, onGround: true, yaw: 0, wet: false };
}

/** Advances the walker. Call with small steps (≤ 1/30 s). `area`: pass it in loops (it costs a pass over the blocks). */
export function stepWalker(w: World, p: Walker, inp: WalkInput, dt: number, area: Area = areaOf(w)): Walker {
  const len = Math.hypot(inp.x, inp.z);
  const k = len > 1 ? 1 / len : 1;
  p.wet = getBlock(w, Math.floor(p.x), Math.floor(p.y + 0.4), Math.floor(p.z)) === WATER;
  const speed = SPEED * (p.wet ? 0.55 : 1);
  // snappy but smooth: velocity eases toward the stick
  const ease = Math.min(1, dt * (p.onGround ? 14 : 6));
  p.vx += (inp.x * k * speed - p.vx) * ease;
  p.vz += (inp.z * k * speed - p.vz) * ease;
  if (len > 0.15) p.yaw = Math.atan2(inp.x, inp.z);

  if (inp.jump && (p.onGround || p.wet)) {
    p.vy = p.wet ? JUMP * 0.6 : JUMP;
    p.onGround = false;
  }
  p.vy -= GRAVITY * (p.wet ? 0.35 : 1) * dt;
  if (p.wet && p.vy < -2.2) p.vy = -2.2;

  // horizontal, one axis at a time (slides along walls); auto-hop on a one-block step
  let blocked = false;
  const nx = Math.min(area.x1 - HALF, Math.max(area.x0 + HALF, p.x + p.vx * dt));
  if (!hits(w, nx, p.y, p.z)) p.x = nx;
  else {
    blocked = true;
    p.vx = 0;
  }
  const nz = Math.min(area.z1 - HALF, Math.max(area.z0 + HALF, p.z + p.vz * dt));
  if (!hits(w, p.x, p.y, nz)) p.z = nz;
  else {
    blocked = true;
    p.vz = 0;
  }
  if (blocked && p.onGround && len > 0.3) {
    const tx = p.x + (inp.x * k) * 0.5;
    const tz = p.z + (inp.z * k) * 0.5;
    if (!hits(w, tx, p.y + 1.02, tz) && !hits(w, p.x, p.y + 1.02, p.z)) {
      p.vy = JUMP * 0.82;
      p.onGround = false;
    }
  }

  // vertical
  const ny = p.y + p.vy * dt;
  if (!hits(w, p.x, ny, p.z)) {
    p.y = ny;
    p.onGround = false;
  } else if (p.vy <= 0) {
    p.y = Math.floor(ny + EPS) + 1; // land on top of the cell we fell into
    if (hits(w, p.x, p.y, p.z)) p.y = Math.ceil(p.y - EPS);
    p.vy = 0;
    p.onGround = true;
  } else {
    p.vy = 0; // bumped the head
  }
  if (p.y < 0) {
    p.y = 0;
    p.vy = 0;
    p.onGround = true;
  }
  return p;
}

/* ───────────── conquest: reachable star spots ───────────── */

export interface Spot {
  x: number;
  y: number;
  z: number;
}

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

/**
 * Stable hash of the blocks (same world → same stars for everyone). Cells are hashed with the old
 * 24 × 24 key, so worlds made before the big grid keep their stars (and their flag times).
 */
export function worldSeed(w: World): number {
  let h = 2166136261;
  for (const k of [...w.keys()].sort((a, b) => a - b)) {
    const c = cellOf(k);
    h = Math.imul(h ^ (c.x - LEGACY_OFFSET + (c.z - LEGACY_OFFSET) * 24 + c.y * 576), 16777619);
    h = Math.imul(h ^ (w.get(k) ?? 0), 16777619);
  }
  return h >>> 0;
}

/** Where visitors appear: a free meadow cell near the front-middle edge of the island. */
export function spawnSpot(w: World, area: Area = areaOf(w)): Spot {
  const cx = Math.floor((area.x0 + area.x1) / 2);
  const wide = area.x1 - area.x0;
  for (let r = 0; r < wide; r++)
    for (let z = area.z1 - 1; z >= Math.max(area.z0, area.z1 - 1 - r); z--)
      for (const x of [cx - r, cx + r]) if (x >= area.x0 && x < area.x1 && canStand(w, x, 0, z, area)) return { x, y: 0, z };
  for (let y = 0; y < SY + 1; y++) for (let z = area.z0; z < area.z1; z++) for (let x = area.x0; x < area.x1; x++) if (canStand(w, x, y, z, area)) return { x, y, z };
  return { x: cx, y: SY, z: area.z1 - 1 };
}

const sk = (x: number, y: number, z: number) => x + z * 256 + y * 65536;

/** Cells a walker can get to from `from`: walk flat, hop up one block, drop any height. */
export function reachable(w: World, from: Spot, area: Area = areaOf(w)): Spot[] {
  const seen = new Set<number>([sk(from.x, from.y, from.z)]);
  const out: Spot[] = [from];
  for (let i = 0; i < out.length; i++) {
    const c = out[i];
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
      const x = c.x + dx;
      const z = c.z + dz;
      if (!inArea(area, x, z)) continue;
      let y = -1;
      if (canStand(w, x, c.y, z, area)) y = c.y;
      else if (canStand(w, x, c.y + 1, z, area) && !solidAt(w, c.x, c.y + 2, c.z)) y = c.y + 1; // hop up (needs head room)
      else if (!solidAt(w, x, c.y, z) && !solidAt(w, x, c.y + 1, z)) {
        // step off and fall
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

/**
 * Picks `n` star spots among the reachable cells: far from the spawn and from each other, and
 * preferring high places (roofs, towers) so the builder's work is what you climb.
 */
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
      const { c, r } = pool[i];
      let near = Math.hypot(c.x - spawn.x, c.z - spawn.z);
      for (const s of stars) near = Math.min(near, Math.hypot(c.x - s.x, c.z - s.z) + Math.abs(c.y - s.y));
      const score = Math.min(near, 12) + c.y * 1.6 + r * 3;
      if (score > bestScore) {
        bestScore = score;
        best = i;
      }
    }
    stars.push(pool[best].c);
    pool.splice(best, 1);
  }
  return { spawn, stars };
}

/** Index of a star the walker is touching, or -1. */
export function touchedStar(p: Walker, stars: Spot[], taken: boolean[]): number {
  for (let i = 0; i < stars.length; i++) {
    if (taken[i]) continue;
    const s = stars[i];
    if (Math.abs(p.x - (s.x + 0.5)) < 0.75 && Math.abs(p.z - (s.z + 0.5)) < 0.75 && p.y > s.y - 1.2 && p.y < s.y + 1.4) return i;
  }
  return -1;
}

/* ───────────── portals ───────────── */

/** Target of the linked portal the walker is standing in, or null. */
export function portalUnder(w: World, p: Walker): { key: number; target: string } | null {
  const x = Math.floor(p.x);
  const z = Math.floor(p.z);
  for (const dy of [0.2, 1]) {
    const y = Math.floor(p.y + dy);
    if (getBlock(w, x, y, z) !== PORTAL) continue;
    let by = y;
    while (by > 0 && getBlock(w, x, by - 1, z) === PORTAL) by--;
    const key = keyOf(x, by, z);
    const target = w.portals.get(key);
    return target ? { key, target } : { key, target: '' };
  }
  return null;
}

/**
 * Where you appear when you arrive through a portal: next to the portal of this world that leads
 * back to where you came from (`from` = that world's target text). Null when there is none.
 */
export function arrivalSpot(w: World, from: string, area: Area = areaOf(w)): Spot | null {
  const back = livePortals(w).find((p) => p.target === from);
  if (!back) return null;
  const b: Cell = back.base;
  for (const [dx, dz] of [[0, 1], [0, -1], [1, 0], [-1, 0], [1, 1], [-1, 1], [1, -1], [-1, -1]] as const)
    for (const dy of [0, 1, -1, 2])
      if (canStand(w, b.x + dx, b.y + dy, b.z + dz, area)) return { x: b.x + dx, y: b.y + dy, z: b.z + dz };
  return null;
}
