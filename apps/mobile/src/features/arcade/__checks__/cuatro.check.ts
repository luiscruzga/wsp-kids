import { bestColumn, COLS, findWin, game, WINDOWS } from '../games/cuatro/logic';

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
assert.equal(WINDOWS.length, 69);
const empty = () => Array(42).fill(-1);
const put = (cells: [number, number][], v: number) => {
  const b = empty();
  for (const [r, c] of cells) b[r * COLS + c] = v;
  return b;
};
assert.equal(findWin(put([[5, 0], [5, 1], [5, 2], [5, 3]], 0))?.winner, 0); // horizontal
assert.equal(findWin(put([[2, 6], [3, 6], [4, 6], [5, 6]], 1))?.winner, 1); // vertical
assert.equal(findWin(put([[5, 0], [4, 1], [3, 2], [2, 3]], 0))?.winner, 0); // diagonal /
assert.equal(findWin(put([[0, 0], [1, 1], [2, 2], [3, 3]], 1))?.winner, 1); // diagonal \
assert.equal(findWin(put([[5, 0], [5, 1], [5, 2]], 0)), null);

// gravity + illegal
let s = game.initialState(P, 3, { difficulty: 'normal' });
const t = s.turn;
s = game.reduce(s, { col: 2 }, t);
assert.equal(s.board[5 * COLS + 2], t);
assert.equal(game.reduce(s, { col: 2 }, t), s, 'wrong player rejected');
let f = s;
for (let i = 0; i < 5; i++) f = game.reduce(f, { col: 2 }, f.turn);
assert.equal(game.reduce(f, { col: 2 }, f.turn), f, 'full column rejected');

// CPU takes the win / blocks
const winB = put([[5, 0], [5, 1], [5, 2]], 0);
assert.equal(bestColumn(winB, 0, 3, 1), 3);
assert.equal(bestColumn(winB, 1, 3, 1), 3);

// timing + termination
for (const d of ['facil', 'normal', 'dificil'] as const) {
  let worst = 0;
  for (let seed = 0; seed < 6; seed++) {
    let st = game.initialState(P, seed, { difficulty: d });
    let n = 0;
    while (!game.outcome(st) && n++ < 60) {
      const t0 = performance.now();
      const m = game.cpuMove(st, d, seed * 7 + n)!;
      worst = Math.max(worst, performance.now() - t0);
      st = game.reduce(st, m, game.currentPlayer(st));
    }
    assert.ok(game.outcome(st));
  }
  (globalThis as unknown as { console: { log: (...a: unknown[]) => void } }).console.log(`cuatro ${d}: worst move ${worst.toFixed(1)}ms`);
}
(globalThis as unknown as { console: { log: (...a: unknown[]) => void } }).console.log('cuatro ok');
