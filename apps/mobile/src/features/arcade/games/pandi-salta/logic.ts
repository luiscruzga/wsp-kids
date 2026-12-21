/**
 * "Pandi Salta": endless runner. Deterministic fixed-step simulation (pure TS, no React).
 * World: 160 × 90 units, origin top-left; the ground line is at GROUND. Pandi stays at
 * PANDI_X and the world scrolls left. `stepRun` mutates and returns the state.
 */
import { Rng } from '../../rng';
import type { Difficulty } from '../../types';

export const W = 160;
export const H = 90;
export const GROUND = 76;
export const PANDI_X = 32;
export const PANDI_W = 10;
export const PANDI_H = 15;
export const MAX_OBS = 6;
export const MAX_PICKS = 10;

/** 0 bamboo stump, 1 rock, 2 bird. */
export const OBS_SIZE = [
  { w: 8, h: 13 },
  { w: 11, h: 8 },
  { w: 10, h: 7 },
] as const;
export const BIRD_Y = GROUND - 30;

export interface Obstacle {
  active: boolean;
  kind: number;
  x: number;
  y: number;
  /** Bird wing phase. */
  phase: number;
}
export interface Pick {
  active: boolean;
  /** 0 leaf (10 pts), 1 coin (25 pts). */
  kind: number;
  x: number;
  y: number;
}

export type RunEventType = 'jump' | 'djump' | 'land' | 'leaf' | 'coin' | 'hit' | 'over' | 'speedup';
export interface RunEvent {
  type: RunEventType;
  x: number;
  y: number;
  value?: number;
}

export interface RunState {
  seed: number;
  difficulty: Difficulty;
  t: number;
  /** World units scrolled. */
  dist: number;
  speed: number;
  /** Pandi feet y. */
  y: number;
  vy: number;
  onGround: boolean;
  jumps: number;
  lives: number;
  invuln: number;
  score: number;
  picks: number;
  obsIn: number;
  pickIn: number;
  level: number;
  obstacles: Obstacle[];
  pickups: Pick[];
  events: RunEvent[];
  over: boolean;
}

export const DIFF = {
  facil: { speed: 34, ramp: 0.5, max: 60, gap: [1.9, 3.0], lives: 3, birdsAt: 45, gravity: 360, jump: 150 },
  normal: { speed: 46, ramp: 0.9, max: 85, gap: [1.25, 2.2], lives: 2, birdsAt: 22, gravity: 420, jump: 165 },
  dificil: { speed: 58, ramp: 1.2, max: 105, gap: [0.95, 1.7], lives: 1, birdsAt: 10, gravity: 470, jump: 178 },
} as const;

export function initRun(seed: number, difficulty: Difficulty): RunState {
  const d = DIFF[difficulty];
  return {
    seed,
    difficulty,
    t: 0,
    dist: 0,
    speed: d.speed,
    y: GROUND,
    vy: 0,
    onGround: true,
    jumps: 0,
    lives: d.lives,
    invuln: 0,
    score: 0,
    picks: 0,
    obsIn: 1.6,
    pickIn: 0.8,
    level: 1,
    obstacles: Array.from({ length: MAX_OBS }, () => ({ active: false, kind: 0, x: 0, y: 0, phase: 0 })),
    pickups: Array.from({ length: MAX_PICKS }, () => ({ active: false, kind: 0, x: 0, y: 0 })),
    events: [],
    over: false,
  };
}

/** Tap / Space: jump, or double jump in the air. */
export function jump(s: RunState): RunState {
  if (s.over) return s;
  const d = DIFF[s.difficulty];
  if (s.onGround) {
    s.vy = -d.jump;
    s.onGround = false;
    s.jumps = 1;
    s.events.push({ type: 'jump', x: PANDI_X, y: s.y });
  } else if (s.jumps < 2) {
    s.vy = -d.jump * 0.85;
    s.jumps = 2;
    s.events.push({ type: 'djump', x: PANDI_X, y: s.y });
  }
  return s;
}

export function obstacleBox(o: Obstacle) {
  const sz = OBS_SIZE[o.kind];
  return { x0: o.x - sz.w / 2, x1: o.x + sz.w / 2, y0: o.y - sz.h, y1: o.y };
}

export function pandiBox(s: RunState) {
  // forgiving hitbox (smaller than the drawing)
  return { x0: PANDI_X - PANDI_W / 2 + 1, x1: PANDI_X + PANDI_W / 2 - 1, y0: s.y - PANDI_H + 2, y1: s.y - 1 };
}

const overlap = (a: { x0: number; x1: number; y0: number; y1: number }, b: { x0: number; x1: number; y0: number; y1: number }) => a.x0 < b.x1 && a.x1 > b.x0 && a.y0 < b.y1 && a.y1 > b.y0;

function spawnObstacle(s: RunState, rng: Rng) {
  const slot = s.obstacles.find((o) => !o.active);
  if (!slot) return;
  const d = DIFF[s.difficulty];
  const bird = s.t > d.birdsAt && rng.next() < 0.3;
  slot.kind = bird ? 2 : rng.int(2);
  slot.x = W + 10;
  slot.y = bird ? BIRD_Y + rng.int(2) * 6 : GROUND;
  slot.phase = rng.next() * 6;
  slot.active = true;
  // arc of leaves over ground obstacles
  if (!bird && rng.next() < 0.6) {
    for (let i = 0; i < 3; i++) {
      const p = s.pickups.find((q) => !q.active);
      if (!p) break;
      p.active = true;
      p.kind = i === 1 && rng.next() < 0.4 ? 1 : 0;
      p.x = slot.x - 12 + i * 12;
      p.y = GROUND - 24 - (i === 1 ? 8 : 0);
    }
  }
}

function spawnPickRow(s: RunState, rng: Rng) {
  const n = 2 + rng.int(3);
  const y = GROUND - 6 - rng.int(3) * 8;
  for (let i = 0; i < n; i++) {
    const p = s.pickups.find((q) => !q.active);
    if (!p) break;
    p.active = true;
    p.kind = rng.next() < 0.15 ? 1 : 0;
    p.x = W + 6 + i * 9;
    p.y = y;
  }
}

export function stepRun(s: RunState, dt: number): RunState {
  if (s.over) return s;
  const d = DIFF[s.difficulty];
  const rng = new Rng(s.seed);
  s.t += dt;
  const prevLevel = s.level;
  s.speed = Math.min(d.max, d.speed + s.t * d.ramp);
  s.level = 1 + Math.floor(s.t / 20);
  if (s.level > prevLevel) s.events.push({ type: 'speedup', x: W / 2, y: H / 2, value: s.level });
  const dx = s.speed * dt;
  s.dist += dx;
  s.score += dx * 0.25;
  if (s.invuln > 0) s.invuln -= dt;

  // Pandi physics
  if (!s.onGround) {
    s.vy += d.gravity * dt;
    s.y += s.vy * dt;
    if (s.y >= GROUND) {
      s.y = GROUND;
      s.vy = 0;
      s.onGround = true;
      s.jumps = 0;
      s.events.push({ type: 'land', x: PANDI_X, y: GROUND });
    }
  }

  // spawns
  s.obsIn -= dt;
  if (s.obsIn <= 0) {
    spawnObstacle(s, rng);
    s.obsIn = d.gap[0] + rng.next() * (d.gap[1] - d.gap[0]);
  }
  s.pickIn -= dt;
  if (s.pickIn <= 0) {
    spawnPickRow(s, rng);
    s.pickIn = 1.4 + rng.next() * 1.6;
  }

  const pb = pandiBox(s);
  for (const o of s.obstacles) {
    if (!o.active) continue;
    o.x -= dx * (o.kind === 2 ? 1.25 : 1);
    o.phase += dt * 10;
    if (o.x < -12) {
      o.active = false;
      continue;
    }
    if (s.invuln <= 0 && overlap(pb, obstacleBox(o))) {
      o.active = false;
      s.lives -= 1;
      s.invuln = 1.6;
      s.events.push({ type: 'hit', x: o.x, y: o.y - 4 });
      if (s.lives <= 0) {
        s.over = true;
        s.events.push({ type: 'over', x: PANDI_X, y: s.y });
      }
    }
  }
  for (const p of s.pickups) {
    if (!p.active) continue;
    p.x -= dx;
    if (p.x < -6) {
      p.active = false;
      continue;
    }
    if (p.x > pb.x0 - 3 && p.x < pb.x1 + 3 && p.y > pb.y0 - 4 && p.y < pb.y1 + 4) {
      p.active = false;
      const value = p.kind === 1 ? 25 : 10;
      s.score += value;
      s.picks += 1;
      s.events.push({ type: p.kind === 1 ? 'coin' : 'leaf', x: p.x, y: p.y, value });
    }
  }
  s.seed = rng.seed;
  return s;
}

export const finalScore = (s: RunState) => Math.floor(s.score);
