import { EMPTY, game, initialBoard, movesFor, type DamasState } from '../games/damas/logic';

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
const at = (r: number, c: number) => r * 8 + c;
const blank = (): DamasState => ({ board: Array(64).fill(EMPTY), turn: 0, chain: null, quiet: 0, last: null, moves: 0, seed: 1 });

assert.equal(initialBoard().filter((p) => p >= 0).length, 24);
const s0 = game.initialState(P, 1, { difficulty: 'normal' });
assert.equal(game.legalMoves(s0).length, 7);
assert.equal(game.reduce(s0, { from: at(5, 0), to: at(4, 1) }, 1), s0, 'wrong player');

// Forced capture: only the capture is legal
let s = blank();
s.board[at(5, 2)] = 0;
s.board[at(4, 3)] = 2;
s.board[at(6, 7)] = 0;
s.board[at(0, 1)] = 2;
let ms = movesFor(s);
assert.equal(ms.length, 1);
assert.deepEqual([ms[0].from, ms[0].to, ms[0].captured], [at(5, 2), at(3, 4), at(4, 3)]);
assert.equal(game.reduce(s, { from: at(6, 7), to: at(5, 6) }, 0), s, 'non-capture rejected when capture exists');

// Multi-jump: same player continues with the same piece
s = blank();
s.board[at(6, 1)] = 0;
s.board[at(5, 2)] = 2;
s.board[at(3, 4)] = 2;
s.board[at(0, 7)] = 2;
s = game.reduce(s, { from: at(6, 1), to: at(4, 3) }, 0);
assert.equal(s.turn, 0);
assert.equal(s.chain, at(4, 3));
assert.equal(s.board[at(5, 2)], EMPTY);
assert.equal(game.legalMoves(s).length, 1);
s = game.reduce(s, { from: at(4, 3), to: at(2, 5) }, 0);
assert.equal(s.turn, 1);
assert.equal(s.chain, null);

// Promotion (crowning ends the turn)
s = blank();
s.board[at(1, 2)] = 0;
s.board[at(7, 0)] = 2;
s = game.reduce(s, { from: at(1, 2), to: at(0, 1) }, 0);
assert.equal(s.board[at(0, 1)], 1, 'became a dama');
// king moves backwards
s = { ...s, turn: 0 };
assert.ok(game.legalMoves(s).some((m) => m.from === at(0, 1) && m.to === at(1, 2)));

// No pieces → loses
s = blank();
s.board[at(5, 2)] = 0;
s.turn = 1;
assert.deepEqual(game.outcome(s)?.winners, [0]);

// CPU vs CPU terminates
for (const d of ['facil', 'normal', 'dificil'] as const) {
  let worst = 0;
  for (let seed = 0; seed < 3; seed++) {
    let st = game.initialState(P, seed, { difficulty: d });
    let k = 0;
    while (!game.outcome(st) && k++ < 400) {
      const t0 = performance.now();
      const m = game.cpuMove(st, d, seed * 11 + k)!;
      worst = Math.max(worst, performance.now() - t0);
      const next = game.reduce(st, m, game.currentPlayer(st));
      assert.notEqual(next, st, 'cpu move is legal');
      st = next;
    }
    assert.ok(game.outcome(st), `game ends (${d})`);
  }
  (globalThis as unknown as { console: { log: (...a: unknown[]) => void } }).console.log(`damas ${d}: worst move ${worst.toFixed(1)}ms`);
}
(globalThis as unknown as { console: { log: (...a: unknown[]) => void } }).console.log('damas ok');
