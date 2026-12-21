/** Run: npx tsx src/features/arcade/__checks__/pesca.check.ts */
import { BOAT_Y, BOOT, initPesca, JELLY, stepPesca, VALUE, WATER, type PescaInput } from '../games/pesca/logic';

const fail = (m: string): never => {
  throw new Error(m);
};
const assert = {
  ok: (v: unknown, m = 'expected truthy') => void (v || fail(m)),
  equal: (a: unknown, b: unknown, m?: string) => void (a === b || fail(m ?? `${String(a)} !== ${String(b)}`)),
  deepEqual: (a: unknown, b: unknown, m?: string) => void (JSON.stringify(a) === JSON.stringify(b) || fail(m ?? 'not deep equal')),
};
const DT = 1 / 60;
const idle: PescaInput = { down: false, targetX: null, dir: 0 };
const hold: PescaInput = { down: true, targetX: null, dir: 0 };

// determinism
const a = initPesca(11, 'normal');
const b = initPesca(11, 'normal');
for (let i = 0; i < 900; i++) {
  const inp = i % 200 < 120 ? hold : idle;
  stepPesca(a, inp, DT);
  stepPesca(b, inp, DT);
}
assert.deepEqual(a, b, 'same seed + inputs = same game');

// hook goes down while held, splashes, comes back when released
let s = initPesca(3, 'facil');
s.things.forEach((t) => (t.active = false));
s.spawnIn = 999;
for (let i = 0; i < 60; i++) stepPesca(s, hold, DT);
assert.equal(s.phase, 'down');
assert.ok(s.hookY > WATER, 'hook in the water');
assert.ok(s.events.includes('splash'));
s.events.length = 0;
for (let i = 0; i < 400 && s.phase !== 'idle'; i++) stepPesca(s, idle, DT);
assert.equal(s.phase, 'idle');
assert.ok(s.events.includes('empty'));

// catching a fish adds its value
s = initPesca(4, 'normal');
s.things.forEach((t) => (t.active = false));
s.spawnIn = 999;
const t0 = s.things[0];
Object.assign(t0, { active: true, kind: 1, x: s.boatX, y: 50, vx: 0, ph: 0 });
for (let i = 0; i < 300 && s.carry < 0; i++) stepPesca(s, hold, DT);
assert.equal(s.carry, 0, 'hooked');
for (let i = 0; i < 400 && s.phase !== 'idle'; i++) stepPesca(s, idle, DT);
assert.equal(s.score, VALUE[1]);
assert.equal(s.caught, 1);
assert.ok(s.events.includes('catch'));

// jellyfish stuns and costs points (never below 0); boot gives 0
s = initPesca(5, 'normal');
s.things.forEach((t) => (t.active = false));
s.spawnIn = 999;
s.score = 5;
Object.assign(s.things[0], { active: true, kind: JELLY, x: s.boatX, y: 45, vx: 0, ph: 0 });
for (let i = 0; i < 300 && s.phase !== 'stunned'; i++) stepPesca(s, hold, DT);
assert.equal(s.phase, 'stunned');
assert.equal(s.score, 0);
s = initPesca(6, 'normal');
s.things.forEach((t) => (t.active = false));
s.spawnIn = 999;
Object.assign(s.things[0], { active: true, kind: BOOT, x: s.boatX, y: 40, vx: 0, ph: 0 });
for (let i = 0; i < 300 && s.carry < 0; i++) stepPesca(s, hold, DT);
for (let i = 0; i < 600 && s.phase !== 'idle'; i++) stepPesca(s, idle, DT);
assert.ok(s.events.includes('boot'));
assert.equal(s.score, 0);

// boat moves toward the target, hook drops only after arriving
s = initPesca(7, 'normal');
stepPesca(s, { down: true, targetX: 90, dir: 0 }, DT);
assert.equal(s.phase, 'idle', 'boat travels first');
for (let i = 0; i < 120; i++) stepPesca(s, { down: true, targetX: 90, dir: 0 }, DT);
assert.equal(s.phase, 'down');
assert.ok(Math.abs(s.boatX - 90) < 1.6);

// round ends once time is up and the hook is home
s = initPesca(8, 'normal', 3);
for (let i = 0; i < 600 && !s.over; i++) stepPesca(s, idle, DT);
assert.ok(s.over);
assert.equal(s.hookY, BOAT_Y + 4);
console.log('pesca ok');
