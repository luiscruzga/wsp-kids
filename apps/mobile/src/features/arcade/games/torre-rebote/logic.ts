/**
 * "Torre Rebote": a bouncy ball goes down a tower of rings. The kid turns the tower so the
 * ball falls through the gaps. Deterministic fixed-step simulation (pure TS, no React).
 *
 * World (tower space): x in [0, W], y grows downwards and keeps growing as the ball goes
 * down; the camera (`cam`) follows the ball. The screen shows `H` units starting at `cam`.
 *
 * Every floor is a ring of `SEGS` segments around the pole. Angles: the ball always sits at
 * the FRONT of the tower (screen angle π/2, closest to the kid). A floor's screen rotation is
 * `floorRot(s, f)`; its segment under the ball is `segUnderBall(s, f)`.
 */
import { Rng } from '../../rng';
import type { Difficulty } from '../../types';

export const W = 100;
export const H = 160;
/** Tower center x. */
export const CX = 50;
/** Ring radii and perspective squash (ellipse ry = r * TILT). */
export const R_OUT = 36;
export const R_IN = 9;
export const TILT = 0.34;
/** Ring thickness (front side face). */
export const THICK = 5;
/** Radius of the path the ball bounces on. */
export const R_BALL_PATH = (R_OUT + R_IN) / 2;
export const BALL_R = 5;
export const SEGS = 12;
export const SEG = (Math.PI * 2) / SEGS;
export const FRONT = Math.PI / 2;
/** Vertical distance between floors. */
export const GAP = 38;
export const TOP = 40;
const MAX_FALL = 270;
const KEY_SPIN = 3.4;
/** Height above a floor where its star floats. */
export const STAR_LIFT = 9;

/** Segment kinds. */
export const K = { SOLID: 0, GAP: 1, SPIKE: 2, GLASS: 3, TRAMP: 4, FINISH: 5, BROKEN: 6 } as const;
export type SegKind = (typeof K)[keyof typeof K];

export interface Mover {
  /** Start angle in the floor frame (rad). */
  a: number;
  /** Width (rad). */
  w: number;
  /** rad/s. */
  speed: number;
}

export interface Floor {
  y: number;
  segs: SegKind[];
  /** Turns opposite to the tower. */
  counter: boolean;
  /** Turns on its own (rad/s). */
  spin: number;
  /** Own rotation offset (rad). */
  off: number;
  /** Spike blocks sliding around the ring. */
  movers: Mover[];
  /** Star angle in the floor frame, or null. */
  star: number | null;
  smashed: boolean;
  finish: boolean;
}

export type EventType = 'bounce' | 'pass' | 'glass' | 'spike' | 'smash' | 'tramp' | 'star' | 'super' | 'level' | 'life' | 'over';
export interface TEvent {
  type: EventType;
  /** Tower-space point (ball contact point). */
  x: number;
  y: number;
  value?: number;
}

export interface TowerState {
  seed: number;
  difficulty: Difficulty;
  t: number;
  /** Level being played (1…). */
  level: number;
  /** Level the current floors were built for (changes after the finish celebration). */
  built: number;
  floors: Floor[];
  /** Tower rotation (rad). */
  rot: number;
  /** Held key/button spin in [-1, 1]. */
  spinInput: number;
  /** Ball bottom (tower space). Touches floor f when y === f.y. */
  y: number;
  vy: number;
  /** Index of the floor right below the ball. */
  next: number;
  lives: number;
  maxLives: number;
  invuln: number;
  /** Súper bola: the next platform it hits is smashed. */
  superBall: boolean;
  /** Floors fallen in a row without bouncing. */
  fall: number;
  bestFall: number;
  score: number;
  stars: number;
  passed: number;
  /** Camera top (tower space). */
  cam: number;
  /** Seconds left of the "level complete" celebration (physics frozen). */
  pending: number;
  /** Bumps when floors change shape (glass breaks, smashes, new level). */
  ver: number;
  events: TEvent[];
  over: boolean;
}

export const DIFF = {
  facil: { lives: 4, gravity: 330, bounce: 15, tramp: 24, floors: 8, perLevel: 2, gap: [2, 3], spikes: [0, 1], spikeFrom: 2, glass: 0.25, movers: 0.1, moversFrom: 3, counter: 0.08, spin: 0.1, spinFrom: 3, spinMax: 0.7 },
  normal: { lives: 3, gravity: 400, bounce: 15, tramp: 24, floors: 10, perLevel: 3, gap: [1, 3], spikes: [1, 2], spikeFrom: 1, glass: 0.3, movers: 0.16, moversFrom: 2, counter: 0.12, spin: 0.15, spinFrom: 2, spinMax: 1 },
  dificil: { lives: 2, gravity: 480, bounce: 15, tramp: 24, floors: 12, perLevel: 3, gap: [1, 2], spikes: [1, 3], spikeFrom: 1, glass: 0.35, movers: 0.24, moversFrom: 1, counter: 0.16, spin: 0.2, spinFrom: 1, spinMax: 1.3 },
} as const;

const TAU = Math.PI * 2;
export const wrap = (a: number) => ((a % TAU) + TAU) % TAU;
export const floorY = (i: number) => TOP + i * GAP;

/** Screen rotation of a floor (its local angle 0 is drawn at this screen angle). */
export function floorRot(s: TowerState, f: Floor) {
  return (f.counter ? -s.rot : s.rot) + f.off;
}

/** Local (floor-frame) angle that is currently at the front, under the ball. */
export const frontLocal = (s: TowerState, f: Floor) => wrap(FRONT - floorRot(s, f));

/** What the ball would touch on floor `f` right now. */
export function segUnderBall(s: TowerState, f: Floor): SegKind {
  if (f.smashed) return K.BROKEN;
  const local = frontLocal(s, f);
  for (const m of f.movers) if (wrap(local - m.a) < m.w) return K.SPIKE;
  return f.segs[Math.floor(local / SEG) % SEGS];
}

const passable = (k: SegKind) => k === K.GAP || k === K.BROKEN;

export function levelFloors(difficulty: Difficulty, level: number) {
  const d = DIFF[difficulty];
  return Math.min(40, d.floors + d.perLevel * (level - 1));
}

function buildFloor(rng: Rng, d: (typeof DIFF)[Difficulty], level: number, i: number, last: boolean): Floor {
  const y = floorY(i);
  const f: Floor = { y, segs: new Array<SegKind>(SEGS).fill(K.SOLID), counter: false, spin: 0, off: 0, movers: [], star: null, smashed: false, finish: last };
  if (last) {
    f.segs.fill(K.FINISH);
    return f;
  }
  // index under the ball at rot 0 (keep floor 0 safe there so the start is calm)
  const startIdx = Math.floor(wrap(FRONT) / SEG);
  const gapW = d.gap[0] + rng.int(d.gap[1] - d.gap[0] + 1);
  let gapAt = rng.int(SEGS);
  if (i === 0) gapAt = (startIdx + 3 + rng.int(SEGS - 3 - gapW)) % SEGS;
  for (let k = 0; k < gapW; k++) f.segs[(gapAt + k) % SEGS] = K.GAP;
  // a second little gap sometimes (easier) on the first floors
  if (i > 0 && rng.next() < 0.25) {
    const at = (gapAt + 5 + rng.int(3)) % SEGS;
    f.segs[at] = K.GAP;
  }
  if (i === 0) return f;
  const free = () => {
    const out: number[] = [];
    f.segs.forEach((k, j) => {
      if (k === K.SOLID) out.push(j);
    });
    return out;
  };
  // glass: next to the gap (a tempting shortcut) or anywhere
  const glassChance = d.glass + Math.min(0.3, (level - 1) * 0.04);
  if (rng.next() < glassChance) {
    const n = 1 + rng.int(level >= 3 ? 3 : 2);
    const side = rng.next() < 0.5 ? -1 : 1;
    for (let k = 0; k < n; k++) {
      const j = side < 0 ? (gapAt - 1 - k + SEGS * 2) % SEGS : (gapAt + gapW + k) % SEGS;
      if (f.segs[j] === K.SOLID) f.segs[j] = K.GLASS;
    }
  }
  // spikes (never more than a third of the ring)
  if (i >= d.spikeFrom) {
    const extra = Math.min(2, Math.floor((level - 1) / 2));
    let n = d.spikes[0] + rng.int(d.spikes[1] - d.spikes[0] + 1) + (rng.next() < 0.5 ? extra : 0);
    n = Math.min(4, n);
    for (let k = 0; k < n; k++) {
      const fr = free();
      if (fr.length <= 4) break;
      f.segs[rng.pick(fr)] = K.SPIKE;
    }
  }
  // a trampoline sometimes
  if (rng.next() < 0.16) {
    const fr = free();
    if (fr.length > 2) f.segs[rng.pick(fr)] = K.TRAMP;
  }
  // moving spike blocks
  if (level >= d.moversFrom && rng.next() < d.movers + level * 0.02) {
    f.movers.push({ a: rng.next() * TAU, w: SEG * (0.8 + rng.next() * 0.4), speed: (rng.next() < 0.5 ? -1 : 1) * (0.7 + rng.next() * 0.7) });
  }
  // floors that turn the other way or on their own
  if (level >= 2 && rng.next() < d.counter) f.counter = true;
  else if (level >= d.spinFrom && rng.next() < d.spin) f.spin = (rng.next() < 0.5 ? -1 : 1) * (0.35 + rng.next() * (d.spinMax - 0.35));
  // star
  if (rng.next() < 0.4) f.star = rng.next() * TAU;
  return f;
}

export function buildLevel(s: TowerState, level: number) {
  const d = DIFF[s.difficulty];
  const rng = new Rng(s.seed);
  const n = levelFloors(s.difficulty, level);
  s.floors = Array.from({ length: n }, (_, i) => buildFloor(rng, d, level, i, i === n - 1));
  s.seed = rng.seed;
  s.built = level;
  s.rot = 0;
  s.y = floorY(0) - d.bounce;
  s.vy = 0;
  s.next = 0;
  s.fall = 0;
  s.superBall = false;
  s.cam = s.y - H * 0.36;
  s.ver++;
}

export function initTower(seed: number, difficulty: Difficulty): TowerState {
  const d = DIFF[difficulty];
  const s: TowerState = {
    seed,
    difficulty,
    t: 0,
    level: 1,
    built: 1,
    floors: [],
    rot: 0,
    spinInput: 0,
    y: 0,
    vy: 0,
    next: 0,
    lives: d.lives,
    maxLives: d.lives,
    invuln: 0,
    superBall: false,
    fall: 0,
    bestFall: 0,
    score: 0,
    stars: 0,
    passed: 0,
    cam: 0,
    pending: 0,
    ver: 0,
    events: [],
    over: false,
  };
  buildLevel(s, 1);
  return s;
}

/** Drag: turn the tower by `rad`. */
export function rotate(s: TowerState, rad: number): TowerState {
  if (!s.over && s.pending <= 0) s.rot += rad;
  return s;
}

/** Held keys/buttons: -1 (left) … 1 (right). */
export function setSpin(s: TowerState, dir: number): TowerState {
  s.spinInput = Math.max(-1, Math.min(1, dir));
  return s;
}

const contactY = (f: Floor) => f.y + R_BALL_PATH * TILT;

function bounce(s: TowerState, f: Floor, h: number) {
  const d = DIFF[s.difficulty];
  s.y = f.y;
  s.vy = -Math.sqrt(2 * d.gravity * h);
  s.fall = 0;
}

function passFloor(s: TowerState, f: Floor) {
  s.next++;
  s.passed++;
  s.fall++;
  s.bestFall = Math.max(s.bestFall, s.fall);
  const value = 10 * Math.min(5, s.fall);
  s.score += value;
  s.events.push({ type: 'pass', x: CX, y: contactY(f), value });
  if (s.fall >= 3 && !s.superBall) {
    s.superBall = true;
    s.events.push({ type: 'super', x: CX, y: contactY(f) });
  }
}

function hitFloor(s: TowerState, f: Floor) {
  const d = DIFF[s.difficulty];
  const kind = segUnderBall(s, f);
  const at = { x: CX, y: contactY(f) };
  if (f.finish) {
    bounce(s, f, d.bounce);
    s.superBall = false;
    const value = 100 * s.level;
    s.score += value;
    s.events.push({ type: 'level', ...at, value: s.level + 1 });
    if (s.lives < s.maxLives) {
      s.lives++;
      s.events.push({ type: 'life', ...at, value: s.lives });
    }
    s.level++;
    s.pending = 1.4;
    return;
  }
  if (passable(kind)) {
    passFloor(s, f);
    return;
  }
  if (s.superBall) {
    f.smashed = true;
    s.superBall = false;
    s.ver++;
    s.score += 30;
    s.events.push({ type: 'smash', ...at, value: 30 });
    s.fall = 0;
    passFloor(s, f);
    return;
  }
  switch (kind) {
    case K.GLASS: {
      const idx = Math.floor(frontLocal(s, f) / SEG) % SEGS;
      f.segs[idx] = K.BROKEN;
      s.ver++;
      s.score += 5;
      s.events.push({ type: 'glass', ...at, value: 5 });
      passFloor(s, f);
      return;
    }
    case K.SPIKE:
      bounce(s, f, d.bounce);
      if (s.invuln > 0) {
        s.events.push({ type: 'bounce', ...at });
        return;
      }
      s.lives--;
      s.invuln = 1.2;
      s.events.push({ type: 'spike', ...at, value: s.lives });
      if (s.lives <= 0) {
        s.over = true;
        s.events.push({ type: 'over', ...at });
      }
      return;
    case K.TRAMP:
      bounce(s, f, d.tramp);
      s.events.push({ type: 'tramp', ...at });
      return;
    default:
      bounce(s, f, d.bounce);
      s.events.push({ type: 'bounce', ...at });
  }
}

export function step(s: TowerState, dt: number): TowerState {
  if (s.over) return s;
  const d = DIFF[s.difficulty];
  s.t += dt;
  if (s.pending > 0) {
    s.pending -= dt;
    if (s.pending <= 0) {
      s.pending = 0;
      buildLevel(s, s.level);
    }
    return s;
  }
  if (s.invuln > 0) s.invuln = Math.max(0, s.invuln - dt);
  s.rot += s.spinInput * KEY_SPIN * dt;
  for (const f of s.floors) {
    if (f.spin) f.off += f.spin * dt;
    for (const m of f.movers) m.a = wrap(m.a + m.speed * dt);
  }

  // ball
  const prevY = s.y;
  s.vy = Math.min(MAX_FALL, s.vy + d.gravity * dt);
  s.y += s.vy * dt;
  if (s.vy > 0) {
    // one floor per step at most (MAX_FALL * dt < GAP)
    const f = s.floors[s.next];
    if (f && prevY < f.y && s.y >= f.y) hitFloor(s, f);
  }

  // stars float above their floor, on the ball path
  for (let i = Math.max(0, s.next - 1); i <= Math.min(s.floors.length - 1, s.next); i++) {
    const f = s.floors[i];
    if (f.star === null || f.smashed) continue;
    const starY = f.y - STAR_LIFT;
    const diff = Math.abs(((wrap(f.star + floorRot(s, f) - FRONT) + Math.PI) % TAU) - Math.PI);
    if (diff < 0.32 && Math.abs(s.y - BALL_R - starY) < BALL_R + 2.5) {
      f.star = null;
      s.stars++;
      s.score += 25;
      s.events.push({ type: 'star', x: CX, y: starY + R_BALL_PATH * TILT, value: 25 });
    }
  }

  // camera never goes up; it keeps the ball in the upper third
  const target = s.y - H * 0.36;
  if (target > s.cam) s.cam += (target - s.cam) * Math.min(1, dt * 7);
  return s;
}

export const finalScore = (s: TowerState) => Math.floor(s.score);
