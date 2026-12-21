/** Run: npx tsx src/features/arcade/__checks__/burbujas.check.ts */
import { cellCenter, clampAim, COLS, DANGER_ROW, DIFF, floating, initGotitas, MAX_AIM, neighbors, placeAt, ROWS, rowLen, shoot, snap, swap, tracePath, W, type GotitasState } from '../games/burbujas/logic';

const fail = (m: string): never => {
  throw new Error(m);
};
const assert = {
  ok: (v: unknown, m = 'expected truthy') => void (v || fail(m)),
  equal: (a: unknown, b: unknown, m?: string) => void (a === b || fail(m ?? `${String(a)} !== ${String(b)}`)),
  deepEqual: (a: unknown, b: unknown, m?: string) => void (JSON.stringify(a) === JSON.stringify(b) || fail(m ?? 'not deep equal')),
};

const empty = (s: GotitasState): GotitasState => ({ ...s, grid: Array.from({ length: ROWS }, () => Array.from({ length: COLS }, () => -1)) });

// init: determinism, colors per difficulty, rows
for (const d of ['facil', 'normal', 'dificil'] as const) {
  const s = initGotitas(42, d);
  assert.deepEqual(s, initGotitas(42, d));
  const used = new Set(s.grid.flat().filter((v) => v >= 0));
  assert.ok([...used].every((v) => v < DIFF[d].colors), 'colors in range');
  assert.ok(s.grid.every((row, r) => (r < DIFF[d].rows ? row.slice(0, rowLen(r)).every((v) => v >= 0) : row.every((v) => v < 0))), 'rows filled');
  assert.ok(used.has(s.current), 'current color exists on board');
}

// neighbors are symmetric
for (let r = 0; r < ROWS; r++)
  for (let c = 0; c < rowLen(r); c++)
    for (const [a, b] of neighbors(r, c)) assert.ok(neighbors(a, b).some(([x, y]) => x === r && y === c), `symmetric ${r},${c} ↔ ${a},${b}`);
// neighbor centers are ~2 apart
for (const [a, b] of neighbors(3, 3)) {
  const p = cellCenter(3, 3, 0);
  const q = cellCenter(a, b, 0);
  assert.ok(Math.abs(Math.hypot(p.x - q.x, p.y - q.y) - 2) < 0.01, 'hex spacing');
}

// straight up into an empty board snaps to the top row
let s = empty(initGotitas(1, 'normal'));
const path = tracePath(s, 0);
assert.equal(path.cell?.r, 0);
assert.ok(path.length > 10);
// bounce: a wide angle touches a wall
const wide = tracePath(s, clampAim(-2));
assert.ok(wide.points.some((p) => p.x === 1 || p.x === W - 1), 'bounces off a wall');
assert.equal(clampAim(5), MAX_AIM);

// 3 in a row pops; hanging ones fall
s = empty(initGotitas(2, 'normal'));
s.grid[0][0] = 1;
s.grid[0][1] = 1;
s.grid[1][1] = 2; // hangs from (0,1) and (0,2)
s.grid[2][1] = 3; // hangs from (1,1)
s.current = 1;
const r = placeAt(s, { r: 0, c: 2 });
assert.equal(r.popped.length, 3, 'three popped');
// (1,1) odd row touches (0,1),(0,2): both gone → falls with (2,1)
assert.equal(r.dropped.length, 2, 'floating fall');
assert.equal(r.points, 3 * 10 + 2 * 20);
assert.equal(floating(r.state.grid).length, 0);
assert.ok(r.state.won, 'cleared board wins');

// two don't pop; dry shots lower the ceiling
s = empty(initGotitas(3, 'normal'));
s.grid[0][0] = 0;
s.grid[0][5] = 4;
s.current = 0;
const st0 = placeAt(s, { r: 0, c: 1 }).state;
assert.equal(st0.grid[0][1], 0);
assert.equal(st0.dry, 1);
let st = st0;
st = { ...st, dry: DIFF.normal.every - 1, current: 3 };
const low = placeAt(st, snap(st, 15, 1));
assert.ok(low.lowered, 'ceiling lowered');
assert.equal(low.state.drop, 1);
assert.equal(low.state.dry, 0);


// reaching the danger row loses
s = empty(initGotitas(4, 'normal'));
s.grid[0][0] = 0;
s.drop = DANGER_ROW - 1;
s.current = 1;
const lose = placeAt(s, { r: 1, c: 0 });
assert.ok(lose.state.over && !lose.state.won, 'lost at danger row');

// shoot is pure and deterministic
const g = initGotitas(9, 'facil');
assert.deepEqual(shoot(g, 0.3).state, shoot(g, 0.3).state);
assert.equal(g.shots, 0, 'input not mutated');
assert.deepEqual(swap(swap(g)), g);

// a full random game always ends
let game = initGotitas(77, 'normal');
for (let i = 0; i < 400 && !game.over; i++) game = shoot(game, Math.sin(i * 1.7) * 1.2).state;
assert.ok(game.over, 'game ends');
console.log('burbujas ok', { shots: game.shots, won: game.won, score: game.score });
