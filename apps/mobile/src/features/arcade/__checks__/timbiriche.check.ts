import { boxEdges, game, hCount } from '../games/timbiriche/logic';

// Minimal assert (no @types/node in the app).
const assert = {
  ok(v: unknown, msg = 'assertion failed') {
    if (!v) throw new Error(msg);
  },
  equal(a: unknown, b: unknown, msg?: string) {
    if (a !== b) throw new Error(msg ?? `expected ${String(b)}, got ${String(a)}`);
  },
  notEqual(a: unknown, b: unknown, msg?: string) {
    if (a === b) throw new Error(msg ?? `did not expect ${String(b)}`);
  },
  deepEqual(a: unknown, b: unknown, msg?: string) {
    if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error(msg ?? `expected ${JSON.stringify(b)}, got ${JSON.stringify(a)}`);
  },
};


const P = (n: number) => Array.from({ length: n }, (_, i) => ({ name: `P${i}`, emoji: 'x', color: 'c' }));
let s = game.initialState(P(3), 1, { difficulty: 'normal', variant: '3' });
assert.equal(s.n, 3);
assert.equal(s.lines.length, hCount(3) * 2);
const edges = boxEdges(3, 0);
// three sides by rotating players, 4th completes for the player whose turn it is
s = game.reduce(s, { line: edges[0] }, 0);
assert.equal(s.turn, 1);
s = game.reduce(s, { line: edges[1] }, 1);
s = game.reduce(s, { line: edges[2] }, 2);
assert.equal(s.turn, 0);
assert.equal(game.reduce(s, { line: edges[0] }, 0), s, 'drawn line rejected');
assert.equal(game.reduce(s, { line: edges[3] }, 1), s, 'wrong player rejected');
s = game.reduce(s, { line: edges[3] }, 0);
assert.equal(s.boxes[0], 0);
assert.deepEqual(s.scores, [1, 0, 0]);
assert.equal(s.turn, 0, 'extra turn after closing');

// Full CPU games: scores sum to boxes and outcome ranks correctly
for (const d of ['facil', 'normal', 'dificil'] as const)
  for (const n of ['3', '4', '5'])
    for (let seed = 0; seed < 4; seed++) {
      let st = game.initialState(P(2 + (seed % 3)), seed, { difficulty: d, variant: n });
      let k = 0;
      while (!game.outcome(st) && k++ < 200) st = game.reduce(st, game.cpuMove(st, d, seed * 13 + k)!, game.currentPlayer(st));
      const o = game.outcome(st)!;
      assert.ok(o);
      assert.equal(st.scores.reduce((a, b) => a + b, 0), st.n * st.n);
      if (!o.draw) assert.equal(st.scores[o.ranking![0]], Math.max(...st.scores));
    }
// Hard vs easy should win most of the time
let hardWins = 0;
for (let seed = 0; seed < 30; seed++) {
  let st = game.initialState(P(2), seed, { difficulty: 'normal', variant: '4' });
  let k = 0;
  while (!game.outcome(st)) {
    const cur = game.currentPlayer(st);
    st = game.reduce(st, game.cpuMove(st, cur === 0 ? 'dificil' : 'facil', seed * 17 + k++)!, cur);
  }
  if (game.outcome(st)!.winners.includes(0)) hardWins++;
}
(globalThis as unknown as { console: { log: (...a: unknown[]) => void } }).console.log(`timbiriche ok (hard beat easy ${hardWins}/30)`);
assert.ok(hardWins >= 20);
