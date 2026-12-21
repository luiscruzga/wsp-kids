/**
 * "Pesca feliz": deterministic fixed-step fishing simulation (pure TS, no React, no clocks).
 * World 100 × 140, origin top-left, water surface at y = WATER. `stepPesca` mutates & returns.
 */
import { Rng } from '../../rng';
import type { Difficulty } from '../../types';

export const W = 100;
export const H = 140;
export const WATER = 26;
export const BOAT_Y = 20;
export const BOTTOM = 134;
export const MAX_THINGS = 10;

/** 0 small fish · 1 medium · 2 big · 3 golden · 4 boot · 5 jellyfish */
export const KINDS = 6;
export const SMALL = 0;
export const MEDIUM = 1;
export const BIG = 2;
export const GOLD = 3;
export const BOOT = 4;
export const JELLY = 5;
export const VALUE = [10, 25, 50, 100, 0, -10] as const;
/** Hit radius per kind (world units). */
export const RADIUS = [4.5, 5.5, 7, 4.5, 5, 5.5] as const;
/** Reel speed multiplier while carrying each kind (heavy = slower). */
const REEL_MUL = [1, 0.9, 0.7, 1, 0.55, 1] as const;

export interface Thing {
  active: boolean;
  kind: number;
  x: number;
  y: number;
  vx: number;
  /** Bob phase. */
  ph: number;
}

export type HookPhase = 'idle' | 'down' | 'up' | 'stunned';
export type PescaEvent = 'splash' | 'hook' | 'catch' | 'boot' | 'zap' | 'empty' | 'over';

export interface PescaState {
  seed: number;
  difficulty: Difficulty;
  time: number;
  boatX: number;
  hookX: number;
  hookY: number;
  phase: HookPhase;
  /** Index of the hooked thing or -1. */
  carry: number;
  stun: number;
  score: number;
  caught: number;
  best: number;
  things: Thing[];
  spawnIn: number;
  events: PescaEvent[];
  /** Kind + value of the last catch (for the popup). */
  lastCatch: { kind: number; value: number } | null;
  over: boolean;
}

export interface PescaInput {
  /** Finger/button held: hook goes down while held. */
  down: boolean;
  /** Boat target x (drag) or null. */
  targetX: number | null;
  /** Keyboard direction -1/0/1. */
  dir: number;
}

export const DIFF = {
  facil: { speed: 0.7, jelly: 0.08, boot: 0.1, drop: 38, reel: 46 },
  normal: { speed: 1, jelly: 0.13, boot: 0.1, drop: 44, reel: 50 },
  dificil: { speed: 1.35, jelly: 0.2, boot: 0.12, drop: 48, reel: 52 },
} as const;

export function initPesca(seed: number, difficulty: Difficulty, time = 90): PescaState {
  const s: PescaState = {
    seed,
    difficulty,
    time,
    boatX: W / 2,
    hookX: W / 2,
    hookY: BOAT_Y + 4,
    phase: 'idle',
    carry: -1,
    stun: 0,
    score: 0,
    caught: 0,
    best: 0,
    things: Array.from({ length: MAX_THINGS }, () => ({ active: false, kind: 0, x: 0, y: 0, vx: 0, ph: 0 })),
    spawnIn: 0,
    events: [],
    lastCatch: null,
    over: false,
  };
  // start with a few swimmers
  for (let i = 0; i < 6; i++) spawn(s, true);
  return s;
}

function pickKind(rng: Rng, d: Difficulty): number {
  const cfg = DIFF[d];
  const r = rng.next();
  if (r < cfg.jelly) return JELLY;
  if (r < cfg.jelly + cfg.boot) return BOOT;
  const f = rng.next();
  return f < 0.42 ? SMALL : f < 0.74 ? MEDIUM : f < 0.94 ? BIG : GOLD;
}

/** Depth band per kind: bigger and shinier live deeper. */
function depthFor(kind: number, rng: Rng): number {
  const bands: [number, number][] = [
    [34, 70],
    [50, 95],
    [80, 122],
    [105, 128],
    [60, 128],
    [40, 115],
  ];
  const [a, b] = bands[kind];
  return rng.range(a, b);
}

function spawn(s: PescaState, anywhere = false) {
  const slot = s.things.findIndex((t) => !t.active);
  if (slot < 0) return;
  const rng = new Rng(s.seed);
  const kind = pickKind(rng, s.difficulty);
  const fromLeft = rng.next() < 0.5;
  const base = [16, 12, 8, 20, 5, 6][kind] * DIFF[s.difficulty].speed;
  const t = s.things[slot];
  t.active = true;
  t.kind = kind;
  t.y = depthFor(kind, rng);
  t.x = anywhere ? rng.range(10, 90) : fromLeft ? -8 : W + 8;
  t.vx = (fromLeft ? 1 : -1) * base * rng.range(0.8, 1.2) * (anywhere && rng.next() < 0.5 ? -1 : 1);
  t.ph = rng.range(0, 6.28);
  s.seed = rng.seed;
}

const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);

export function stepPesca(s: PescaState, inp: PescaInput, dt: number): PescaState {
  if (s.over) return s;
  s.time = Math.max(0, s.time - dt);
  const cfg = DIFF[s.difficulty];

  // boat (can only move while the hook is up)
  if (s.phase === 'idle') {
    if (inp.targetX !== null) s.boatX += clamp(inp.targetX - s.boatX, -60 * dt, 60 * dt);
    else s.boatX += inp.dir * 50 * dt;
    s.boatX = clamp(s.boatX, 10, W - 10);
    s.hookX = s.boatX;
  }

  // hook
  switch (s.phase) {
    case 'idle':
      s.hookY = BOAT_Y + 4;
      // drop once the boat reached where the kid is touching
      if (inp.down && s.time > 0 && (inp.targetX === null || Math.abs(inp.targetX - s.boatX) < 1.5 || s.boatX <= 10.5 || s.boatX >= W - 10.5)) {
        s.phase = 'down';
      }
      break;
    case 'down': {
      const before = s.hookY;
      s.hookY += cfg.drop * dt;
      if (before < WATER && s.hookY >= WATER) s.events.push('splash');
      if (!inp.down || s.hookY >= BOTTOM) s.phase = 'up';
      break;
    }
    case 'up': {
      const mul = s.carry >= 0 ? REEL_MUL[s.things[s.carry].kind] : 1.25;
      const before = s.hookY;
      s.hookY -= cfg.reel * mul * dt;
      if (before >= WATER && s.hookY < WATER && s.carry >= 0) s.events.push('splash');
      if (s.hookY <= BOAT_Y + 4) {
        s.hookY = BOAT_Y + 4;
        s.phase = 'idle';
        if (s.carry >= 0) {
          const t = s.things[s.carry];
          const value = VALUE[t.kind];
          s.score = Math.max(0, s.score + value);
          if (value > 0) {
            s.caught++;
            s.best = Math.max(s.best, value);
          }
          s.lastCatch = { kind: t.kind, value };
          s.events.push(t.kind === BOOT ? 'boot' : 'catch');
          t.active = false;
          s.carry = -1;
        } else s.events.push('empty');
      }
      break;
    }
    case 'stunned':
      s.stun -= dt;
      if (s.stun <= 0) s.phase = 'up';
      break;
  }

  // swimmers
  for (let i = 0; i < s.things.length; i++) {
    const t = s.things[i];
    if (!t.active) continue;
    t.ph += dt * (t.kind === JELLY ? 2 : 4);
    if (i === s.carry) {
      t.x = s.hookX;
      t.y = s.hookY + RADIUS[t.kind] * 0.6;
      continue;
    }
    t.x += t.vx * dt;
    if (t.kind === JELLY) t.y += Math.sin(t.ph) * 6 * dt;
    if (t.x < -12 || t.x > W + 12) t.active = false;
  }

  // collisions: only an empty hook in the water grabs things
  if ((s.phase === 'down' || s.phase === 'up') && s.carry < 0 && s.hookY > WATER) {
    for (let i = 0; i < s.things.length; i++) {
      const t = s.things[i];
      if (!t.active) continue;
      const dx = t.x - s.hookX;
      const dy = t.y - s.hookY;
      const r = RADIUS[t.kind];
      if (dx * dx + dy * dy > r * r) continue;
      if (t.kind === JELLY) {
        s.phase = 'stunned';
        s.stun = 0.9;
        s.score = Math.max(0, s.score + VALUE[JELLY]);
        s.events.push('zap');
        t.vx = -t.vx;
        t.x += Math.sign(t.vx) * 8;
      } else {
        s.carry = i;
        s.phase = 'up';
        s.events.push('hook');
      }
      break;
    }
  }

  // spawning keeps ~7 swimmers around
  s.spawnIn -= dt;
  const alive = s.things.reduce((n, t) => n + (t.active ? 1 : 0), 0);
  if (s.spawnIn <= 0 && alive < 8) {
    spawn(s);
    s.spawnIn = 0.7;
  }

  // the round ends when time runs out and the hook is back home
  if (s.time <= 0 && s.phase === 'idle') {
    s.over = true;
    s.events.push('over');
  }
  return s;
}

export function starsFor(score: number, roundSec: number): number {
  const k = roundSec / 90;
  return score >= 520 * k ? 3 : score >= 300 * k ? 2 : score >= 120 * k ? 1 : 0;
}
