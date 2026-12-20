import { game, lineWinner } from '../games/gato/logic';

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


const P = [{ name: 'A', emoji: 'a', color: 'x' }, { name: 'B', emoji: 'b', color: 'y' }];

// winner detection
assert.equal(lineWinner([0, 0, 0, null, null, null, null, null, null])?.winner, 0);
assert.equal(lineWinner([1, null, null, null, 1, null, null, null, 1])?.winner, 1);
assert.equal(lineWinner([0, 1, 0, 1, 0, 1, 1, 0, 1]), null);

// wrong player / occupied → same state
let s = game.initialState(P, 1, { difficulty: 'normal' });
assert.equal(game.reduce(s, { cell: 0 }, 1 - s.turn), s);
const s1 = game.reduce(s, { cell: 0 }, s.turn);
assert.notEqual(s1, s);
assert.equal(game.reduce(s1, { cell: 0 }, s1.turn), s1);

// Exhaustive: hard CPU never loses against every possible opponent sequence (both as first and second).
let leaves = 0;
function explore(st: typeof s, cpu: number) {
  const o = game.outcome(st);
  if (o) {
    leaves++;
    assert.ok(o.draw || o.winners[0] === cpu, 'hard CPU lost');
    return;
  }
  const cur = game.currentPlayer(st);
  if (cur === cpu) {
    explore(game.reduce(st, game.cpuMove(st, 'dificil', leaves)!, cpu), cpu);
  } else {
    for (const m of game.legalMoves(st)) explore(game.reduce(st, m, cur), cpu);
  }
}
for (const seed of [1, 2, 3, 4]) {
  const st = game.initialState(P, seed, { difficulty: 'dificil' });
  explore(st, 0);
  explore(st, 1);
}
// CPU-vs-CPU terminates for all difficulties
for (const d of ['facil', 'normal', 'dificil'] as const)
  for (let seed = 0; seed < 20; seed++) {
    let st = game.initialState(P, seed, { difficulty: d });
    let n = 0;
    while (!game.outcome(st) && n++ < 20) st = game.reduce(st, game.cpuMove(st, d, seed * 31 + n)!, game.currentPlayer(st));
    assert.ok(game.outcome(st));
  }
(globalThis as unknown as { console: { log: (...a: unknown[]) => void } }).console.log(`gato ok (${leaves} games explored)`);
