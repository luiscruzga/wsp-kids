import { isSolvable, isSolved, shuffled, slide, slideCount, solved } from '../games/deslizante/logic';

// Tiny assert helpers (no @types/node in the app tsconfig).
const fail = (m?: string): never => {
  throw new Error(m ?? 'assertion failed');
};
const assert = {
  ok: (c: unknown, m?: string) => void (c || fail(m)),
  equal: (a: unknown, b: unknown, m?: string) => void (a === b || fail(m ?? `${String(a)} !== ${String(b)}`)),
  notEqual: (a: unknown, b: unknown, m?: string) => void (a !== b || fail(m ?? 'values are equal')),
  deepEqual: (a: unknown, b: unknown, m?: string) => void (JSON.stringify(a) === JSON.stringify(b) || fail(m ?? `${JSON.stringify(a)} != ${JSON.stringify(b)}`)),
};


for (const n of [3, 4]) {
  assert.ok(isSolvable(solved(n), n));
  for (let seed = 1; seed < 100; seed++) {
    const t = shuffled(n, seed);
    assert.ok(!isSolved(t));
    assert.ok(isSolvable(t, n), `solvable ${n} ${seed}`);
    assert.deepEqual([...t].sort((a, b) => a - b), Array.from({ length: n * n }, (_, i) => i));
  }
}
// unsolvable swap detected
const bad = solved(3); [bad[0], bad[1]] = [bad[1], bad[0]];
assert.ok(!isSolvable(bad, 3));
// multi-slide in a row
const t = solved(3); // gap at 8
assert.deepEqual(slide(t, 3, 6), [1, 2, 3, 4, 5, 6, 0, 7, 8]);
assert.equal(slideCount(t, 3, 6), 2);
assert.equal(slide(t, 3, 0), null);
assert.deepEqual(slide(t, 3, 2), [1, 2, 0, 4, 5, 3, 7, 8, 6]);
console.log('deslizante ok');
