import { COLS, DX, DY, initMaze, isWall, MAZES, posOf, ROWS, setWant, stepMaze } from '../games/laberinto/logic';

// Tiny assert (the app has no @types/node). Run with: npx tsx <this file>
const fail = (m: string): never => {
  throw new Error(m);
};
const assert = {
  ok: (v: unknown, m = "expected truthy") => void (v || fail(m)),
  equal: (a: unknown, b: unknown, m?: string) => void (a === b || fail(m ?? `${String(a)} !== ${String(b)}`)),
  deepEqual: (a: unknown, b: unknown, m?: string) => void (JSON.stringify(a) === JSON.stringify(b) || fail(m ?? "not deep equal")),
};

const dt = 1 / 60;
// maze shape + every star reachable from Pandi's start
MAZES.forEach((m, mi) => {
  assert.equal(m.length, ROWS, `maze ${mi} rows`);
  m.forEach((r, y) => assert.equal(r.length, COLS, `maze ${mi} row ${y}`));
  let start = { x: 0, y: 0 };
  m.forEach((r, y) => [...r].forEach((c, x) => c === 'P' && (start = { x, y })));
  const seen = new Set<string>([`${start.x},${start.y}`]);
  const q = [start];
  while (q.length) {
    const c = q.shift()!;
    for (let d = 0; d < 4; d++) {
      const nx = c.x + DX[d];
      const ny = c.y + DY[d];
      const ch = m[ny]?.[nx];
      if (!ch || ch === '#' || ch === 'N' || seen.has(`${nx},${ny}`)) continue;
      seen.add(`${nx},${ny}`);
      q.push({ x: nx, y: ny });
    }
  }
  m.forEach((r, y) => [...r].forEach((c, x) => (c === '.' || c === 'o') && assert.ok(seen.has(`${x},${y}`), `maze ${mi} item ${x},${y} unreachable`)));
});
// Pandi moves, eats stars and never enters walls
let s = initMaze(4, 'facil');
assert.equal(s.nubis.length, 2);
const stars0 = s.starsLeft;
for (let i = 0; i < 60 * 8; i++) {
  if (i % 40 === 0) setWant(s, ((i / 40) % 4) as 0 | 1 | 2 | 3);
  stepMaze(s, dt);
  const p = posOf(s.pandi);
  assert.ok(!isWall(s.maze, Math.round(p.x), Math.round(p.y)), 'pandi in wall');
  for (const n of s.nubis) {
    const q = posOf(n);
    assert.ok(!isWall(s.maze, Math.round(q.x), Math.round(q.y)), 'nubi in wall');
  }
  if (s.over) break;
}
assert.ok(s.starsLeft < stars0 || s.lives < 3, 'something happened');
// tickling a sleepy nubi scores
s = initMaze(5, 'normal');
s.ready = 0;
const n = s.nubis[0];
n.state = 'sleepy';
s.sleepy = 5;
n.cx = s.pandi.cx;
n.cy = s.pandi.cy;
n.dir = -1;
n.t = 0;
const sc = s.score;
stepMaze(s, dt);
assert.ok(s.score >= sc + 100 && s.nubis[0].state === 'home');
// getting caught costs a life
s = initMaze(6, 'normal');
s.ready = 0;
s.nubis[0].state = 'chase';
s.nubis[0].cx = s.pandi.cx;
s.nubis[0].cy = s.pandi.cy;
stepMaze(s, dt);
assert.equal(s.lives, 2);
// clearing the maze goes to the next level
s = initMaze(7, 'normal');
s.ready = 0;
s.items = s.items.map(() => 0);
s.starsLeft = 0;
stepMaze(s, dt);
assert.equal(s.level, 2);
assert.ok(s.starsLeft > 0);
// deterministic
const a = initMaze(11, 'dificil');
const b = initMaze(11, 'dificil');
for (let i = 0; i < 2000; i++) {
  if (i % 70 === 0) {
    setWant(a, ((i / 70) % 4) as 0 | 1 | 2 | 3);
    setWant(b, ((i / 70) % 4) as 0 | 1 | 2 | 3);
  }
  stepMaze(a, dt);
  stepMaze(b, dt);
}
assert.deepEqual(a, b);
console.log('laberinto ok');
