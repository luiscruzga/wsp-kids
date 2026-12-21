import { GROUND, initRun, jump, PANDI_X, stepRun } from '../games/pandi-salta/logic';

// Tiny assert (the app has no @types/node). Run with: npx tsx <this file>
const fail = (m: string): never => {
  throw new Error(m);
};
const assert = {
  ok: (v: unknown, m = "expected truthy") => void (v || fail(m)),
  equal: (a: unknown, b: unknown, m?: string) => void (a === b || fail(m ?? `${String(a)} !== ${String(b)}`)),
  deepEqual: (a: unknown, b: unknown, m?: string) => void (JSON.stringify(a) === JSON.stringify(b) || fail(m ?? "not deep equal")),
};

const dt = 1 / 60;
// jump goes up and lands, double jump allowed once
let s = initRun(1, 'normal');
s.obsIn = 999;
s.pickIn = 999;
jump(s);
assert.ok(!s.onGround && s.vy < 0);
jump(s);
assert.equal(s.jumps, 2);
const vy = s.vy;
jump(s);
assert.equal(s.vy, vy, 'no triple jump');
for (let i = 0; i < 120; i++) stepRun(s, dt);
assert.ok(s.onGround && s.y === GROUND, 'lands');
assert.ok(s.events.some((e) => e.type === 'land'));
// a stump in front costs a life, then invulnerability
s = initRun(2, 'facil');
assert.equal(s.lives, 3);
s.obsIn = 999;
s.pickIn = 999;
s.obstacles[0] = { active: true, kind: 0, x: PANDI_X + 3, y: GROUND, phase: 0 };
stepRun(s, dt);
assert.equal(s.lives, 2);
assert.ok(s.invuln > 0);
// pickups score
s.events.length = 0;
s.pickups[0] = { active: true, kind: 1, x: PANDI_X, y: GROUND - 6 };
const before = s.score;
stepRun(s, dt);
assert.ok(s.score >= before + 25);
assert.ok(s.events.some((e) => e.type === 'coin'));
// game over on dificil after one hit
s = initRun(3, 'dificil');
s.obstacles[0] = { active: true, kind: 1, x: PANDI_X, y: GROUND, phase: 0 };
stepRun(s, dt);
assert.ok(s.over && s.events.some((e) => e.type === 'over'));
// deterministic
const a = initRun(9, 'normal');
const b = initRun(9, 'normal');
for (let i = 0; i < 1200; i++) {
  if (i % 50 === 0) {
    jump(a);
    jump(b);
  }
  stepRun(a, dt);
  stepRun(b, dt);
}
assert.deepEqual(a, b);
// facil is slower than dificil
assert.ok(initRun(1, 'facil').speed < initRun(1, 'dificil').speed);
console.log('pandi-salta ok');
