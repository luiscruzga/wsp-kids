/**
 * "Carrera Loca": 3-lane racer for 1–2 players (one road each, same seed so both roads get
 * the same obstacles). Pure fixed-step simulation. World per road: 60 × 100, origin top-left;
 * the car stays at CAR_Y and objects scroll down.
 */
import { Rng } from '../../rng';
import type { Difficulty } from '../../types';

export const RW = 60;
export const RH = 100;
export const LANES = 3;
export const LANE_W = RW / LANES;
export const CAR_Y = 84;
export const CAR_W = 11;
export const CAR_H = 16;
export const MAX_OBJ = 12;
/** Seconds for a 2-player race. */
export const MULTI_TIME = 60;

export const laneX = (lane: number) => LANE_W * lane + LANE_W / 2;

/** 0 cone (crash), 1 puddle (slip), 2 coin, 3 star (shield). */
export type ObjKind = 0 | 1 | 2 | 3;
export interface RaceObj {
  active: boolean;
  kind: ObjKind;
  lane: number;
  y: number;
}

export type RaceEventType = 'coin' | 'crash' | 'slip' | 'shield' | 'block' | 'out' | 'steer' | 'speedup';
export interface RaceEvent {
  type: RaceEventType;
  x: number;
  y: number;
  value?: number;
}

export interface Road {
  lane: number;
  /** Smoothed x of the car. */
  x: number;
  dist: number;
  lives: number;
  score: number;
  coins: number;
  invuln: number;
  slip: number;
  shield: number;
  out: boolean;
  objects: RaceObj[];
  events: RaceEvent[];
  level: number;
}

export interface RaceState {
  seed: number;
  difficulty: Difficulty;
  t: number;
  speed: number;
  /** 0 = endless (solo). */
  timeLimit: number;
  /** Distance to next spawn row. */
  nextRow: number;
  roads: Road[];
  over: boolean;
}

export const DIFF = {
  facil: { speed: 30, ramp: 0.35, max: 55, lives: 5, gap: 34, double: 0.15 },
  normal: { speed: 42, ramp: 0.6, max: 75, lives: 3, gap: 28, double: 0.35 },
  dificil: { speed: 54, ramp: 0.85, max: 95, lives: 3, gap: 23, double: 0.55 },
} as const;

function newRoad(lives: number): Road {
  return {
    lane: 1,
    x: laneX(1),
    dist: 0,
    lives,
    score: 0,
    coins: 0,
    invuln: 0,
    slip: 0,
    shield: 0,
    out: false,
    objects: Array.from({ length: MAX_OBJ }, () => ({ active: false, kind: 0 as ObjKind, lane: 0, y: 0 })),
    events: [],
    level: 1,
  };
}

export function initRace(seed: number, difficulty: Difficulty, players: number): RaceState {
  const d = DIFF[difficulty];
  return {
    seed,
    difficulty,
    t: 0,
    speed: d.speed,
    timeLimit: players > 1 ? MULTI_TIME : 0,
    nextRow: 30,
    roads: Array.from({ length: Math.max(1, Math.min(2, players)) }, () => newRoad(d.lives)),
    over: false,
  };
}

/** -1 left, +1 right. */
export function steer(s: RaceState, player: number, dir: -1 | 1): RaceState {
  const r = s.roads[player];
  if (!r || r.out || s.over) return s;
  const lane = Math.max(0, Math.min(LANES - 1, r.lane + dir));
  if (lane !== r.lane) {
    r.lane = lane;
    r.events.push({ type: 'steer', x: r.x, y: CAR_Y });
  }
  return s;
}

function spawnRow(s: RaceState, rng: Rng) {
  const d = DIFF[s.difficulty];
  const hazards = rng.next() < d.double ? 2 : 1;
  const lanes = rng.shuffle([0, 1, 2]);
  const row: { kind: ObjKind; lane: number }[] = [];
  for (let i = 0; i < hazards; i++) row.push({ kind: rng.next() < 0.72 ? 0 : 1, lane: lanes[i] });
  const free = lanes[hazards];
  const r = rng.next();
  if (r < 0.06) row.push({ kind: 3, lane: free });
  else if (r < 0.7) row.push({ kind: 2, lane: free });
  // same row on every road (fair split screen)
  for (const road of s.roads) {
    for (const it of row) {
      const slot = road.objects.find((o) => !o.active);
      if (!slot) break;
      slot.active = true;
      slot.kind = it.kind;
      slot.lane = it.lane;
      slot.y = -8;
    }
  }
}

export function stepRace(s: RaceState, dt: number): RaceState {
  if (s.over) return s;
  const d = DIFF[s.difficulty];
  const rng = new Rng(s.seed);
  s.t += dt;
  s.speed = Math.min(d.max, d.speed + s.t * d.ramp);
  const level = 1 + Math.floor(s.t / 15);
  const dy = s.speed * dt;
  s.nextRow -= dy;
  if (s.nextRow <= 0) {
    spawnRow(s, rng);
    s.nextRow = d.gap * (0.85 + rng.next() * 0.4) * (1 + (s.speed - d.speed) / 120);
  }
  for (const r of s.roads) {
    if (r.out) continue;
    if (level > r.level) {
      r.level = level;
      r.events.push({ type: 'speedup', x: RW / 2, y: RH / 2, value: level });
    }
    const tx = laneX(r.lane);
    r.x += (tx - r.x) * Math.min(1, dt * 14);
    if (r.slip > 0) r.slip -= dt;
    if (r.invuln > 0) r.invuln -= dt;
    if (r.shield > 0) r.shield -= dt;
    const mySpeed = r.slip > 0 ? 0.6 : 1;
    r.dist += dy * mySpeed;
    r.score += dy * mySpeed * 0.2;
    for (const o of r.objects) {
      if (!o.active) continue;
      o.y += dy * mySpeed;
      if (o.y > RH + 10) {
        o.active = false;
        continue;
      }
      const ox = laneX(o.lane);
      const near = Math.abs(ox - r.x) < CAR_W * 0.75 && Math.abs(o.y - CAR_Y) < CAR_H * 0.6;
      if (!near) continue;
      if (o.kind === 2) {
        o.active = false;
        r.coins += 1;
        r.score += 20;
        r.events.push({ type: 'coin', x: ox, y: o.y, value: 20 });
      } else if (o.kind === 3) {
        o.active = false;
        r.shield = 5;
        r.score += 30;
        r.events.push({ type: 'shield', x: ox, y: o.y, value: 30 });
      } else if (o.kind === 1) {
        o.active = false;
        if (r.shield > 0) r.events.push({ type: 'block', x: ox, y: o.y });
        else {
          r.slip = 1.1;
          r.events.push({ type: 'slip', x: ox, y: o.y });
        }
      } else if (r.invuln <= 0) {
        o.active = false;
        if (r.shield > 0) {
          r.shield = 0;
          r.events.push({ type: 'block', x: ox, y: o.y });
          continue;
        }
        r.lives -= 1;
        r.invuln = 1.5;
        r.events.push({ type: 'crash', x: ox, y: o.y });
        if (r.lives <= 0) {
          r.out = true;
          r.events.push({ type: 'out', x: r.x, y: CAR_Y });
        }
      }
    }
  }
  const timeUp = s.timeLimit > 0 && s.t >= s.timeLimit;
  if (timeUp || s.roads.every((r) => r.out)) s.over = true;
  s.seed = rng.seed;
  return s;
}

export const roadScore = (r: Road) => Math.floor(r.score);

export function raceRanking(s: RaceState): number[] {
  return s.roads.map((_, i) => i).sort((a, b) => roadScore(s.roads[b]) - roadScore(s.roads[a]));
}

/** Simple CPU driver: dodge the nearest hazard ahead, go for coins. Returns a steer or 0. */
export function botSteer(r: Road, difficulty: Difficulty): -1 | 0 | 1 {
  if (r.out || Math.abs(r.x - laneX(r.lane)) > 1) return 0;
  const look = difficulty === 'facil' ? 22 : difficulty === 'normal' ? 32 : 42;
  const danger = (lane: number) => r.objects.some((o) => o.active && o.lane === lane && (o.kind === 0 || o.kind === 1) && o.y < CAR_Y && CAR_Y - o.y < look);
  const goodie = (lane: number) => r.objects.some((o) => o.active && o.lane === lane && o.kind >= 2 && o.y < CAR_Y && CAR_Y - o.y < look);
  if (danger(r.lane)) {
    const options = [r.lane - 1, r.lane + 1].filter((l) => l >= 0 && l < LANES && !danger(l));
    if (!options.length) return 0;
    return options[0] < r.lane ? -1 : 1;
  }
  for (const l of [r.lane - 1, r.lane + 1]) if (l >= 0 && l < LANES && goodie(l) && !danger(l)) return l < r.lane ? -1 : 1;
  return 0;
}
