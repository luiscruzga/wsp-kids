import { game } from '../games/memorice/logic';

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


const P = (n: number) => Array.from({ length: n }, (_, i) => ({ name: `J${i}`, emoji: '🐼', color: '#000' }));
for (const v of ['12', '16', '20', '24']) {
  const s = game.initialState(P(2), 5, { difficulty: 'normal', variant: v });
  assert.equal(s.cards.length, Number(v));
  const counts = new Map<number, number>();
  s.cards.forEach((c) => counts.set(c, (counts.get(c) ?? 0) + 1));
  assert.ok([...counts.values()].every((c) => c === 2));
}
// determinism
assert.deepEqual(game.initialState(P(2), 9, { difficulty: 'normal', variant: '16' }), game.initialState(P(2), 9, { difficulty: 'normal', variant: '16' }));

let s = game.initialState(P(2), 7, { difficulty: 'normal', variant: '12' });
// preview: everyone looks first, nobody can flip until the system ends it
assert.ok(s.peek); assert.equal(game.currentPlayer(s), -1);
assert.equal(game.autoStep!(s)!.delayMs, 4000);
assert.equal(game.reduce(s, { type: 'flip', i: 0 }, 0), s, 'no flips during preview');
s = game.reduce(s, { type: 'endPeek' }, -1);
assert.equal(game.currentPlayer(s), 0);
// timings by difficulty
assert.ok(game.initialState(P(1), 1, { difficulty: 'facil', variant: '24' }).previewMs! > game.initialState(P(1), 1, { difficulty: 'dificil', variant: '12' }).previewMs!);
// hint: shows a real pair, then hides, and uses one hint
{
  const h = game.reduce(s, { type: 'hint' }, 0);
  assert.equal(h.hint!.length, 2); assert.equal(h.cards[h.hint![0]], h.cards[h.hint![1]]);
  assert.equal(h.hintsLeft, (s.hintsLeft ?? 0) - 1); assert.equal(game.currentPlayer(h), -1);
  const back = game.reduce(h, { type: 'endHint' }, -1);
  assert.equal(back.hint!.length, 0); assert.equal(game.currentPlayer(back), 0);
}
// wrong player ignored
assert.equal(game.reduce(s, { type: 'flip', i: 0 }, 1), s);
const a = 0; const mate = s.cards.findIndex((c, i) => i !== a && c === s.cards[a]); const other = s.cards.findIndex((c) => c !== s.cards[a]);
// mismatch: turn passes after auto hide
let m = game.reduce(game.reduce(s, { type: 'flip', i: a }, 0), { type: 'flip', i: other }, 0);
assert.equal(game.currentPlayer(m), -1);
assert.equal(game.autoStep!(m)!.delayMs, 1600, 'wrong pair stays visible long enough');
assert.equal(game.reduce(m, { type: 'hide' }, 0), m, 'only system can hide');
m = game.reduce(m, { type: 'hide' }, -1);
assert.equal(game.currentPlayer(m), 1);
// match: same player continues and scores
s = game.reduce(game.reduce(s, { type: 'flip', i: a }, 0), { type: 'flip', i: mate }, 0);
assert.equal(s.scores[0], 1); assert.equal(game.currentPlayer(s), 0);

// full CPU vs CPU games terminate for every difficulty
for (const d of ['facil', 'normal', 'dificil'] as const) {
  for (let seed = 1; seed < 20; seed++) {
    let g = game.initialState(P(3), seed, { difficulty: d, variant: '24' });
    let guard = 0;
    while (!game.outcome(g) && guard++ < 5000) {
      const auto = game.autoStep!(g);
      if (auto) { g = game.reduce(g, auto.action, -1); continue; }
      const cur = game.currentPlayer(g);
      const mv = game.cpuMove(g, d, seed * 31 + guard)!;
      const next = game.reduce(g, mv, cur);
      assert.notEqual(next, g, 'cpu move legal');
      g = next;
    }
    const o = game.outcome(g)!;
    assert.ok(o);
    assert.equal(g.scores.reduce((x, y) => x + y, 0), 12);
  }
}
// perfect-memory CPU solo beats forgetful one on average
const avg = (d: 'facil' | 'dificil') => {
  let total = 0;
  for (let seed = 1; seed < 30; seed++) {
    let g = game.initialState(P(1), seed, { difficulty: d, variant: '16' });
    let k = 0;
    while (!game.outcome(g)) { const au = game.autoStep!(g); g = au ? game.reduce(g, au.action, -1) : game.reduce(g, game.cpuMove(g, d, seed + k++)!, 0); }
    total += g.moves;
  }
  return total / 29;
};
assert.ok(avg('dificil') < avg('facil'));
console.log('memorice ok');
