/**
 * "Pelota loca": 4-goal paddle brawl. Side 0 bottom, 1 top, 2 left, 3 right.
 * Pure deterministic fixed-step simulation.
 */
import type { ArenaEvent, ArenaHud, PlayerInput, RealtimeOptions } from '../../engine/arena';
import { rand } from '../../rng';
import type { Difficulty, PlayerProfile } from '../../types';
import { NONE, T, botSkill, burst, clamp, hash01, hideSprite, len, makeParticles, packParticles, pushEvent, stepParticles, writeSprite, type Particle } from '../fiesta-common/sim';

export const DURATION = 75;
export const LIVES = 5;
export const CORNER = 8;
export const HALF = 9; // paddle half length
export const LINE = 6; // paddle distance from its edge
const BALL_R = 2.2;
export const MAX_BALLS = 3;
export const PARTICLES = 24;
/** Slots: paddles 0-3, balls 4-6, particles 7.. */
export const SLOT = { paddles: 0, balls: 4, particles: 4 + MAX_BALLS } as const;
export const SLOTS = SLOT.particles + PARTICLES;

export interface Ball {
  on: boolean;
  x: number;
  y: number;
  vx: number;
  vy: number;
  /** Seconds until it launches from the center. */
  wait: number;
  /** Visual squash after hits. */
  squash: number;
}

export interface PelotaState {
  seed: number;
  tick: number;
  time: number;
  /** Paddle position along its side. */
  pos: number[];
  /** Power-hit window and cooldown. */
  hitT: number[];
  cd: number[];
  prevAction: boolean[];
  lives: number[];
  outAt: number[];
  balls: Ball[];
  particles: Particle[];
  events: ArenaEvent[];
  flash: number[];
}

const MIN_P = CORNER + HALF;
const MAX_P = 100 - CORNER - HALF;

export function init(players: PlayerProfile[], seed: number, _opts: RealtimeOptions): PelotaState {
  const sides = 4;
  const lives = Array.from({ length: sides }, (_, i) => (i < players.length ? LIVES : 0));
  const s: PelotaState = {
    seed,
    tick: 0,
    time: 0,
    pos: [50, 50, 50, 50],
    hitT: [0, 0, 0, 0],
    cd: [0, 0, 0, 0],
    prevAction: [false, false, false, false],
    lives,
    outAt: lives.map((l) => (l > 0 ? -1 : 0)),
    balls: Array.from({ length: MAX_BALLS }, () => ({ on: false, x: 50, y: 50, vx: 0, vy: 0, wait: 0, squash: 0 })),
    particles: makeParticles(PARTICLES),
    events: [],
    flash: [0, 0, 0, 0],
  };
  serve(s, 0, 1.2);
  return s;
}

function rnd(s: PelotaState) {
  const [f, n] = rand(s.seed);
  s.seed = n;
  return f;
}

function baseSpeed(s: PelotaState) {
  return Math.min(62, 34 + s.time * 0.35);
}

function serve(s: PelotaState, k: number, wait: number) {
  const b = s.balls[k];
  b.on = true;
  b.x = 50;
  b.y = 50;
  b.vx = 0;
  b.vy = 0;
  b.wait = wait;
}

function launch(s: PelotaState, b: Ball) {
  const alive = s.lives.map((l, i) => (l > 0 ? i : -1)).filter((i) => i >= 0);
  const side = alive.length ? alive[Math.floor(rnd(s) * alive.length)] : 0;
  const spread = (rnd(s) - 0.5) * 1.0;
  const base = side === 0 ? Math.PI / 2 : side === 1 ? -Math.PI / 2 : side === 2 ? Math.PI : 0;
  const a = base + spread;
  const sp = baseSpeed(s);
  b.vx = Math.cos(a) * sp;
  b.vy = Math.sin(a) * sp;
}

/* side-relative coordinates: u = toward that edge (0..100), a = along */
function getUA(side: number, x: number, y: number): [number, number] {
  return side === 0 ? [y, x] : side === 1 ? [100 - y, x] : side === 2 ? [100 - x, y] : [x, y];
}
function getV(side: number, b: Ball): [number, number] {
  return side === 0 ? [b.vy, b.vx] : side === 1 ? [-b.vy, b.vx] : side === 2 ? [-b.vx, b.vy] : [b.vx, b.vy];
}
function setV(side: number, b: Ball, vu: number, va: number) {
  if (side === 0) (b.vy = vu), (b.vx = va);
  else if (side === 1) (b.vy = -vu), (b.vx = va);
  else if (side === 2) (b.vx = -vu), (b.vy = va);
  else (b.vx = vu), (b.vy = va);
}
export function paddleXY(side: number, p: number): [number, number] {
  return side === 0 ? [p, 100 - LINE] : side === 1 ? [p, LINE] : side === 2 ? [LINE, p] : [100 - LINE, p];
}

export function step(s: PelotaState, inputs: PlayerInput[], dt: number): PelotaState {
  if (isOver(s)) return s;
  s.tick++;
  s.time += dt;

  // more balls as time goes by
  const want = s.time > 30 ? 3 : s.time > 12 ? 2 : 1;
  for (let k = 0; k < want; k++) if (!s.balls[k].on) serve(s, k, 0.8);

  for (let i = 0; i < 4; i++) {
    s.flash[i] = Math.max(0, s.flash[i] - dt);
    s.cd[i] = Math.max(0, s.cd[i] - dt);
    s.hitT[i] = Math.max(0, s.hitT[i] - dt);
    if (s.lives[i] <= 0) continue;
    const inp = inputs[i] ?? NONE;
    const axis = i < 2 ? inp.x : inp.y;
    s.pos[i] = clamp(s.pos[i] + axis * 75 * dt, MIN_P, MAX_P);
    if (inp.action && !s.prevAction[i] && s.cd[i] <= 0) {
      s.hitT[i] = 0.28;
      s.cd[i] = 0.9;
    }
    s.prevAction[i] = inp.action;
  }

  for (let k = 0; k < MAX_BALLS; k++) {
    const b = s.balls[k];
    if (!b.on) continue;
    b.squash = Math.max(0, b.squash - dt);
    if (b.wait > 0) {
      b.wait -= dt;
      if (b.wait <= 0) launch(s, b);
      continue;
    }
    b.x += b.vx * dt;
    b.y += b.vy * dt;

    // corner blocks
    const inCorner = (b.x < CORNER + BALL_R || b.x > 100 - CORNER - BALL_R) && (b.y < CORNER + BALL_R || b.y > 100 - CORNER - BALL_R);
    if (inCorner) {
      const cx = b.x < 50 ? CORNER : 100 - CORNER;
      const cy = b.y < 50 ? CORNER : 100 - CORNER;
      const px = Math.abs(b.x - cx);
      const py = Math.abs(b.y - cy);
      if (px < py) b.vx = b.x < 50 ? Math.abs(b.vx) : -Math.abs(b.vx);
      else b.vy = b.y < 50 ? Math.abs(b.vy) : -Math.abs(b.vy);
      b.x = clamp(b.x, BALL_R, 100 - BALL_R);
      b.y = clamp(b.y, BALL_R, 100 - BALL_R);
    }

    for (let side = 0; side < 4; side++) {
      const [u, a] = getUA(side, b.x, b.y);
      const [vu, va] = getV(side, b);
      if (vu <= 0) continue;
      if (s.lives[side] <= 0) {
        if (u + BALL_R >= 100) {
          setV(side, b, -vu, va);
          b.squash = 0.12;
        }
        continue;
      }
      const face = 100 - LINE - 1.5;
      const p = s.pos[side];
      if (u + BALL_R >= face && u < 100 - LINE + 1 && Math.abs(a - p) <= HALF + BALL_R) {
        const off = clamp((a - p) / HALF, -1, 1);
        let sp = Math.min(70, len(b.vx, b.vy) * 1.03 + 0.5);
        if (s.hitT[side] > 0) {
          sp = Math.min(88, sp * 1.35);
          s.hitT[side] = 0;
          burst(s.particles, b.x, b.y, 8, side, s.tick * 5 + side, 40);
          pushEvent(s.events, { type: 'good', player: side });
        } else {
          pushEvent(s.events, { type: 'bump', player: side });
        }
        const ang = off * 1.05;
        setV(side, b, -Math.cos(ang) * sp, Math.sin(ang) * sp);
        b.squash = 0.15;
        continue;
      }
      if (u > 100 + BALL_R) {
        s.lives[side] -= 1;
        s.flash[side] = 0.6;
        if (s.lives[side] <= 0) s.outAt[side] = s.time;
        burst(s.particles, clamp(b.x, 3, 97), clamp(b.y, 3, 97), 12, T.danger, s.tick * 7 + k, 45);
        pushEvent(s.events, { type: 'bad', player: side });
        pushEvent(s.events, { type: 'shake' });
        serve(s, k, 1);
        break;
      }
    }
    // safety: never escape the box
    if (b.x < -10 || b.x > 110 || b.y < -10 || b.y > 110) serve(s, k, 0.5);
  }
  stepParticles(s.particles, dt);
  return s;
}

export function isOver(s: PelotaState) {
  return s.time >= DURATION || s.lives.filter((l) => l > 0).length <= 1;
}

export function ranking(s: PelotaState): number[] {
  return [0, 1, 2, 3].sort((a, b) => {
    const la = s.lives[a] > 0;
    const lb = s.lives[b] > 0;
    if (la !== lb) return la ? -1 : 1;
    if (la) return s.lives[b] - s.lives[a] || a - b;
    return s.outAt[b] - s.outAt[a] || a - b;
  });
}

export function hud(s: PelotaState): ArenaHud {
  return { scores: s.lives.map((l) => (l > 0 ? `❤${l}` : '💥')), timeLeft: Math.max(0, DURATION - s.time), extra: { alive: s.lives.map((l) => l > 0) } };
}

export function drainEvents(s: PelotaState): ArenaEvent[] {
  if (!s.events.length) return s.events;
  const e = s.events;
  s.events = [];
  return e;
}

export function pack(s: PelotaState, out: number[]) {
  for (let i = 0; i < 4; i++) {
    if (s.lives[i] <= 0) {
      hideSprite(out, SLOT.paddles + i);
      continue;
    }
    const [x, y] = paddleXY(i, s.pos[i]);
    const power = s.hitT[i] > 0 ? 1.15 : 1;
    const flash = s.flash[i] > 0 ? Math.sin(s.flash[i] * 40) * 0.08 : 0;
    writeSprite(out, SLOT.paddles + i, x, y, power, (i >= 2 ? Math.PI / 2 : 0) + flash);
  }
  s.balls.forEach((b, k) => {
    if (!b.on) return hideSprite(out, SLOT.balls + k);
    const pulse = b.wait > 0 ? 0.6 + Math.abs(Math.sin(b.wait * 10)) * 0.4 : 1 + b.squash * 2;
    writeSprite(out, SLOT.balls + k, b.x, b.y, pulse, s.time * 4);
  });
  packParticles(s.particles, out, SLOT.particles);
}

export function bot(s: PelotaState, i: number, d: Difficulty): PlayerInput {
  if (s.lives[i] <= 0) return NONE;
  const k = botSkill(d);
  let bestT = Infinity;
  let target = 50;
  let near = false;
  for (const b of s.balls) {
    if (!b.on || b.wait > 0) continue;
    const [u, a] = getUA(i, b.x, b.y);
    const [vu, va] = getV(i, b);
    if (vu <= 0.1) continue;
    const t = (100 - LINE - u) / vu;
    if (t < 0 || t > bestT) continue;
    bestT = t;
    // predict with wall folding
    let pa = a + va * t;
    for (let n = 0; n < 4 && (pa < 0 || pa > 100); n++) pa = pa < 0 ? -pa : 200 - pa;
    target = pa;
    near = 100 - LINE - u < 10;
  }
  if (bestT === Infinity) target = 50;
  const bucket = Math.floor(s.tick / Math.max(1, k.react * 60));
  // late reactions on easy: ignore far balls sometimes
  if (d === 'facil' && bestT > 1.2) target = 50 + (target - 50) * 0.3;
  target += (hash01(bucket, i * 19 + 3) - 0.5) * k.aim * 1.6;
  const diff = target - s.pos[i];
  const mv = clamp(diff / 6, -1, 1) * (0.55 + k.speed * 0.45);
  const action = near && Math.abs(diff) < HALF && hash01(Math.floor(s.tick / 15), i * 23) < k.dash * 0.7 && s.tick % 12 < 6;
  return i < 2 ? { x: mv, y: 0, action } : { x: 0, y: mv, action };
}
