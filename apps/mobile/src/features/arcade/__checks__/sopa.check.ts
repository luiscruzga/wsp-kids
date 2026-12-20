import { generate, lineCells, matchSelection, snapLine, THEMES } from '../games/sopa/logic';
import type { Difficulty } from '../types';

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


for (const theme of Object.keys(THEMES))
  for (const d of ['facil', 'normal', 'dificil'] as Difficulty[])
    for (let seed = 1; seed < 40; seed++) {
      const s = generate(theme, d, seed);
      assert.equal(s.grid.length, s.size * s.size);
      assert.ok(s.grid.every((c) => c.length === 1));
      for (const w of s.words) {
        assert.equal(w.cells.map((c) => s.grid[c]).join(''), w.word);
        assert.deepEqual(lineCells(s.size, w.cells[0], w.cells[w.cells.length - 1]), w.cells);
        assert.ok(matchSelection(s, w.cells) >= 0);
        assert.ok(matchSelection(s, w.cells.slice().reverse()) >= 0);
      }
      if (d === 'facil') for (const w of s.words) { const step = w.cells[1] - w.cells[0]; assert.ok(step === 1 || step === s.size); }
    }
assert.equal(lineCells(10, 0, 12), null);
assert.deepEqual(lineCells(10, 0, 22), [0, 11, 22]);
assert.deepEqual(snapLine(10, 0, 3.4, 0.6), [0, 1, 2, 3]);
assert.deepEqual(snapLine(10, 0, 2.6, 2.4), [0, 11, 22]);
console.log('sopa ok');
