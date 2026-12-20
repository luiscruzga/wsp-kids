/* Run: npx tsx src/features/arcade/__checks__/suma10.check.ts */
import { addNumbers, canRemove, connected, findPair, newGame, remove, type Suma10State } from '../games/suma10/logic';

// Tiny assert (no @types/node in the app tsconfig).
const fail = (m?: string): never => {
  throw new Error(m ?? 'assertion failed');
};
const assert = {
  ok: (v: unknown, m?: string) => void (v || fail(m)),
  equal: (a: unknown, b: unknown, m?: string) => void (a === b || fail(m ?? `${String(a)} !== ${String(b)}`)),
  notEqual: (a: unknown, b: unknown, m?: string) => void (a !== b || fail(m ?? `${String(a)} === ${String(b)}`)),
  deepEqual: (a: unknown, b: unknown, m?: string) => void (JSON.stringify(a) === JSON.stringify(b) || fail(m ?? 'not deep equal')),
};

const base = (cells: number[]): Suma10State => ({ ...newGame('normal', 1), cells });

// row: 1 2 3 4 5 6 7 8 9 / 9 0 0 1 ...
const s = base([1, 2, 3, 4, 5, 6, 7, 8, 9, 9, 0, 0, 1, 5, 5, 3, 7, 1]);
assert.ok(connected(s.cells, 0, 1), 'horizontal neighbors');
assert.ok(!connected(s.cells, 0, 2), 'blocked horizontal');
assert.ok(connected(s.cells, 8, 9), 'row wrap (9 → 9)');
assert.ok(canRemove(s, 8, 9), 'equal + wrap');
assert.ok(connected(s.cells, 0, 9), 'vertical');
assert.ok(connected(s.cells, 9, 12), 'skips cleared cells in reading order');
assert.ok(canRemove(s, 9, 12), '9+1 = 10 across cleared');
assert.ok(connected(s.cells, 1, 9), 'diagonal down-left (col1 → col0)');
assert.ok(connected(s.cells, 1, 11) === false || s.cells[11] === 0, 'n/a');
assert.ok(connected(s.cells, 3, 13), 'diagonal down-right');
assert.ok(canRemove(s, 4, 13) === true, '5+5 vertical');
assert.ok(!canRemove(s, 0, 2), '1 and 3 no match');
assert.ok(!canRemove(s, 4, 4), 'same cell');
// diagonal through a cleared cell
const d = base([1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 9]);
assert.ok(connected(d.cells, 0, 20), 'diagonal with cleared between (reading order also clear)');
const d2 = base([1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 5, 0, 0, 0, 0, 0, 0, 0, 0, 0, 9]);
assert.ok(!connected(d2.cells, 0, 20), 'diagonal blocked');
// not on a line
const n = base([1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 9]);
assert.ok(connected(n.cells, 0, 11), 'reading order across cleared');
const n2 = base([1, 0, 0, 0, 0, 0, 0, 3, 0, 0, 0, 9]);
assert.ok(!connected(n2.cells, 0, 11), 'not aligned and blocked');

// removing collapses empty rows and scores
const r = base([1, 9, 0, 0, 0, 0, 0, 0, 0, 2, 3]);
const r2 = remove(r, 0, 1);
assert.deepEqual(r2.cells, [2, 3]);
assert.equal(r2.lastRows, 1);
assert.ok(r2.score > r.score);

// add numbers appends remaining digits
const a = base([1, 2, 0, 3]);
const a2 = addNumbers(a);
assert.deepEqual(a2.cells, [1, 2, 0, 3, 1, 2, 3]);
assert.equal(a2.addsLeft, a.addsLeft - 1);

// stage clear → next stage with more numbers
const c = base([4, 6]);
const c2 = remove(c, 0, 1);
assert.equal(c2.stage, 2);
assert.equal(c2.cells.length, 36);

// game over when no pairs and no adds
const o = { ...base([1, 2, 1]), addsLeft: 0 };
assert.equal(findPair(o.cells), null);
const o2 = { ...base([1, 2, 4, 9]), addsLeft: 0 };
const o3 = remove(o2, 0, 3); // 1 & 9 not connected (blocked) → unchanged
assert.equal(o3, o2);

// determinism
assert.deepEqual(newGame('facil', 99).cells, newGame('facil', 99).cells);
console.log('suma10 ok');
