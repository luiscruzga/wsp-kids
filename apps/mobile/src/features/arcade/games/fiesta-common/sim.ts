/**
 * Pure helpers shared by the fiesta simulations. No react-native imports here so the
 * sims can run in Node checks and (later) on a call host. Mirrors the buffer layout and
 * particle helpers of engine/arena.tsx.
 */
import type { ArenaEvent, PlayerInput } from '../../engine/arena';
import type { Difficulty } from '../../types';

export const W = 100;
export const DT = 1 / 60;
const HEADER = 2;
const STRIDE = 5;

/** Tint indices (same order as TINTS in engine/arena.tsx). */
export const T = { p0: 0, p1: 1, p2: 2, p3: 3, sunshine: 4, grape: 5, lime: 6, cream: 7, ink: 8, danger: 9 } as const;

export const NONE: PlayerInput = { x: 0, y: 0, action: false };

export const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);
export const len = (x: number, y: number) => Math.sqrt(x * x + y * y);

export function hash01(a: number, b = 0): number {
  let h = (Math.imul(a | 0, 374761393) + Math.imul(b | 0, 668265263)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

export function toward(fx: number, fy: number, tx: number, ty: number, dead = 1): PlayerInput {
  const dx = tx - fx;
  const dy = ty - fy;
  const d = len(dx, dy);
  if (d < dead) return NONE;
  return { x: dx / d, y: dy / d, action: false };
}

export function bufferLength(slots: number) {
  return HEADER + slots * STRIDE;
}
export function writeSprite(out: number[], slot: number, x: number, y: number, s = 1, rot = 0, tint = -1) {
  const k = HEADER + slot * STRIDE;
  out[k] = x;
  out[k + 1] = y;
  out[k + 2] = s;
  out[k + 3] = rot;
  out[k + 4] = tint;
}
export function hideSprite(out: number[], slot: number) {
  out[HEADER + slot * STRIDE + 2] = 0;
}

export interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  tint: number;
}
export function makeParticles(n: number): Particle[] {
  return Array.from({ length: n }, () => ({ x: 0, y: 0, vx: 0, vy: 0, life: 0, tint: 0 }));
}
export function burst(ps: Particle[], x: number, y: number, count: number, tint: number, salt: number, speed = 40) {
  let made = 0;
  for (let i = 0; i < ps.length && made < count; i++) {
    const p = ps[i];
    if (p.life > 0) continue;
    const a = hash01(salt, i) * Math.PI * 2;
    const v = speed * (0.4 + hash01(salt + 7, i) * 0.8);
    p.x = x;
    p.y = y;
    p.vx = Math.cos(a) * v;
    p.vy = Math.sin(a) * v;
    p.life = 0.5 + hash01(salt + 13, i) * 0.3;
    p.tint = tint;
    made++;
  }
}
export function stepParticles(ps: Particle[], dt: number, gravity = 0) {
  for (const p of ps) {
    if (p.life <= 0) continue;
    p.life -= dt;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.vy += gravity * dt;
    p.vx *= 0.96;
    p.vy *= 0.96;
  }
}
export function packParticles(ps: Particle[], out: number[], first: number) {
  ps.forEach((p, i) => (p.life > 0 ? writeSprite(out, first + i, p.x, p.y, Math.min(1, p.life * 2), 0, p.tint) : hideSprite(out, first + i)));
}

/** Per-difficulty bot tuning. */
export function botSkill(d: Difficulty) {
  return d === 'facil' ? { speed: 0.55, react: 0.6, aim: 14, dash: 0.25 } : d === 'normal' ? { speed: 0.8, react: 0.3, aim: 7, dash: 0.6 } : { speed: 1, react: 0.12, aim: 2.5, dash: 0.95 };
}

/** Common critter body. */
export interface Body {
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  /** Seconds until the dash is ready again. */
  cd: number;
  /** Seconds of dash boost left. */
  dashT: number;
  /** Squash timer after bumps (visual). */
  squash: number;
  prevAction: boolean;
}

export function makeBody(x: number, y: number, r = 4.2): Body {
  return { x, y, vx: 0, vy: 0, r, cd: 0, dashT: 0, squash: 0, prevAction: false };
}

/**
 * Moves a body with joystick acceleration, friction and dash.
 * Returns true when a dash started this step.
 */
export function driveBody(b: Body, inp: PlayerInput, dt: number, opts: { accel?: number; maxSpeed?: number; friction?: number; dashSpeed?: number; cooldown?: number } = {}): boolean {
  const accel = opts.accel ?? 180;
  const max = opts.maxSpeed ?? 34;
  const fr = opts.friction ?? 4;
  let dashed = false;
  b.cd = Math.max(0, b.cd - dt);
  b.dashT = Math.max(0, b.dashT - dt);
  b.squash = Math.max(0, b.squash - dt);
  const pressed = inp.action && !b.prevAction;
  b.prevAction = inp.action;
  if (pressed && b.cd <= 0) {
    let dx = inp.x;
    let dy = inp.y;
    let d = len(dx, dy);
    if (d < 0.2) {
      dx = b.vx;
      dy = b.vy;
      d = len(dx, dy);
    }
    if (d > 0.01) {
      const sp = opts.dashSpeed ?? 75;
      b.vx = (dx / d) * sp;
      b.vy = (dy / d) * sp;
      b.dashT = 0.22;
      b.cd = opts.cooldown ?? 1;
      dashed = true;
    }
  }
  b.vx += inp.x * accel * dt;
  b.vy += inp.y * accel * dt;
  const sp = len(b.vx, b.vy);
  const cap = b.dashT > 0 ? 90 : max;
  if (sp > cap) {
    b.vx = (b.vx / sp) * cap;
    b.vy = (b.vy / sp) * cap;
  }
  const f = Math.max(0, 1 - fr * dt);
  b.vx *= f;
  b.vy *= f;
  b.x += b.vx * dt;
  b.y += b.vy * dt;
  return dashed;
}

/**
 * Elastic-ish bump between two bodies. A dashing body hits harder.
 * Returns the impact strength (0 when not touching).
 */
export function collide(a: Body, b: Body, bounce = 1.2): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const d = len(dx, dy);
  const min = a.r + b.r;
  if (d >= min || d === 0) return 0;
  const nx = dx / d;
  const ny = dy / d;
  const overlap = min - d;
  a.x -= nx * overlap * 0.5;
  a.y -= ny * overlap * 0.5;
  b.x += nx * overlap * 0.5;
  b.y += ny * overlap * 0.5;
  const rel = (a.vx - b.vx) * nx + (a.vy - b.vy) * ny;
  if (rel <= 0) return 0;
  const ma = a.dashT > 0 ? 2.2 : 1;
  const mb = b.dashT > 0 ? 2.2 : 1;
  const j = ((1 + bounce) * rel) / (1 / ma + 1 / mb);
  a.vx -= (j / ma) * nx;
  a.vy -= (j / ma) * ny;
  b.vx += (j / mb) * nx;
  b.vy += (j / mb) * ny;
  a.squash = b.squash = 0.18;
  return rel;
}

export function keepInBox(b: Body, min = 0, max = W) {
  if (b.x < min + b.r) {
    b.x = min + b.r;
    b.vx = Math.abs(b.vx) * 0.6;
  }
  if (b.x > max - b.r) {
    b.x = max - b.r;
    b.vx = -Math.abs(b.vx) * 0.6;
  }
  if (b.y < min + b.r) {
    b.y = min + b.r;
    b.vy = Math.abs(b.vy) * 0.6;
  }
  if (b.y > max - b.r) {
    b.y = max - b.r;
    b.vy = -Math.abs(b.vy) * 0.6;
  }
}

/** Visual squash: scale + slight wobble rotation. */
export function bodyLook(b: Body): { s: number; rot: number } {
  const q = b.squash / 0.18;
  return { s: 1 + q * 0.18, rot: Math.sin(b.squash * 60) * 0.25 * q };
}

export function pushEvent(events: ArenaEvent[], e: ArenaEvent) {
  if (events.length < 16) events.push(e);
}

/** Ranking helper: sort indices by key desc. */
export function rankBy(n: number, key: (i: number) => number): number[] {
  return Array.from({ length: n }, (_, i) => i).sort((a, b) => key(b) - key(a) || a - b);
}
