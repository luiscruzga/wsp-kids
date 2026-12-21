import { DIFF, drop, floors, initTower, stepTower, topOf, towerRanking } from '../games/torre/logic';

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
// perfect drop keeps the width
let s = initTower(1, 1, 'normal');
s.mx = topOf(s.towers[0]).x;
drop(s);
assert.equal(floors(s.towers[0]), 1);
assert.equal(topOf(s.towers[0]).w, DIFF.normal.base);
assert.ok(s.events.some((e) => e.type === 'perfect'));
// off-center drop trims
s.events.length = 0;
s.mx = topOf(s.towers[0]).x + 10;
drop(s);
assert.equal(topOf(s.towers[0]).w, DIFF.normal.base - 10);
assert.ok(s.events.some((e) => e.type === 'trim' && Math.abs(e.w - 10) < 1e-6));
// three perfects grow it back
for (let i = 0; i < 3; i++) {
  s.mx = topOf(s.towers[0]).x;
  drop(s);
}
assert.ok(topOf(s.towers[0]).w > DIFF.normal.base - 10);
// a complete miss ends a solo game
s.mx = topOf(s.towers[0]).x + 90;
drop(s);
assert.ok(s.over && s.towers[0].out);
// slide stays near the field
s = initTower(1, 2, 'facil');
for (let i = 0; i < 600; i++) stepTower(s, dt);
assert.ok(s.mx > 0 && s.mx < 100);
// turnos alternate and rank by height
s = initTower(3, 3, 'normal');
assert.equal(s.current, 0);
s.mx = topOf(s.towers[0]).x;
drop(s);
assert.equal(s.current, 1);
s.mx = 500;
drop(s); // player 1 misses
assert.ok(s.towers[1].out);
assert.equal(s.current, 2);
s.mx = topOf(s.towers[2]).x;
drop(s);
assert.equal(s.current, 0, 'skips players who are out');
assert.equal(towerRanking(s)[2], 1);
console.log('torre ok');
