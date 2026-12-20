import { BASKET_Y, fruitPoints, initCatch, stepCatch, STAR } from '../games/atrapa/logic';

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
const idle = { dir: 0, target: null };
// catching a fruit scores and builds combo
let s = initCatch(1, 'normal');
s.spawnIn = 99;
s.items[0] = { active: true, kind: 0, x: s.basketX, y: BASKET_Y - 8, vy: 30, rot: 0, vr: 0 };
for (let i = 0; i < 30; i++) stepCatch(s, idle, dt);
assert.equal(s.score, fruitPoints(1));
assert.equal(s.combo, 1);
assert.ok(s.events.includes('catch'));
// star bonus
s.events.length = 0;
s.items[0] = { active: true, kind: STAR, x: s.basketX, y: BASKET_Y - 8, vy: 30, rot: 0, vr: 0 };
for (let i = 0; i < 30; i++) stepCatch(s, idle, dt);
assert.equal(s.score, 10 + 50);
// rock costs a life and breaks the combo
s.items[0] = { active: true, kind: 7, x: s.basketX, y: BASKET_Y - 8, vy: 30, rot: 0, vr: 0 };
for (let i = 0; i < 30; i++) stepCatch(s, idle, dt);
assert.equal(s.lives, 2);
assert.equal(s.combo, 0);
// missing a fruit breaks combo but not lives
s.combo = 4;
s.items[0] = { active: true, kind: 1, x: 5, y: 120, vy: 80, rot: 0, vr: 0 };
s.basketX = 90;
for (let i = 0; i < 60; i++) stepCatch(s, idle, dt);
assert.equal(s.combo, 0);
assert.equal(s.lives, 2);
// combo multiplier
assert.equal(fruitPoints(4), 10);
assert.equal(fruitPoints(5), 20);
// basket follows drag target and stays in bounds
const m = initCatch(2, 'facil');
for (let i = 0; i < 120; i++) stepCatch(m, { dir: 0, target: 200 }, dt);
assert.equal(m.basketX, 100 - 9);
// 3 hits = game over; determinism
const g = initCatch(3, 'dificil');
for (let k = 0; k < 3; k++) {
  g.items[0] = { active: true, kind: 8, x: g.basketX, y: BASKET_Y - 8, vy: 30, rot: 0, vr: 0 };
  for (let i = 0; i < 30; i++) stepCatch(g, idle, dt);
}
assert.equal(g.over, true);
const r1 = initCatch(9, 'normal');
const r2 = initCatch(9, 'normal');
for (let i = 0; i < 600; i++) {
  stepCatch(r1, { dir: 1, target: null }, dt);
  stepCatch(r2, { dir: 1, target: null }, dt);
}
assert.deepEqual(r1, r2);
assert.ok(r1.items.some((i) => i.active) || r1.score > 0 || r1.events.length > 0, 'items spawn');
console.log('atrapa ok');
