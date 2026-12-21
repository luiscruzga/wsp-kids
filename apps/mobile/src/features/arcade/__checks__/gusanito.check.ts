import { advance, initSnake, stepSnake, turn } from '../games/gusanito/logic';

// Tiny assert (the app has no @types/node). Run with: npx tsx <this file>
const fail = (m: string): never => {
  throw new Error(m);
};
const assert = {
  ok: (v: unknown, m = 'expected truthy') => void (v || fail(m)),
  equal: (a: unknown, b: unknown, m?: string) => void (a === b || fail(m ?? `${String(a)} !== ${String(b)}`)),
  deepEqual: (a: unknown, b: unknown, m?: string) => void (JSON.stringify(a) === JSON.stringify(b) || fail(m ?? `${JSON.stringify(a)} !deep= ${JSON.stringify(b)}`)),
};

let s = initSnake(42, 'normal');
assert.equal(s.body.length, 3);
assert.equal(s.dir, 'right');
// food never on the body
assert.ok(!s.body.some((c) => c.x === s.food.x && c.y === s.food.y));
// no 180° reversal, no repeats, queue max 2
assert.equal(turn(s, 'left'), s, 'reverse ignored');
assert.equal(turn(s, 'right'), s, 'same dir ignored');
let q = turn(turn(turn(s, 'up'), 'left'), 'down');
assert.deepEqual(q.queue, ['up', 'left']);
// reversal relative to queued turn is ignored
assert.deepEqual(turn(turn(s, 'up'), 'down').queue, ['up']);
// moving
const head = s.body[0];
s = advance(s);
assert.deepEqual(s.body[0], { x: head.x + 1, y: head.y });
assert.equal(s.body.length, 3);
// eating grows
const eat = { ...s, food: { x: s.body[0].x + 1, y: s.body[0].y, kind: 0 } };
const ate = advance(eat);
assert.equal(ate.body.length, 4);
assert.equal(ate.score, 15);
assert.ok(ate.events.includes('eat'));
assert.ok(!ate.body.some((c) => c.x === ate.food.x && c.y === ate.food.y), 'new food off body');
// walls kill on normal
let w = { ...initSnake(1, 'normal'), food: { x: 0, y: 0, kind: 0 } };
for (let i = 0; i < 20 && w.alive; i++) w = advance(w);
assert.equal(w.alive, false);
// walls wrap on facil
let f = { ...initSnake(1, 'facil'), food: { x: 0, y: 0, kind: 0 } };
for (let i = 0; i < 20; i++) f = advance(f);
assert.equal(f.alive, true);
// self bite
let b = { ...initSnake(3, 'normal'), food: { x: 0, y: 0, kind: 0 } };
b = { ...b, body: [{ x: 5, y: 5 }, { x: 4, y: 5 }, { x: 4, y: 6 }, { x: 5, y: 6 }, { x: 6, y: 6 }, { x: 6, y: 5 }] , dir: 'up', queue: [] };
b = turn(b, 'left');
b = advance(b); // into 4,5? head 5,5 → left = 4,5 (body) → die
assert.equal(b.alive, false);
// determinism + timing
const a1 = stepSnake(initSnake(7, 'facil'), 1);
const a2 = stepSnake(initSnake(7, 'facil'), 1);
assert.deepEqual(a1, a2);
assert.ok(a1.moves >= 4); // facil is slow on purpose (6–9 year olds)
console.log('gusanito ok');
