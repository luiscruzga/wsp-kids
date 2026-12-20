/**
 * "Pinta el piso": paint the most tiles in your color. Dash paints a splash.
 * Pure deterministic fixed-step simulation.
 */
import type { ArenaEvent, ArenaHud, PlayerInput, RealtimeOptions } from '../../engine/arena';
import type { Difficulty, PlayerProfile } from '../../types';
import {
  NONE,
  bodyLook,
  botSkill,
  burst,
  collide,
  driveBody,
  hash01,
  hideSprite,
  keepInBox,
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

export const DURATION = 50;
export const GRID = 10;
export const CELL = 100 / GRID;
export const PARTICLES = 24;
/** Slots: rings 0-3, critters 4-7, particles 8.. */
export const SLOT = { rings: 0, critters: 4, particles: 8 } as const;
export const SLOTS = SLOT.particles + PARTICLES;

export interface PaintState {
  seed: number;
  tick: number;
  time: number;
  bodies: Body[];
  /** Owner per tile (-1 empty), row-major. */
  tiles: number[];
  particles: Particle[];
  events: ArenaEvent[];
}

export function init(players: PlayerProfile[], seed: number, _opts: RealtimeOptions): PaintState {
  const pos = [
    [15, 85],
    [85, 85],
    [15, 15],
    [85, 15],
  ];
  const bodies = players.map((_, i) => makeBody(pos[i % 4][0], pos[i % 4][1], 4));
  return { seed, tick: 0, time: 0, bodies, tiles: new Array(GRID * GRID).fill(-1), particles: makeParticles(PARTICLES), events: [] };
}

const tileAt = (x: number, y: number) => {
  const c = Math.floor(x / CELL);
  const r = Math.floor(y / CELL);
  return c < 0 || r < 0 || c >= GRID || r >= GRID ? -1 : r * GRID + c;
};

function paint(s: PaintState, i: number, t: number) {
  if (t < 0) return false;
  if (s.tiles[t] === i) return false;
  s.tiles[t] = i;
  return true;
}

export function step(s: PaintState, inputs: PlayerInput[], dt: number): PaintState {
  if (s.time >= DURATION) return s;
  s.tick++;
  s.time += dt;
  const n = s.bodies.length;
  for (let i = 0; i < n; i++) {
    const b = s.bodies[i];
    if (driveBody(b, inputs[i] ?? NONE, dt, { accel: 200, maxSpeed: 30, friction: 5, dashSpeed: 72, cooldown: 1.2 })) {
      // splash: paint a plus around the critter
      const c = Math.floor(b.x / CELL);
      const r = Math.floor(b.y / CELL);
      for (const [dc, dr] of [
        [0, 0],
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
      ]) {
        const cc = c + dc;
        const rr = r + dr;
        if (cc >= 0 && rr >= 0 && cc < GRID && rr < GRID) paint(s, i, rr * GRID + cc);
      }
      burst(s.particles, b.x, b.y, 8, i, s.tick * 3 + i, 35);
      pushEvent(s.events, { type: 'good', player: i });
    }
    keepInBox(b);
    paint(s, i, tileAt(b.x, b.y));
  }
  for (let i = 0; i < n; i++)
    for (let j = i + 1; j < n; j++) {
      const hit = collide(s.bodies[i], s.bodies[j], 1.2);
      if (hit > 10) {
        burst(s.particles, (s.bodies[i].x + s.bodies[j].x) / 2, (s.bodies[i].y + s.bodies[j].y) / 2, 5, 4, s.tick * 7 + i + j, 25);
        pushEvent(s.events, { type: hit > 40 ? 'shake' : 'bump', player: i });
      }
    }
  stepParticles(s.particles, dt);
  return s;
}

export function counts(s: PaintState): number[] {
  const c = s.bodies.map(() => 0);
  for (const t of s.tiles) if (t >= 0 && t < c.length) c[t]++;
  return c;
}

export function isOver(s: PaintState) {
  return s.time >= DURATION;
}

export function ranking(s: PaintState): number[] {
  const c = counts(s);
  return c.map((_, i) => i).sort((a, b) => c[b] - c[a] || a - b);
}

export function hud(s: PaintState): ArenaHud {
  return { scores: counts(s), timeLeft: Math.max(0, DURATION - s.time), extra: s.tiles.map((t) => (t < 0 ? '.' : String(t))).join('') };
}

export function drainEvents(s: PaintState): ArenaEvent[] {
  if (!s.events.length) return s.events;
  const e = s.events;
  s.events = [];
  return e;
}

export function pack(s: PaintState, out: number[]) {
  s.bodies.forEach((b, i) => {
    const look = bodyLook(b);
    const sp = len(b.vx, b.vy);
    writeSprite(out, SLOT.critters + i, b.x, b.y, look.s, look.rot + Math.sin(s.time * 18) * Math.min(0.15, sp / 200));
    if (b.cd <= 0) writeSprite(out, SLOT.rings + i, b.x, b.y, 1);
    else hideSprite(out, SLOT.rings + i);
  });
  packParticles(s.particles, out, SLOT.particles);
}

export function bot(s: PaintState, i: number, d: Difficulty): PlayerInput {
  const k = botSkill(d);
  const me = s.bodies[i];
  const bucket = Math.floor(s.tick / Math.max(6, k.react * 90)) + (s.seed % 9973);
  // Score candidate tiles: not mine, close, prefer stealing from the leader.
  const c = counts(s);
  let leader = -1;
  c.forEach((v, j) => {
    if (j !== i && (leader < 0 || v > c[leader])) leader = j;
  });
  let best = -Infinity;
  let tx = 50;
  let ty = 50;
  for (let t = 0; t < s.tiles.length; t++) {
    const owner = s.tiles[t];
    if (owner === i) continue;
    const x = (t % GRID) * CELL + CELL / 2;
    const y = Math.floor(t / GRID) * CELL + CELL / 2;
    const dist = len(x - me.x, y - me.y);
    const value = (owner === -1 ? 1 : owner === leader ? 1.3 : 1.1) * 30 - dist + hash01(bucket * 131 + t, i) * k.aim * 2;
    if (value > best) {
      best = value;
      tx = x;
      ty = y;
    }
  }
  const dx = tx - me.x;
  const dy = ty - me.y;
  const dist = len(dx, dy) || 1;
  const action = dist > 12 && hash01(Math.floor(s.tick / 25) + (s.seed % 7919), i * 29) < k.dash && s.tick % 25 < 8;
  return { x: (dx / dist) * k.speed, y: (dy / dist) * k.speed, action };
}
