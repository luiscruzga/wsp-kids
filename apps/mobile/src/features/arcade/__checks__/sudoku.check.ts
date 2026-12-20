/* Run: npx tsx src/features/arcade/__checks__/sudoku.check.ts */
import { countSolutions, generate, hint, newGame, peers, place, toggleNote, type SudokuSize } from '../games/sudoku/logic';
import type { Difficulty } from '../types';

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

for (const n of [4, 6, 9] as SudokuSize[]) {
  for (const d of ['facil', 'normal', 'dificil'] as Difficulty[]) {
    for (let seed = 1; seed <= 5; seed++) {
      const t0 = Date.now();
      const { puzzle, solution } = generate(n, d, seed * 977 + n);
      const ms = Date.now() - t0;
      assert.ok(ms < 1500, `slow generate ${n} ${d}: ${ms}ms`);
      // solution valid
      solution.forEach((v, i) => {
        assert.ok(v >= 1 && v <= n);
        for (const p of peers(n)[i]) assert.notEqual(solution[p], v, `peer conflict ${n}`);
      });
      // givens match solution and unique
      puzzle.forEach((v, i) => v && assert.equal(v, solution[i]));
      assert.equal(countSolutions(puzzle.slice(), n, 2), 1, `not unique ${n} ${d}`);
    }
  }
}
// determinism
assert.deepEqual(generate(9, 'normal', 42), generate(9, 'normal', 42));

// gameplay
let s = newGame(4, 'dificil', 7);
const empty = s.puzzle.findIndex((v) => !v);
const wrong = (s.solution[empty] % 4) + 1;
s = toggleNote(s, empty, 2);
assert.equal(s.notes[empty], 1 << 2);
s = place(s, empty, wrong);
assert.equal(s.mistakes, 1);
assert.equal(s.notes[empty], 0);
s = place(s, empty, s.solution[empty]);
assert.equal(s.values[empty], s.solution[empty]);
const locked = place(s, empty, wrong);
assert.equal(locked, s, 'correct cells are locked');
// givens can't change
const given = s.puzzle.findIndex((v) => v);
assert.equal(place(s, given, 1), s);
// hints solve the rest
while (s.status === 'playing' && s.hintsLeft > 0) s = hint(s, null)!.state;
for (let i = 0; i < s.values.length && s.status === 'playing'; i++) if (s.values[i] !== s.solution[i]) s = place(s, i, s.solution[i]);
assert.equal(s.status, 'won');
// 3 mistakes lose on difícil
let l = newGame(9, 'dificil', 3);
const e = l.puzzle.findIndex((v) => !v);
for (const v of [1, 2, 3, 4, 5, 6, 7, 8, 9].filter((v) => v !== l.solution[e]).slice(0, 3)) l = place(l, e, v);
assert.equal(l.status, 'lost');

const t = Date.now();
generate(9, 'dificil', 12345);
console.log(`9x9 difícil generated in ${Date.now() - t}ms`);
console.log('sudoku ok');
