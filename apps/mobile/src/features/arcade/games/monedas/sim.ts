/**
 * "Lluvia de monedas": grab falling coins and gems, dodge rocks, dash to steal coins.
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

export const DURATION = 60;
export const COINS = 12;
export const ROCKS = 4;
export const GEMS = 2;
export const ITEMS = COINS + ROCKS + GEMS;
export const PARTICLES = 20;
/** Slots: shadows, rings, critters, items, stun stars, particles. */
export const SLOT = { shadows: 0, rings: ITEMS, critters: ITEMS + 4, items: ITEMS + 8, stars: ITEMS * 2 + 8, particles: ITEMS * 2 + 12 } as const;
export const SLOTS = SLOT.particles + PARTICLES;

/** kind by index: 0 coin, 1 rock, 2 gem. */
export const kindOf = (i: number) => (i < COINS ? 0 : i < COINS + ROCKS ? 1 : 2);
const LIFE = 5; // seconds a landed coin stays

export interface Item {
  on: boolean;
  x: number;
  y: number;
  /** Height above the floor (falls to 0). */
  z: number;
  vz: number;
  /** Seconds left on the floor. */
  life: number;
}

export interface CoinState {
  seed: number;
  tick: number;
  time: number;
  bodies: Body[];
  coins: number[];
  stun: number[];
  /** A dash can steal only once. */
  stole: boolean[];
  items: Item[];
  nextCoin: number;
  nextRock: number;
  nextGem: number;
  particles: Particle[];
  events: ArenaEvent[];
}

export function init(players: PlayerProfile[], seed: number, _opts: RealtimeOptions): CoinState {
  const pos = [
    [25, 75],
    [75, 75],
    [25, 25],
    [75, 25],
  ];
  const bodies = players.map((_, i) => makeBody(pos[i % 4][0], pos[i % 4][1], 4));
  return {
    seed,
    tick: 0,
    time: 0,
    bodies,
    coins: bodies.map(() => 0),
    stun: bodies.map(() => 0),
    stole: bodies.map(() => false),
    items: Array.from({ length: ITEMS }, () => ({ on: false, x: 0, y: 0, z: 0, vz: 0, life: 0 })),
    nextCoin: 0.4,
    nextRock: 3,
    nextGem: 9,
    particles: makeParticles(PARTICLES),
    events: [],
  };
}

function rnd(s: CoinState): number {
  const [f, n] = rand(s.seed);
  s.seed = n;
  return f;
}

function spawn(s: CoinState, kind: number, x?: number, y?: number, z = 60): boolean {
  const from = kind === 0 ? 0 : kind === 1 ? COINS : COINS + ROCKS;
  const to = kind === 0 ? COINS : kind === 1 ? COINS + ROCKS : ITEMS;
  for (let i = from; i < to; i++) {
    const it = s.items[i];
    if (it.on) continue;
    it.on = true;
    it.x = x ?? 8 + rnd(s) * 84;
    it.y = y ?? 8 + rnd(s) * 84;
    it.z = z;
    it.vz = 0;
    it.life = LIFE;
    return true;
  }
  return false;
}

export function step(s: CoinState, inputs: PlayerInput[], dt: number): CoinState {
  if (s.time >= DURATION) return s;
  s.tick++;
  s.time += dt;
  const n = s.bodies.length;
  const rush = s.time / DURATION; // 0..1, more rocks later

  // spawns
  s.nextCoin -= dt;
  s.nextRock -= dt;
  s.nextGem -= dt;
  if (s.nextCoin <= 0) {
    spawn(s, 0);
    s.nextCoin = 0.45 + rnd(s) * 0.35;
  }
  if (s.nextRock <= 0) {
    // rocks fall near someone so they matter
    const target = s.bodies[Math.floor(rnd(s) * n)];
    spawn(s, 1, Math.min(94, Math.max(6, target.x + (rnd(s) - 0.5) * 30)), Math.min(94, Math.max(6, target.y + (rnd(s) - 0.5) * 30)));
    s.nextRock = 2.4 - rush * 1.3 + rnd(s) * 0.8;
  }
  if (s.nextGem <= 0) {
    spawn(s, 2);
    s.nextGem = 7 + rnd(s) * 4;
  }

  // players
  for (let i = 0; i < n; i++) {
    const b = s.bodies[i];
    if (s.stun[i] > 0) {
      s.stun[i] = Math.max(0, s.stun[i] - dt);
      driveBody(b, NONE, dt, { friction: 6 });
    } else if (driveBody(b, inputs[i] ?? NONE, dt, { accel: 190, maxSpeed: 32, friction: 4.5, dashSpeed: 70, cooldown: 1 })) {
      s.stole[i] = false;
      burst(s.particles, b.x, b.y, 3, T.cream, s.tick * 3 + i, 18);
    }
    keepInBox(b);
  }
  for (let i = 0; i < n; i++) {
    for (let j = i + 1; j < n; j++) {
      const a = s.bodies[i];
      const c = s.bodies[j];
      const aDash = a.dashT > 0 && !s.stole[i];
      const cDash = c.dashT > 0 && !s.stole[j];
      const hit = collide(a, c, 1.1);
      if (hit <= 0) continue;
      pushEvent(s.events, { type: 'bump', player: i });
      // steal: the dasher takes a coin from the other
      const thief = aDash && !cDash ? i : cDash && !aDash ? j : -1;
      if (thief >= 0) {
        const victim = thief === i ? j : i;
        s.stole[thief] = true;
        const take = Math.min(2, s.coins[victim]);
        if (take > 0) {
          s.coins[victim] -= take;
          s.coins[thief] += take;
          burst(s.particles, s.bodies[victim].x, s.bodies[victim].y, 6, T.sunshine, s.tick * 5 + victim, 28);
          pushEvent(s.events, { type: 'good', player: thief });
        }
      }
    }
  }

  // items
  for (let k = 0; k < ITEMS; k++) {
    const it = s.items[k];
    if (!it.on) continue;
    const kind = kindOf(k);
    if (it.z > 0) {
      it.vz -= 140 * dt;
      it.z = Math.max(0, it.z + it.vz * dt);
      if (it.z === 0 && kind === 1) {
        // rock lands: stun + drop coins for anyone under it
        for (let i = 0; i < n; i++) {
          const b = s.bodies[i];
          if (len(b.x - it.x, b.y - it.y) < b.r + 5 && s.stun[i] <= 0) {
            s.stun[i] = 1.3;
            const drop = Math.min(3, s.coins[i]);
            s.coins[i] -= drop;
            for (let d = 0; d < drop; d++) {
              const a = ((d + 1) / (drop + 1)) * Math.PI * 2 + hash01(s.tick, d) * 0.6;
              spawn(s, 0, Math.min(94, Math.max(6, b.x + Math.cos(a) * 10)), Math.min(94, Math.max(6, b.y + Math.sin(a) * 10)), 8);
            }
            pushEvent(s.events, { type: 'bad', player: i });
          }
        }
        burst(s.particles, it.x, it.y, 8, T.ink, s.tick * 9 + k, 32);
        pushEvent(s.events, { type: 'shake' });
        it.on = false;
      }
      continue;
    }
    it.life -= dt;
    if (it.life <= 0) {
      it.on = false;
      continue;
    }
    for (let i = 0; i < n; i++) {
      const b = s.bodies[i];
      if (s.stun[i] > 0) continue;
      if (len(b.x - it.x, b.y - it.y) < b.r + 2.4) {
        s.coins[i] += kind === 2 ? 5 : 1;
        it.on = false;
        burst(s.particles, it.x, it.y, kind === 2 ? 8 : 3, kind === 2 ? T.grape : T.sunshine, s.tick * 13 + k, 24);
        pushEvent(s.events, { type: 'good', player: i });
        break;
      }
    }
  }
  stepParticles(s.particles, dt);
  return s;
}

export function isOver(s: CoinState) {
  return s.time >= DURATION;
}

export function ranking(s: CoinState): number[] {
  return s.bodies.map((_, i) => i).sort((a, b) => s.coins[b] - s.coins[a] || a - b);
}

export function hud(s: CoinState): ArenaHud {
  return { scores: s.coins.map((c) => `🪙${c}`), timeLeft: Math.max(0, DURATION - s.time) };
}

export function drainEvents(s: CoinState): ArenaEvent[] {
  if (!s.events.length) return s.events;
  const e = s.events;
  s.events = [];
  return e;
}

export function pack(s: CoinState, out: number[]) {
  s.items.forEach((it, k) => {
    if (!it.on) {
      hideSprite(out, SLOT.shadows + k);
      hideSprite(out, SLOT.items + k);
      return;
    }
    const kind = kindOf(k);
    const h = it.z / 60;
    writeSprite(out, SLOT.shadows + k, it.x, it.y, kind === 1 ? 0.5 + (1 - h) * 0.7 : 0.4 + (1 - h) * 0.6);
    const blink = it.z === 0 && it.life < 1.2 && Math.floor(it.life * 8) % 2 === 0 ? 0 : 1;
    writeSprite(out, SLOT.items + k, it.x, it.y - it.z, blink ? 1 + h * 0.3 : 0, it.z > 0 ? s.time * 6 : Math.sin(s.time * 4 + k) * 0.2);
  });
  s.bodies.forEach((b, i) => {
    const look = bodyLook(b);
    const stunned = s.stun[i] > 0;
    writeSprite(out, SLOT.critters + i, b.x, b.y, look.s, stunned ? s.time * 10 : look.rot);
    if (b.cd <= 0 && !stunned) writeSprite(out, SLOT.rings + i, b.x, b.y, 1);
    else hideSprite(out, SLOT.rings + i);
    if (stunned) writeSprite(out, SLOT.stars + i, b.x, b.y - 6, 1, s.time * 5);
    else hideSprite(out, SLOT.stars + i);
  });
  packParticles(s.particles, out, SLOT.particles);
}

export function bot(s: CoinState, i: number, d: Difficulty): PlayerInput {
  if (s.stun[i] > 0) return NONE;
  const k = botSkill(d);
  const me = s.bodies[i];
  // dodge falling rocks
  for (let r = COINS; r < COINS + ROCKS; r++) {
    const it = s.items[r];
    if (!it.on || it.z <= 0) continue;
    const dist = len(me.x - it.x, me.y - it.y);
    const careful = d === 'facil' ? 0.5 : 1;
    if (dist < 10 && it.z < 45 * careful + 10) {
      const nx = (me.x - it.x) / (dist || 1);
      const ny = (me.y - it.y) / (dist || 1);
      return { x: nx * k.speed, y: ny * k.speed, action: false };
    }
  }
  // steal from a rich neighbor
  if (k.dash > 0.3 && me.cd <= 0) {
    for (let j = 0; j < s.bodies.length; j++) {
      if (j === i || s.coins[j] < 2) continue;
      const o = s.bodies[j];
      const dist = len(o.x - me.x, o.y - me.y);
      if (dist < 13 && hash01(Math.floor(s.tick / 30), i * 7 + j) < k.dash) {
        return { x: (o.x - me.x) / dist, y: (o.y - me.y) / dist, action: s.tick % 16 < 8 };
      }
    }
  }
  // best item: value / distance
  let tx = 50;
  let ty = 50;
  let best = -1;
  s.items.forEach((it, idx) => {
    const kind = kindOf(idx);
    if (!it.on || kind === 1 || it.z > 30) return;
    const dist = len(it.x - me.x, it.y - me.y) + 4;
    const v = (kind === 2 ? 5 : 1) / dist;
    if (v > best) {
      best = v;
      tx = it.x;
      ty = it.y;
    }
  });
  const bucket = Math.floor(s.tick / Math.max(1, k.react * 60));
  tx += (hash01(bucket, i * 13 + 1) - 0.5) * k.aim;
  ty += (hash01(bucket, i * 13 + 2) - 0.5) * k.aim;
  const dx = tx - me.x;
  const dy = ty - me.y;
  const dist = len(dx, dy);
  if (dist < 1) return NONE;
  return { x: (dx / dist) * k.speed, y: (dy / dist) * k.speed, action: false };
}
