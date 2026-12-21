/**
 * "Rompe bloques": deterministic breakout-style simulation (pure TS, no React).
 * World: 100 × 130 units, origin top-left. `stepBreak` mutates and returns the state.
 */
import { Rng } from '../../rng';
import type { Difficulty } from '../../types';

export const W = 100;
export const H = 130;
export const PADDLE_Y = 120;
export const PADDLE_H = 3.2;
export const PADDLE_W = 18;
export const PADDLE_W_BIG = 28;
export const BALL_R = 1.6;
export const MAX_BALLS = 3;
export const MAX_POWERS = 6;
export const MAX_SPARKS = 24;
export const COLS = 8;
export const BLOCK_W = 11;
export const BLOCK_H = 5;
export const BLOCK_GAP = 1;
export const BLOCK_LEFT = (W - (COLS * BLOCK_W + (COLS - 1) * BLOCK_GAP)) / 2;
export const BLOCK_TOP = 14;

/** grow, multi, slow, life */
export const POWER_EMOJI = ['↔️', '✨', '🐢', '❤️'] as const;
export const POWER_KINDS = POWER_EMOJI.length;

export interface Block {
  x: number;
  y: number;
  hp: number;
  maxHp: number;
  /** Tint index (TINTS). */
  tint: number;
}
export interface Ball {
  active: boolean;
  x: number;
  y: number;
  vx: number;
  vy: number;
}
export interface Power {
  active: boolean;
  kind: number;
  x: number;
  y: number;
}
export interface Spark {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  tint: number;
}
export type BreakEvent = 'paddle' | 'wall' | 'hit' | 'break' | 'power' | 'lose' | 'level' | 'over';

export interface BreakState {
  seed: number;
  difficulty: Difficulty;
  level: number;
  lives: number;
  score: number;
  paddleX: number;
  growT: number;
  slowT: number;
  /** Ball sits on the paddle until launched. */
  stuck: boolean;
  speed: number;
  balls: Ball[];
  blocks: Block[];
  /** Bumps whenever a block changes (UI re-renders the wall only then). */
  blocksVersion: number;
  powers: Power[];
  sparks: Spark[];
  events: BreakEvent[];
  over: boolean;
  t: number;
}

export interface BreakInput {
  dir: number;
  target: number | null;
  launch: boolean;
}

const BASE_SPEED = { facil: 46, normal: 68, dificil: 82 } as const;

export function blockRect(b: Block) {
  return { x: b.x, y: b.y, w: BLOCK_W, h: BLOCK_H };
}

/** Level layouts: 1 full rows, 2 pyramid, 3 checker with tough blocks, then seeded mixes. */
export function makeLevel(level: number, seed: number): Block[] {
  const rng = new Rng(seed * 31 + level * 977);
  const rows = Math.min(7, 4 + Math.floor((level - 1) / 2));
  const out: Block[] = [];
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < COLS; c++) {
      let present = true;
      let hp = 1;
      if (level === 2) present = c >= Math.floor(r / 2) && c < COLS - Math.floor(r / 2);
      else if (level === 3) {
        present = (r + c) % 2 === 0 || r === 0;
        hp = r < 2 ? 2 : 1;
      } else if (level >= 4) {
        present = rng.next() < 0.78 || r === 0;
        hp = rng.next() < Math.min(0.5, 0.15 + level * 0.05) ? 2 : 1;
      }
      if (!present) continue;
      out.push({ x: BLOCK_LEFT + c * (BLOCK_W + BLOCK_GAP), y: BLOCK_TOP + r * (BLOCK_H + BLOCK_GAP), hp, maxHp: hp, tint: [0, 4, 2, 1, 3, 5, 6][r % 7] });
    }
  }
  return out;
}

export function initBreak(seed: number, difficulty: Difficulty): BreakState {
  const s: BreakState = {
    seed,
    difficulty,
    level: 1,
    lives: 3,
    score: 0,
    paddleX: W / 2,
    growT: 0,
    slowT: 0,
    stuck: true,
    speed: BASE_SPEED[difficulty],
    balls: Array.from({ length: MAX_BALLS }, () => ({ active: false, x: 0, y: 0, vx: 0, vy: 0 })),
    blocks: makeLevel(1, seed),
    blocksVersion: 0,
    powers: Array.from({ length: MAX_POWERS }, () => ({ active: false, kind: 0, x: 0, y: 0 })),
    sparks: Array.from({ length: MAX_SPARKS }, () => ({ x: 0, y: 0, vx: 0, vy: 0, life: 0, tint: 0 })),
    events: [],
    over: false,
    t: 0,
  };
  resetBall(s);
  return s;
}

export const paddleWidth = (s: BreakState) => (s.growT > 0 ? PADDLE_W_BIG : PADDLE_W);

function resetBall(s: BreakState) {
  s.balls.forEach((b) => (b.active = false));
  const b = s.balls[0];
  b.active = true;
  b.x = s.paddleX;
  b.y = PADDLE_Y - PADDLE_H / 2 - BALL_R - 0.2;
  b.vx = 0;
  b.vy = 0;
  s.stuck = true;
  s.speed = BASE_SPEED[s.difficulty] * (1 + (s.level - 1) * 0.04);
  s.powers.forEach((p) => (p.active = false));
  s.growT = 0;
  s.slowT = 0;
}

/** Sets the ball velocity from where it hit the paddle (-1 left edge … 1 right edge). */
export function bounceFromPaddle(ball: Ball, offset: number, speed: number) {
  const o = Math.max(-1, Math.min(1, offset));
  const angle = o * (Math.PI / 3); // up to 60°
  ball.vx = speed * Math.sin(angle);
  ball.vy = -speed * Math.cos(angle);
}

function burst(s: BreakState, rng: Rng, x: number, y: number, tint: number, n: number) {
  let made = 0;
  for (const p of s.sparks) {
    if (made >= n) break;
    if (p.life > 0) continue;
    const a = rng.next() * Math.PI * 2;
    const v = 15 + rng.next() * 30;
    p.x = x;
    p.y = y;
    p.vx = Math.cos(a) * v;
    p.vy = Math.sin(a) * v;
    p.life = 0.35 + rng.next() * 0.3;
    p.tint = tint;
    made++;
  }
}

/** Circle vs block: returns 'x' | 'y' axis to reflect, or null. */
export function hitAxis(bx: number, by: number, r: number, b: Block): 'x' | 'y' | null {
  const cx = Math.max(b.x, Math.min(bx, b.x + BLOCK_W));
  const cy = Math.max(b.y, Math.min(by, b.y + BLOCK_H));
  const dx = bx - cx;
  const dy = by - cy;
  if (dx * dx + dy * dy > r * r) return null;
  const penX = Math.min(bx + r - b.x, b.x + BLOCK_W - (bx - r));
  const penY = Math.min(by + r - b.y, b.y + BLOCK_H - (by - r));
  return penX < penY ? 'x' : 'y';
}

function moveBall(s: BreakState, ball: Ball, dt: number, rng: Rng) {
  ball.x += ball.vx * dt;
  ball.y += ball.vy * dt;
  // walls
  if (ball.x < BALL_R) {
    ball.x = BALL_R;
    ball.vx = Math.abs(ball.vx);
    s.events.push('wall');
  } else if (ball.x > W - BALL_R) {
    ball.x = W - BALL_R;
    ball.vx = -Math.abs(ball.vx);
    s.events.push('wall');
  }
  if (ball.y < BALL_R) {
    ball.y = BALL_R;
    ball.vy = Math.abs(ball.vy);
    s.events.push('wall');
  }
  // paddle
  const pw = paddleWidth(s);
  const top = PADDLE_Y - PADDLE_H / 2;
  if (ball.vy > 0 && ball.y + BALL_R >= top && ball.y - BALL_R <= PADDLE_Y + PADDLE_H / 2 && Math.abs(ball.x - s.paddleX) <= pw / 2 + BALL_R) {
    s.speed = Math.min(BASE_SPEED[s.difficulty] * 1.45, s.speed * 1.015);
    bounceFromPaddle(ball, (ball.x - s.paddleX) / (pw / 2), s.speed);
    ball.y = top - BALL_R;
    s.events.push('paddle');
  }
  // blocks (one per sub-step)
  for (let i = 0; i < s.blocks.length; i++) {
    const b = s.blocks[i];
    if (b.hp <= 0) continue;
    const axis = hitAxis(ball.x, ball.y, BALL_R, b);
    if (!axis) continue;
    if (axis === 'x') {
      ball.vx = ball.x < b.x + BLOCK_W / 2 ? -Math.abs(ball.vx) : Math.abs(ball.vx);
    } else {
      ball.vy = ball.y < b.y + BLOCK_H / 2 ? -Math.abs(ball.vy) : Math.abs(ball.vy);
    }
    b.hp -= 1;
    s.blocksVersion++;
    if (b.hp <= 0) {
      s.score += 10 * b.maxHp;
      s.events.push('break');
      burst(s, rng, b.x + BLOCK_W / 2, b.y + BLOCK_H / 2, b.tint, 8);
      if (rng.next() < 0.18) {
        const p = s.powers.find((q) => !q.active);
        if (p) {
          p.active = true;
          p.kind = rng.int(POWER_KINDS);
          p.x = b.x + BLOCK_W / 2;
          p.y = b.y + BLOCK_H / 2;
        }
      }
    } else {
      s.score += 5;
      s.events.push('hit');
    }
    break;
  }
}

function applyPower(s: BreakState, kind: number) {
  s.events.push('power');
  s.score += 25;
  if (kind === 0) s.growT = 12;
  else if (kind === 1) {
    const src = s.balls.find((b) => b.active);
    if (!src) return;
    for (const b of s.balls) {
      if (b.active) continue;
      const sp = Math.max(30, Math.hypot(src.vx, src.vy));
      b.active = true;
      b.x = src.x;
      b.y = src.y;
      const a = Math.atan2(src.vy, src.vx) + (s.balls.indexOf(b) % 2 ? 0.5 : -0.5);
      b.vx = Math.cos(a) * sp;
      b.vy = -Math.abs(Math.sin(a) * sp) || -sp;
    }
  } else if (kind === 2) s.slowT = 10;
  else s.lives = Math.min(5, s.lives + 1);
}

export function stepBreak(s: BreakState, input: BreakInput, dt: number): BreakState {
  if (s.over) return s;
  const rng = new Rng(s.seed);
  s.t += dt;
  s.growT = Math.max(0, s.growT - dt);
  s.slowT = Math.max(0, s.slowT - dt);

  // paddle
  const pw = paddleWidth(s);
  if (input.target !== null) {
    const dx = input.target - s.paddleX;
    const max = 200 * dt;
    s.paddleX += Math.abs(dx) <= max ? dx : Math.sign(dx) * max;
  } else s.paddleX += input.dir * 110 * dt;
  s.paddleX = Math.max(pw / 2, Math.min(W - pw / 2, s.paddleX));

  if (s.stuck) {
    const b = s.balls[0];
    b.x = s.paddleX;
    b.y = PADDLE_Y - PADDLE_H / 2 - BALL_R - 0.2;
    if (input.launch) {
      s.stuck = false;
      bounceFromPaddle(b, 0.25 * (rng.next() < 0.5 ? -1 : 1), s.speed);
    }
  } else {
    const mul = s.slowT > 0 ? 0.65 : 1;
    const sub = dt / 2;
    for (let k = 0; k < 2; k++) for (const ball of s.balls) if (ball.active) moveBall(s, ball, sub * mul, rng);
    for (const ball of s.balls) if (ball.active && ball.y > H + 4) ball.active = false;
    if (!s.balls.some((b) => b.active)) {
      s.lives -= 1;
      s.events.push('lose');
      if (s.lives <= 0) {
        s.over = true;
        s.events.push('over');
      } else resetBall(s);
    }
  }

  // power-ups
  for (const p of s.powers) {
    if (!p.active) continue;
    p.y += 32 * dt;
    if (p.y >= PADDLE_Y - 4 && p.y <= PADDLE_Y + 3 && Math.abs(p.x - s.paddleX) <= paddleWidth(s) / 2 + 3) {
      p.active = false;
      applyPower(s, p.kind);
    } else if (p.y > H + 5) p.active = false;
  }

  // sparks
  for (const p of s.sparks) {
    if (p.life <= 0) continue;
    p.life -= dt;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.vy += 50 * dt;
  }

  // level clear
  if (!s.over && s.blocks.every((b) => b.hp <= 0)) {
    s.score += 100 * s.level;
    s.level += 1;
    s.blocks = makeLevel(s.level, s.seed);
    s.blocksVersion++;
    s.events.push('level');
    resetBall(s);
  }

  s.seed = rng.seed;
  return s;
}
