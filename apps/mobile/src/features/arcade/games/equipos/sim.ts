/**
 * "Equipos del bambú": team brawl for 4, 6 or 8 critters (2v2, 3v3, 4v4 or three teams of 2).
 * Grab bamboo shoots in the middle, carry them (up to 3) to your team's base and score.
 * Dash into a rival to make them drop what they carry.
 * Bases: team 0 left strip, team 1 right strip, team 2 (three-team mode) bottom strip.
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
export const MAX_PLAYERS = 8;
export const SHOOTS = 16;
/** The last item slot is the golden shoot. */
export const GOLD = SHOOTS - 1;
export const MAX_CARRY = 3;
export const BASE_W = 14;
export const PARTICLES = 24;
/** Slots (sized for 8 critters): items, dash rings, critters, carried pips (3 per player), stun stars, particles. */
export const SLOT = {
  items: 0,
  rings: SHOOTS,
  critters: SHOOTS + MAX_PLAYERS,
  pips: SHOOTS + MAX_PLAYERS * 2,
  stars: SHOOTS + MAX_PLAYERS * 2 + MAX_PLAYERS * MAX_CARRY,
  particles: SHOOTS + MAX_PLAYERS * 3 + MAX_PLAYERS * MAX_CARRY,
} as const;
export const SLOTS = SLOT.particles + PARTICLES;

export type TeamSize = '2' | '3' | '4' | '3x2';
export type TeamMix = 'juntos' | 'mezclados';

/**
 * Seats and the team of each seat. Humans always take the first seats.
 * - mezclados: seats alternate teams (0, 1, 0, 1…), so friends end up as rivals.
 * - juntos: every human in team 0, bots fill the rest ("Juntos contra Pandi"). If the humans don't
 *   fit in one team the teams grow (2 teams) or it falls back to mezclados (3 teams; more than 6 kids → 4v4).
 */
export function arrange(humans: number, size: TeamSize = '2', mix: TeamMix = 'mezclados'): { seats: number; teams: number[] } {
  const h = Math.max(1, Math.min(MAX_PLAYERS, Math.floor(humans) || 1));
  if (size === '3x2' && h <= 6) {
    const together = mix === 'juntos' && h <= 2;
    return { seats: 6, teams: together ? [0, 0, 1, 2, 1, 2] : [0, 1, 2, 0, 1, 2] };
  }
  let per = size === '3x2' ? 4 : Number(size) || 2;
  if (mix === 'juntos') per = Math.max(per, Math.min(4, h));
  per = Math.max(per, Math.ceil(h / 2));
  per = Math.max(2, Math.min(4, per));
  const seats = per * 2;
  if (mix === 'juntos' && h <= per) return { seats, teams: Array.from({ length: seats }, (_, i) => (i < per ? 0 : 1)) };
  return { seats, teams: Array.from({ length: seats }, (_, i) => i % 2) };
}

/** Points to win: more critters, more bamboo. */
export const goalFor = (players: number, teams: number) => (teams === 3 ? 15 : players >= 8 ? 24 : players >= 6 ? 20 : 15);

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
  /** Team of each seat. */
  team: number[];
  /** Number of teams (2 or 3). */
  teams: number;
  goal: number;
  bodies: Body[];
  carry: number[];
  stun: number[];
  /** A dash can knock only once. */
  hit: boolean[];
  items: Shoot[];
  next: number;
  nextGold: number;
  score: number[];
  particles: Particle[];
  events: ArenaEvent[];
}

const inBase = (team: number, x: number, y: number) => (team === 0 ? x < BASE_W : team === 1 ? x > 100 - BASE_W : y > 100 - BASE_W && x > BASE_W && x < 100 - BASE_W);
/** Closest point of the team base. */
const home = (team: number, x: number, y: number): [number, number] =>
  team === 0 ? [BASE_W / 2, clamp(y, 10, 90)] : team === 1 ? [100 - BASE_W / 2, clamp(y, 10, 90)] : [clamp(x, BASE_W + 6, 100 - BASE_W - 6), 100 - BASE_W / 2];

function validTeams(t: unknown, n: number): number[] | null {
  if (!Array.isArray(t) || t.length !== n) return null;
  if (!t.every((v) => v === 0 || v === 1 || v === 2)) return null;
  const count = Math.max(...(t as number[])) + 1;
  for (let k = 0; k < count; k++) if (!t.includes(k)) return null;
  return count >= 2 ? (t as number[]) : null;
}

export function init(players: PlayerProfile[], seed: number, opts: RealtimeOptions): TeamState {
  const n = Math.min(MAX_PLAYERS, players.length);
  const team = validTeams(opts?.teams, n) ?? Array.from({ length: n }, (_, i) => i % 2);
  const teams = Math.max(...team) + 1;
  const mates = (t: number) => team.filter((x) => x === t).length;
  const seen = [0, 0, 0];
  const bodies = team.map((t) => {
    const k = seen[t]++;
    const along = ((k + 1) / (mates(t) + 1)) * 100;
    return t === 0 ? makeBody(8, along, 4) : t === 1 ? makeBody(92, along, 4) : makeBody(20 + along * 0.6, 92, 4);
  });
  return {
    seed,
    tick: 0,
    time: 0,
    team,
    teams,
    goal: goalFor(n, teams),
    bodies,
    carry: bodies.map(() => 0),
    stun: bodies.map(() => 0),
    hit: bodies.map(() => false),
    items: Array.from({ length: SHOOTS }, () => ({ on: false, x: 0, y: 0, wait: 0 })),
    next: 0.3,
    nextGold: 12,
    score: Array.from({ length: teams }, () => 0),
    particles: makeParticles(PARTICLES),
    events: [],
  };
}

function rnd(s: TeamState): number {
  const [f, n] = rand(s.seed);
  s.seed = n;
  return f;
}

/** Bottom of the sprouting area (three teams: keep clear of the bottom base). */
const fieldBottom = (s: TeamState) => (s.teams === 3 ? 100 - BASE_W - 6 : 94);

function sprout(s: TeamState, x?: number, y?: number, wait = 0.25): boolean {
  for (let i = 0; i < GOLD; i++) {
    const it = s.items[i];
    if (it.on) continue;
    it.on = true;
    it.x = x ?? 32 + rnd(s) * 36;
    it.y = y ?? 10 + rnd(s) * (fieldBottom(s) - 14);
    it.wait = wait;
    return true;
  }
  return false;
}

const onField = (s: TeamState) => s.items.reduce((n, it, i) => n + (it.on && i < GOLD ? 1 : 0), 0);

/** True when exactly one team has the top score. */
function hasLeader(s: TeamState) {
  const top = Math.max(...s.score);
  return s.score.filter((v) => v === top).length === 1;
}

export function isOver(s: TeamState) {
  if (s.score.some((v) => v >= s.goal)) return true;
  if (s.time >= DURATION + OVERTIME) return true;
  return s.time >= DURATION && hasLeader(s);
}

export function step(s: TeamState, inputs: PlayerInput[], dt: number): TeamState {
  if (isOver(s)) return s;
  s.tick++;
  s.time += dt;
  const n = s.bodies.length;
  const crowd = n / 4; // 1 (4 critters) … 2 (8 critters)

  // sprouts
  s.next -= dt;
  s.nextGold -= dt;
  if (s.next <= 0) {
    if (onField(s) < Math.round(5 * crowd)) sprout(s);
    s.next = (1.3 + rnd(s) * 1.1) / crowd;
  }
  if (s.nextGold <= 0) {
    const g = s.items[GOLD];
    if (!g.on) {
      g.on = true;
      g.x = 44 + rnd(s) * 12;
      g.y = 20 + rnd(s) * (fieldBottom(s) - 34);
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
      if (s.team[i] === s.team[j]) continue; // teammates only bump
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
        sprout(s, clamp(v.x + Math.cos(ang) * 9, BASE_W + 3, 100 - BASE_W - 3), clamp(v.y + Math.sin(ang) * 9, 6, fieldBottom(s)), 0.5);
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
        s.score[s.team[i]] += 2;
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
    const t = s.team[i];
    if (!s.carry[i] || !inBase(t, s.bodies[i].x, s.bodies[i].y)) continue;
    s.score[t] += s.carry[i];
    burst(s.particles, s.bodies[i].x, s.bodies[i].y, 4 + s.carry[i] * 2, t === 0 ? T.sunshine : t === 1 ? T.p1 : T.p2, s.tick * 17 + i, 30);
    if (s.carry[i] >= MAX_CARRY) pushEvent(s.events, { type: 'shake' });
    s.carry[i] = 0;
    pushEvent(s.events, { type: 'good', player: i });
  }
  stepParticles(s.particles, dt);
  return s;
}

/** Seats from the winning team down (teammates stay together). */
export function ranking(s: TeamState): number[] {
  return s.bodies.map((_, i) => i).sort((a, b) => s.score[s.team[b]] - s.score[s.team[a]] || s.team[a] - s.team[b] || a - b);
}

export function hud(s: TeamState): ArenaHud {
  return {
    scores: s.bodies.map((_, i) => `🎋${s.score[s.team[i]]}`),
    timeLeft: Math.max(0, DURATION - s.time),
    // a fresh array every time: the state array is mutated in place and the Scene memoizes by reference
    extra: { team: [...s.score], goal: s.goal, overtime: s.time >= DURATION },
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
  const team = s.team[i];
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
      if (s.team[j] === team || s.carry[j] < 1 || s.stun[j] > 0) continue;
      const o = s.bodies[j];
      if (len(o.x - me.x, o.y - me.y) < 14 && hash01(Math.floor(s.tick / 30), i * 7 + j) < k.dash) return go(o.x, o.y, s.tick % 16 < 8);
    }
  }
  // nearest shoot (gold counts double); teammates spread out a little so they don't chase the same one
  let best = -1;
  let tx = 50;
  let ty = 20 + ((i * 37) % 60);
  let near = 999;
  s.items.forEach((it, idx) => {
    if (!it.on) return;
    const dist = len(it.x - me.x, it.y - me.y) + 4;
    const v = ((idx === GOLD ? 2 : 1) * (0.8 + hash01(idx, i) * 0.4)) / dist;
    if (v > best) {
      best = v;
      tx = it.x;
      ty = it.y;
      near = dist;
    }
  });
  const late = s.time > DURATION - 8;
  if (s.carry[i] >= MAX_CARRY || (s.carry[i] >= 2 && near > 14) || (s.carry[i] >= 1 && (near > 34 || late))) {
    const [hx, hy] = home(team, me.x, me.y);
    return go(hx, hy);
  }
  const bucket = Math.floor(s.tick / Math.max(1, k.react * 60));
  return go(tx + (hash01(bucket, i * 13 + 1) - 0.5) * k.aim, ty + (hash01(bucket, i * 13 + 2) - 0.5) * k.aim);
}
