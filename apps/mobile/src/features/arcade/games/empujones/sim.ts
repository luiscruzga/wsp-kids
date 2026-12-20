/**
 * "Empujones en la isla": sumo ring-out on a shrinking round island.
 * Pure, deterministic fixed-step simulation (no clocks, no Math.random).
 */
import type { ArenaEvent, ArenaHud, PlayerInput, RealtimeOptions } from '../../engine/arena';
import type { Difficulty, PlayerProfile } from '../../types';
import {
  NONE,
  T,
  bodyLook,
  botSkill,
  burst,
  collide,
  driveBody,
  hash01,
  hideSprite,
  len,
  makeBody,
  makeParticles,
  packParticles,
  pushEvent,
  stepParticles,
  writeSprite,
  type Body,
  type Particle,
} from '../fiesta-common/sim';

export const DURATION = 60;
export const R0 = 44;
const RMIN = 17;
const CX = 50;
const CY = 50;
export const PARTICLES = 24;
/** Slots: 0 island, 1-4 rings, 5-8 critters, 9.. particles. */
export const SLOT = { island: 0, rings: 1, critters: 5, particles: 9 } as const;
export const SLOTS = SLOT.particles + PARTICLES;

export interface EmpState {
  seed: number;
  tick: number;
  time: number;
  r: number;
  bodies: Body[];
  alive: boolean[];
  /** Time of elimination (-1 alive). */
  outAt: number[];
  /** Falling animation timer. */
  fall: number[];
  particles: Particle[];
  events: ArenaEvent[];
  over: boolean;
}

export function init(players: PlayerProfile[], seed: number, _opts: RealtimeOptions): EmpState {
  const n = players.length;
  const bodies = Array.from({ length: n }, (_, i) => {
    const a = (i / n) * Math.PI * 2 + Math.PI / 4 + (hash01(seed, 99) - 0.5) * 0.8;
    return makeBody(CX + Math.cos(a) * 24, CY + Math.sin(a) * 24, 4.2);
  });
  return {
    seed,
    tick: 0,
    time: 0,
    r: R0,
    bodies,
    alive: bodies.map(() => true),
    outAt: bodies.map(() => -1),
    fall: bodies.map(() => 0),
    particles: makeParticles(PARTICLES),
    events: [],
    over: false,
  };
}

export function radiusAt(t: number) {
  if (t < 8) return R0;
  return Math.max(RMIN, R0 - ((t - 8) / (DURATION - 18)) * (R0 - RMIN));
}

export function step(s: EmpState, inputs: PlayerInput[], dt: number): EmpState {
  if (s.over) {
    // let the last splash finish before the host ends the round
    for (let i = 0; i < s.fall.length; i++) s.fall[i] = Math.max(0, s.fall[i] - dt);
    stepParticles(s.particles, dt);
    return s;
  }
  s.tick++;
  s.time += dt;
  s.r = radiusAt(s.time);
  const n = s.bodies.length;
  for (let i = 0; i < n; i++) {
    const b = s.bodies[i];
    if (!s.alive[i]) {
      s.fall[i] = Math.max(0, s.fall[i] - dt);
      b.x += b.vx * dt * 0.5;
      b.y += b.vy * dt * 0.5;
      continue;
    }
    if (driveBody(b, inputs[i] ?? NONE, dt, { accel: 170, maxSpeed: 30, friction: 3.2, dashSpeed: 72, cooldown: 1 })) {
      burst(s.particles, b.x, b.y, 4, T.cream, s.tick * 4 + i, 20);
    }
  }
  for (let i = 0; i < n; i++) {
    for (let j = i + 1; j < n; j++) {
      if (!s.alive[i] || !s.alive[j]) continue;
      const hit = collide(s.bodies[i], s.bodies[j], 1.4);
      if (hit > 8) {
        const a = s.bodies[i];
        const c = s.bodies[j];
        burst(s.particles, (a.x + c.x) / 2, (a.y + c.y) / 2, hit > 40 ? 8 : 4, T.sunshine, s.tick * 7 + i * 3 + j, 30);
        pushEvent(s.events, { type: hit > 40 ? 'shake' : 'bump', player: i });
      }
    }
  }
  for (let i = 0; i < n; i++) {
    if (!s.alive[i]) continue;
    const b = s.bodies[i];
    if (len(b.x - CX, b.y - CY) > s.r + b.r * 0.2) {
      s.alive[i] = false;
      s.outAt[i] = s.time;
      s.fall[i] = 0.7;
      burst(s.particles, b.x, b.y, 10, T.cream, s.tick * 11 + i, 35);
      pushEvent(s.events, { type: 'out', player: i });
    }
  }
  stepParticles(s.particles, dt);
  const left = s.alive.filter(Boolean).length;
  if (left <= 1 || s.time >= DURATION) s.over = true;
  return s;
}

export function isOver(s: EmpState) {
  return s.over && s.fall.every((f) => f <= 0.3);
}

export function ranking(s: EmpState): number[] {
  const idx = s.bodies.map((_, i) => i);
  const d = (i: number) => len(s.bodies[i].x - CX, s.bodies[i].y - CY);
  return idx.sort((a, b) => {
    if (s.alive[a] !== s.alive[b]) return s.alive[a] ? -1 : 1;
    if (s.alive[a]) return d(a) - d(b) || a - b;
    return s.outAt[b] - s.outAt[a] || a - b;
  });
}

export function hud(s: EmpState): ArenaHud {
  return { scores: s.alive.map((a) => (a ? '💪' : '💦')), timeLeft: Math.max(0, DURATION - s.time) };
}

export function drainEvents(s: EmpState): ArenaEvent[] {
  if (!s.events.length) return s.events;
  const e = s.events;
  s.events = [];
  return e;
}

export function pack(s: EmpState, out: number[]) {
  writeSprite(out, SLOT.island, CX, CY, s.r / R0);
  s.bodies.forEach((b, i) => {
    if (s.alive[i]) {
      const look = bodyLook(b);
      writeSprite(out, SLOT.critters + i, b.x, b.y, look.s, look.rot);
      if (b.cd <= 0) writeSprite(out, SLOT.rings + i, b.x, b.y, 1);
      else hideSprite(out, SLOT.rings + i);
    } else {
      hideSprite(out, SLOT.rings + i);
      if (s.fall[i] > 0) writeSprite(out, SLOT.critters + i, b.x, b.y, Math.max(0.05, s.fall[i] / 0.7), (0.7 - s.fall[i]) * 8);
      else hideSprite(out, SLOT.critters + i);
    }
  });
  packParticles(s.particles, out, SLOT.particles);
}

export function bot(s: EmpState, i: number, d: Difficulty): PlayerInput {
  if (!s.alive[i]) return NONE;
  const k = botSkill(d);
  const me = s.bodies[i];
  const dc = len(me.x - CX, me.y - CY);
  // Safety first: back off the edge (all levels; fácil is just slower).
  if (dc > s.r - 7) {
    const v = { x: (CX - me.x) / (dc || 1), y: (CY - me.y) / (dc || 1) };
    return { x: v.x * k.speed, y: v.y * k.speed, action: false };
  }
  // Pick the opponent closest to the edge that is near me.
  let target = -1;
  let best = Infinity;
  for (let j = 0; j < s.bodies.length; j++) {
    if (j === i || !s.alive[j]) continue;
    const o = s.bodies[j];
    const score = len(o.x - me.x, o.y - me.y) - len(o.x - CX, o.y - CY) * 0.6;
    if (score < best) {
      best = score;
      target = j;
    }
  }
  if (target < 0) return NONE;
  const o = s.bodies[target];
  const bucket = Math.floor(s.tick / Math.max(1, k.react * 60)) + (s.seed % 9973);
  const nx = (hash01(bucket, i * 17 + 1) - 0.5) * 2 * k.aim;
  const ny = (hash01(bucket, i * 17 + 2) - 0.5) * 2 * k.aim;
  // Aim slightly behind the target (so the push goes outward).
  const od = len(o.x - CX, o.y - CY) || 1;
  const tx = o.x - ((o.x - CX) / od) * 3 + nx;
  const ty = o.y - ((o.y - CY) / od) * 3 + ny;
  const dx = tx - me.x;
  const dy = ty - me.y;
  const dist = len(dx, dy) || 1;
  let x = (dx / dist) * k.speed;
  let y = (dy / dist) * k.speed;
  // Don't dash if the dash line would carry me off the island.
  const landX = me.x + (dx / dist) * 16;
  const landY = me.y + (dy / dist) * 16;
  const safe = len(landX - CX, landY - CY) < s.r - 4;
  const wantDash = dist < 15 && safe && hash01(Math.floor(s.tick / 20) + (s.seed % 7919), i * 31 + 5) < k.dash;
  const action = wantDash && s.tick % 20 < 10;
  if (d === 'facil' && dist < 9) {
    // Fácil hesitates near others.
    x *= 0.4;
    y *= 0.4;
  }
  return { x, y, action };
}
