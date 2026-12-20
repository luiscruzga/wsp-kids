import { chord, countAround, createBoard, neighbors, reveal, toggleFlag } from '../games/bombitas/logic';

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


for (const size of ['chico', 'medio', 'grande']) {
  for (let seed = 1; seed < 60; seed++) {
    const b = createBoard(size, seed);
    const first = (seed * 7) % (b.cols * b.rows);
    const s = reveal(b, first);
    assert.notEqual(s.status, 'lost', 'first tap safe');
    assert.equal(s.mines!.filter(Boolean).length, b.mineCount);
    assert.equal(countAround(s, first), 0, 'first tap opens an area');
    assert.ok(s.revealed.filter(Boolean).length > 1);
    for (const j of neighbors(s, first)) assert.ok(!s.mines![j]);
  }
}
// win by revealing all safe cells
let s = reveal(createBoard('chico', 42), 0);
for (let i = 0; i < 64; i++) if (!s.mines![i]) s = reveal(s, i);
assert.equal(s.status, 'won');
// lose
s = reveal(createBoard('chico', 43), 0);
const mine = s.mines!.findIndex(Boolean);
assert.equal(reveal(s, mine).status, 'lost');
// flags block reveal; illegal returns same object
const f = toggleFlag(s, mine);
assert.equal(reveal(f, mine), f);
assert.equal(chord(s, 0), s);
console.log('bombitas ok');
