/* Run: npx tsx src/features/arcade/__checks__/fusion.check.ts */
import { canMove, move, newGame, undo, type FusionState, type FusionTile } from '../games/fusion/logic';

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

const t = (v: number, id: number): FusionTile => ({ id, v });
const board = (vals: number[]): FusionState => ({ ...newGame(4, 1), grid: vals.map((v, i) => (v ? t(v, i + 1) : null)), nextId: 100, best: Math.max(...vals) });

// merge left: [1,1,1,1] → [2,2,_,_]
let s = board([1, 1, 1, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]);
let m = move(s, 'left');
assert.equal(m.grid[0]?.v, 2);
assert.equal(m.grid[1]?.v, 2);
assert.equal(m.grid[2], null);
assert.equal(m.score, 8);
assert.equal(m.grid.filter(Boolean).length, 3, 'one spawn');
// no double merge in one move: [2,1,1,_] left → [2,2,_,_]
s = board([2, 1, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]);
m = move(s, 'left');
assert.equal(m.grid[0]?.v, 2);
assert.equal(m.grid[1]?.v, 2);
// right
s = board([1, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]);
m = move(s, 'right');
assert.equal(m.grid[3]?.v, 2);
// up / down
s = board([1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0]);
assert.equal(move(s, 'up').grid[0]?.v, 2);
assert.equal(move(s, 'down').grid[12]?.v, 2);
// no-op move returns same state
s = board([1, 2, 1, 2, 2, 1, 2, 1, 1, 2, 1, 2, 2, 1, 2, 1]);
assert.equal(move(s, 'left'), s);
assert.equal(canMove(s), false);
// undo
s = newGame(4, 5);
const a = move(s, 'left') === s ? move(s, 'right') : move(s, 'left');
const u = undo(a);
assert.deepEqual(u.grid.map((x) => x?.v ?? 0), s.grid.map((x) => x?.v ?? 0));
assert.equal(u.undosLeft, 2);
// target
s = board([7, 7, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]);
m = move(s, 'left');
assert.equal(m.reachedTarget, true);
// determinism
assert.deepEqual(newGame(5, 9), newGame(5, 9));
// random playout terminates
let g = newGame(4, 3);
const dirs = ['left', 'up', 'right', 'down'] as const;
for (let i = 0; i < 5000 && g.status === 'playing'; i++) {
  const n = move(g, dirs[i % 4]);
  g = n === g ? move(g, dirs[(i + 1) % 4]) : n;
}
console.log(`playout: best ${g.best}, score ${g.score}, status ${g.status}`);
console.log('fusion ok');
