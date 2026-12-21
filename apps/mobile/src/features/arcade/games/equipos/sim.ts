/**
 * "Equipos del bambú": 2 vs 2. Grab bamboo shoots in the middle, carry them (up to 3) to your
 * team's base and score. Dash into a rival to make them drop what they carry.
 * Teams: players 0 and 2 (left base) vs players 1 and 3 (right base).
 * Pure deterministic fixed-step simulation.
 */
import type { ArenaEvent, ArenaHud, PlayerInput, RealtimeOptions } from '../../engine/arena';
import { rand } from '../../rng';
import type { Difficulty, PlayerProfile } from '../../types';
import {
  NONE,
  T,
  bodyLook,
  botSkill,
  burst,
  clamp,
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

export const DURATION = 90;
/** Extra time when the teams are tied: the next point wins. */
export const OVERTIME = 30;
export const GOAL = 15;
export const SHOOTS = 9;
/** The last item slot is the golden shoot. */
export const GOLD = SHOOTS - 1;
export const MAX_CARRY = 3;
export const BASE_W = 14;
export const PARTICLES = 20;
/** Slots: items, dash rings, critters, carried pips (3 per player), stun stars, particles. */
export const SLOT = { items: 0, rings: SHOOTS, critters: SHOOTS + 4, pips: SHOOTS + 8, stars: SHOOTS + 8 + 4 * MAX_CARRY, particles: SHOOTS + 12 + 4 * MAX_CARRY } as const;
export const SLOTS = SLOT.particles + PARTICLES;

export const teamOf = (player: number) => player % 2;
const homeX = (team: number) => (team === 0 ? BASE_W / 2 : 100 - BASE_W / 2);
const inBase = (team: number, x: number) => (team === 0 ? x < BASE_W : x > 100 - BASE_W);

export interface Shoot {
  on: boolean;
  x: number;
  y: number;
  /** Seconds until it can be picked up (just dropped / just sprouted). */
  wait: number;
}

export interface TeamState {
  seed: number;
  tick: number;
  time: number;
  bodies: Body[];
  carry: number[];
  stun: number[];
  /** A dash can knock only once. */
  hit: boolean[];
  items: Shoot[];
  next: number;
  nextGold: number;
  score: [number, number];
  particles: Particle[];
  events: ArenaEvent[];
}

export function init(players: PlayerProfile[], seed: number, _opts: RealtimeOptions): TeamState {
  const pos = [
    [8, 35],
    [92, 35],
    [8, 65],
    [92, 65],
  ];
  const bodies = players.map((_, i) => makeBody(pos[i % 4][0], pos[i % 4][1], 4));
  return {
    seed,
    tick: 0,
    time: 0,
    bodies,
    carry: bodies.map(() => 0),
    stun: bodies.map(() => 0),
    hit: bodies.map(() => false),
    items: Array.from({ length: SHOOTS }, () => ({ on: false, x: 0, y: 0, wait: 0 })),
    next: 0.3,
    nextGold: 12,
    score: [0, 0],
    particles: makeParticles(PARTICLES),
    events: [],
  };
}

function rnd(s: TeamState): number {
  const [f, n] = rand(s.seed);
  s.seed = n;
  return f;
}

function sprout(s: TeamState, x?: number, y?: number, wait = 0.25): boolean {
  for (let i = 0; i < GOLD; i++) {
    const it = s.items[i];
    if (it.on) continue;
    it.on = true;
    it.x = x ?? 32 + rnd(s) * 36;
    it.y = y ?? 10 + rnd(s) * 80;
    it.wait = wait;
    return true;
  }
  return false;
}

const onField = (s: TeamState) => s.items.reduce((n, it, i) => n + (it.on && i < GOLD ? 1 : 0), 0);

export function isOver(s: TeamState) {
  if (s.score[0] >= GOAL || s.score[1] >= GOAL) return true;
  if (s.time >= DURATION + OVERTIME) return true;
  return s.time >= DURATION && s.score[0] !== s.score[1];
}

export function step(s: TeamState, inputs: PlayerInput[], dt: number): TeamState {
  if (isOver(s)) return s;
  s.tick++;
  s.time += dt;
  const n = s.bodies.length;

  // sprouts
  s.next -= dt;
  s.nextGold -= dt;
  if (s.next <= 0) {
    if (onField(s) < 5) sprout(s);
    s.next = 1.3 + rnd(s) * 1.1;
  }
  if (s.nextGold <= 0) {
    const g = s.items[GOLD];
    if (!g.on) {
      g.on = true;
      g.x = 44 + rnd(s) * 12;
      g.y = 20 + rnd(s) * 60;
      g.wait = 0.6;
      burst(s.particles, g.x, g.y, 6, T.sunshine, s.tick, 26);
    }
    s.nextGold = 13 + rnd(s) * 6;
  }

  // players
  for (let i = 0; i < n; i++) {
    const b = s.bodies[i];
    if (s.stun[i] > 0) {
      s.stun[i] = Math.max(0, s.stun[i] - dt);
      driveBody(b, NONE, dt, { friction: 6 });
    } else if (driveBody(b, inputs[i] ?? NONE, dt, { accel: 190, maxSpeed: 33 - s.carry[i] * 3, friction: 4.5, dashSpeed: 70, cooldown: 1.1 })) {
      s.hit[i] = false;
      burst(s.particles, b.x, b.y, 3, T.cream, s.tick * 3 + i, 18);
    }
    keepInBox(b);
  }
  for (let i = 0; i < n; i++) {
    for (let j = i + 1; j < n; j++) {
      const a = s.bodies[i];
      const c = s.bodies[j];
      const aDash = a.dashT > 0 && !s.hit[i];
      const cDash = c.dashT > 0 && !s.hit[j];
      if (collide(a, c, 1.1) <= 0) continue;
      pushEvent(s.events, { type: 'bump', player: i });
      if (teamOf(i) === teamOf(j)) continue; // teammates only bump
      const hitter = aDash && !cDash ? i : cDash && !aDash ? j : -1;
      if (hitter < 0) continue;
      const victim = hitter === i ? j : i;
      s.hit[hitter] = true;
      if (s.stun[victim] > 0) continue;
      s.stun[victim] = 0.9;
      const v = s.bodies[victim];
      const drop = s.carry[victim];
      s.carry[victim] = 0;
      for (let d = 0; d < drop; d++) {
        const ang = ((d + 0.5) / drop) * Math.PI * 2 + hash01(s.tick, d) * 0.8;
        sprout(s, clamp(v.x + Math.cos(ang) * 9, BASE_W + 3, 100 - BASE_W - 3), clamp(v.y + Math.sin(ang) * 9, 6, 94), 0.5);
      }
      burst(s.particles, v.x, v.y, drop ? 8 : 4, drop ? T.lime : T.cream, s.tick * 5 + victim, 28);
      pushEvent(s.events, { type: 'bad', player: victim });
      if (drop) pushEvent(s.events, { type: 'good', player: hitter });
    }
  }

  // pick up
  for (let k = 0; k < SHOOTS; k++) {
    const it = s.items[k];
    if (!it.on) continue;
    if (it.wait > 0) {
      it.wait -= dt;
      continue;
    }
    for (let i = 0; i < n; i++) {
      const b = s.bodies[i];
      if (s.stun[i] > 0) continue;
      if (len(b.x - it.x, b.y - it.y) >= b.r + 2.6) continue;
      if (k === GOLD) {
        // the golden shoot scores right away
        s.score[teamOf(i)] += 2;
        burst(s.particles, it.x, it.y, 10, T.sunshine, s.tick * 11 + k, 34);
        pushEvent(s.events, { type: 'shake' });
      } else if (s.carry[i] < MAX_CARRY) {
        s.carry[i]++;
        burst(s.particles, it.x, it.y, 3, T.lime, s.tick * 13 + k, 22);
      } else continue;
      it.on = false;
      pushEvent(s.events, { type: 'good', player: i });
      break;
    }
  }

  // deliver at the team base
  for (let i = 0; i < n; i++) {
    if (!s.carry[i] || !inBase(teamOf(i), s.bodies[i].x)) continue;
    s.score[teamOf(i)] += s.carry[i];
    burst(s.particles, s.bodies[i].x, s.bodies[i].y, 4 + s.carry[i] * 2, teamOf(i) === 0 ? T.sunshine : T.p1, s.tick * 17 + i, 30);
    if (s.carry[i] >= MAX_CARRY) pushEvent(s.events, { type: 'shake' });
    s.carry[i] = 0;
    pushEvent(s.events, { type: 'good', player: i });
  }
  stepParticles(s.particles, dt);
  return s;
}

export function ranking(s: TeamState): number[] {
  return s.bodies.map((_, i) => i).sort((a, b) => s.score[teamOf(b)] - s.score[teamOf(a)] || a - b);
}

export function hud(s: TeamState): ArenaHud {
  return {
    scores: s.bodies.map((_, i) => `🎋${s.score[teamOf(i)]}`),
    timeLeft: Math.max(0, DURATION - s.time),
    // a fresh array every time: the state array is mutated in place and the Scene memoizes by reference
    extra: { team: [s.score[0], s.score[1]], goal: GOAL, overtime: s.time >= DURATION },
  };
}

export function drainEvents(s: TeamState): ArenaEvent[] {
  if (!s.events.length) return s.events;
  const e = s.events;
  s.events = [];
  return e;
}

export function pack(s: TeamState, out: number[]) {
  s.items.forEach((it, k) => {
    if (!it.on) return hideSprite(out, SLOT.items + k);
    const pulse = 1 + Math.sin(s.time * 5 + k) * 0.08;
    writeSprite(out, SLOT.items + k, it.x, it.y, (it.wait > 0 ? 0.6 : 1) * pulse * (k === GOLD ? 1.25 : 1), k === GOLD ? Math.sin(s.time * 3) * 0.3 : Math.sin(s.time * 2 + k) * 0.15);
  });
  s.bodies.forEach((b, i) => {
    const look = bodyLook(b);
    const stunned = s.stun[i] > 0;
    writeSprite(out, SLOT.critters + i, b.x, b.y, look.s, stunned ? s.time * 10 : look.rot);
    if (b.cd <= 0 && !stunned) writeSprite(out, SLOT.rings + i, b.x, b.y, 1);
    else hideSprite(out, SLOT.rings + i);
    if (stunned) writeSprite(out, SLOT.stars + i, b.x, b.y - 6, 1, s.time * 5);
    else hideSprite(out, SLOT.stars + i);
    for (let k = 0; k < MAX_CARRY; k++) {
      if (k < s.carry[i]) writeSprite(out, SLOT.pips + i * MAX_CARRY + k, b.x + (k - (s.carry[i] - 1) / 2) * 3, b.y - 6.4 - Math.abs(Math.sin(s.time * 6 + k)) * 0.6, 1);
      else hideSprite(out, SLOT.pips + i * MAX_CARRY + k);
    }
  });
  packParticles(s.particles, out, SLOT.particles);
}

export function bot(s: TeamState, i: number, d: Difficulty): PlayerInput {
  if (s.stun[i] > 0) return NONE;
  const k = botSkill(d);
  const me = s.bodies[i];
  const team = teamOf(i);
  const go = (tx: number, ty: number, action = false): PlayerInput => {
    const dx = tx - me.x;
    const dy = ty - me.y;
    const dist = len(dx, dy);
    if (dist < 1) return NONE;
    return { x: (dx / dist) * k.speed, y: (dy / dist) * k.speed, action };
  };
  // knock a loaded rival that is close
  if (k.dash > 0.2 && me.cd <= 0) {
    for (let j = 0; j < s.bodies.length; j++) {
      if (teamOf(j) === team || s.carry[j] < 1 || s.stun[j] > 0) continue;
      const o = s.bodies[j];
      if (len(o.x - me.x, o.y - me.y) < 14 && hash01(Math.floor(s.tick / 30), i * 7 + j) < k.dash) return go(o.x, o.y, s.tick % 16 < 8);
    }
  }
  // nearest shoot (gold counts double)
  let best = -1;
  let tx = 50;
  let ty = 30 + (i % 4) * 12;
  let near = 999;
  s.items.forEach((it, idx) => {
    if (!it.on) return;
    const dist = len(it.x - me.x, it.y - me.y) + 4;
    const v = (idx === GOLD ? 2 : 1) / dist;
    if (v > best) {
      best = v;
      tx = it.x;
      ty = it.y;
      near = dist;
    }
  });
  const late = s.time > DURATION - 8;
  if (s.carry[i] >= MAX_CARRY || (s.carry[i] >= 2 && near > 14) || (s.carry[i] >= 1 && (near > 34 || late))) return go(homeX(team), clamp(me.y, 10, 90));
  const bucket = Math.floor(s.tick / Math.max(1, k.react * 60));
  return go(tx + (hash01(bucket, i * 13 + 1) - 0.5) * k.aim, ty + (hash01(bucket, i * 13 + 2) - 0.5) * k.aim);
}
