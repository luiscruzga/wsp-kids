import { BALL_R, BLOCK_H, BLOCK_W, bounceFromPaddle, H, hitAxis, initBreak, makeLevel, PADDLE_Y, stepBreak, W } from '../games/rompebloques/logic';

// Tiny assert (the app has no @types/node). Run with: npx tsx <this file>
const fail = (m: string): never => {
  throw new Error(m);
};
const assert = {
  ok: (v: unknown, m = 'expected truthy') => void (v || fail(m)),
  equal: (a: unknown, b: unknown, m?: string) => void (a === b || fail(m ?? `${String(a)} !== ${String(b)}`)),
  deepEqual: (a: unknown, b: unknown, m?: string) => void (JSON.stringify(a) === JSON.stringify(b) || fail(m ?? `${JSON.stringify(a)} !deep= ${JSON.stringify(b)}`)),
};

const dt = 1 / 60;
const idle = { dir: 0, target: null, launch: false };
// levels: at least 3 distinct layouts, 2-hit blocks on level 3
const l1 = makeLevel(1, 5);
const l2 = makeLevel(2, 5);
const l3 = makeLevel(3, 5);
assert.equal(l1.length, 32);
assert.ok(l2.length < l1.length);
assert.ok(l3.some((b) => b.maxHp === 2));
for (const b of [...l1, ...l2, ...l3]) assert.ok(b.x >= 0 && b.x + BLOCK_W <= W);
// ball stuck until launch
const s = initBreak(1, 'normal');
stepBreak(s, idle, dt);
assert.equal(s.stuck, true);
stepBreak(s, { ...idle, launch: true }, dt);
assert.equal(s.stuck, false);
assert.ok(s.balls[0].vy < 0);
// paddle angle by hit position
const ball = { active: true, x: 0, y: 0, vx: 0, vy: 0 };
bounceFromPaddle(ball, 0, 60);
assert.ok(Math.abs(ball.vx) < 1e-9 && ball.vy === -60);
bounceFromPaddle(ball, 1, 60);
assert.ok(ball.vx > 50 && ball.vy < 0);
bounceFromPaddle(ball, -1, 60);
assert.ok(ball.vx < -50);
// circle/block axis
const blk = { x: 10, y: 10, hp: 1, maxHp: 1, tint: 0 };
assert.equal(hitAxis(15, 10 + BLOCK_H + BALL_R - 0.3, BALL_R, blk), 'y');
assert.equal(hitAxis(10 - BALL_R + 0.3, 12.5, BALL_R, blk), 'x');
assert.equal(hitAxis(50, 50, BALL_R, blk), null);
// ball bounces off a block from below and breaks it
const t = initBreak(2, 'normal');
t.blocks = [{ x: 40, y: 40, hp: 1, maxHp: 1, tint: 0 }];
t.stuck = false;
Object.assign(t.balls[0], { active: true, x: 45, y: 52, vx: 0, vy: -60 });
for (let i = 0; i < 20 && t.blocks[0].hp > 0; i++) stepBreak(t, idle, dt);
// last block broken → level up and ball reset
assert.equal(t.level, 2);
assert.ok(t.score >= 110);
// 2-hit block takes two hits
const u = initBreak(3, 'facil');
u.blocks = [{ x: 40, y: 40, hp: 2, maxHp: 2, tint: 0 }, { x: 80, y: 5, hp: 1, maxHp: 1, tint: 0 }];
u.stuck = false;
Object.assign(u.balls[0], { active: true, x: 45, y: 52, vx: 0, vy: -60 });
for (let i = 0; i < 20; i++) stepBreak(u, idle, dt);
assert.equal(u.blocks[0].hp, 1);
assert.ok(u.balls[0].vy > 0, 'reflected downward');
// wall reflection
const v = initBreak(4, 'normal');
v.stuck = false;
Object.assign(v.balls[0], { active: true, x: 2, y: 80, vx: -60, vy: 0.01 });
stepBreak(v, idle, dt);
assert.ok(v.balls[0].vx > 0);
// losing the ball costs a life
const w = initBreak(5, 'normal');
w.stuck = false;
Object.assign(w.balls[0], { active: true, x: 5, y: H - 1, vx: 0, vy: 80 });
w.paddleX = 90;
for (let i = 0; i < 20; i++) stepBreak(w, idle, dt);
assert.equal(w.lives, 2);
assert.equal(w.stuck, true);
// paddle catch reflects up
const p = initBreak(6, 'normal');
p.stuck = false;
Object.assign(p.balls[0], { active: true, x: p.paddleX, y: PADDLE_Y - 6, vx: 0, vy: 60 });
for (let i = 0; i < 15; i++) stepBreak(p, idle, dt);
assert.ok(p.balls[0].vy < 0);
console.log('rompebloques ok');
