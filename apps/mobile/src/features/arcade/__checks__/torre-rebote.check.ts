import { FRONT, initTower, K, SEG, SEGS, segUnderBall, setSpin, step, wrap, floorRot, type TowerState } from '../games/torre-rebote/logic';

// Tiny assert (the app has no @types/node). Run with: npx tsx <this file>
const fail = (m: string): never => {
  throw new Error(m);
};
const assert = {
  ok: (v: unknown, m = 'expected truthy') => void (v || fail(m)),
  equal: (a: unknown, b: unknown, m?: string) => void (a === b || fail(m ?? `${String(a)} !== ${String(b)}`)),
  deepEqual: (a: unknown, b: unknown, m?: string) => void (JSON.stringify(a) === JSON.stringify(b) || fail(m ?? 'not deep equal')),
};

const dt = 1 / 60;

/** Puts the ball right above floor `i` falling, with that floor showing `kind` under the ball. */
function dropOn(s: TowerState, i: number, kind: number) {
  const f = s.floors[i];
  f.counter = false;
  f.spin = 0;
  f.off = 0;
  f.movers = [];
  f.star = null;
  s.rot = 0;
  const idx = Math.floor(wrap(FRONT) / SEG) % SEGS;
  f.segs[idx] = kind as never;
  s.next = i;
  s.y = f.y - 1;
  s.vy = 120;
  s.events.length = 0;
}
const has = (s: TowerState, t: string) => s.events.some((e) => e.type === t);

// determinism with the same seed
{
  const a = initTower(42, 'normal');
  const b = initTower(42, 'normal');
  assert.deepEqual(a.floors, b.floors, 'same tower');
  for (let i = 0; i < 900; i++) {
    const dir = Math.sin(i * 0.05) > 0 ? 1 : -1;
    setSpin(a, dir);
    setSpin(b, dir);
    step(a, dt);
    step(b, dt);
  }
  assert.deepEqual(a, b, 'same run');
  assert.ok(JSON.stringify(initTower(43, 'normal').floors) !== JSON.stringify(a.floors), 'other seed, other tower');
}

// start is safe: floor 0 is solid under the ball and the ball bounces
{
  const s = initTower(7, 'facil');
  assert.equal(segUnderBall(s, s.floors[0]), K.SOLID);
  for (let i = 0; i < 60; i++) step(s, dt);
  assert.ok(s.events.some((e) => e.type === 'bounce'), 'bounces at start');
  assert.equal(s.next, 0);
}

// falling through a gap scores
{
  const s = initTower(1, 'normal');
  dropOn(s, 2, K.GAP);
  const before = s.score;
  step(s, dt);
  assert.ok(has(s, 'pass'), 'pass event');
  assert.equal(s.next, 3);
  assert.ok(s.score > before, 'gap scores');
  assert.equal(s.passed, 1);
}

// landing on glass breaks it and the ball falls through
{
  const s = initTower(2, 'normal');
  dropOn(s, 3, K.GLASS);
  step(s, dt);
  assert.ok(has(s, 'glass'), 'glass event');
  assert.equal(segUnderBall(s, s.floors[3]), K.BROKEN, 'glass is broken');
  assert.equal(s.next, 4, 'falls through glass');
}

// spikes cost a life…
{
  const s = initTower(3, 'normal');
  const lives = s.lives;
  dropOn(s, 2, K.SPIKE);
  step(s, dt);
  assert.ok(has(s, 'spike'));
  assert.equal(s.lives, lives - 1);
  assert.ok(s.vy < 0, 'bounces off the spikes');
  assert.ok(s.invuln > 0);
  // …but not while blinking
  for (let i = 0; i < 5; i++) step(s, dt);
  dropOn(s, 2, K.SPIKE);
  step(s, dt);
  assert.equal(s.lives, lives - 1, 'invulnerable for a moment');
}

// …and not in súper bola mode (the floor gets smashed)
{
  const s = initTower(4, 'normal');
  const lives = s.lives;
  dropOn(s, 2, K.SPIKE);
  s.superBall = true;
  step(s, dt);
  assert.ok(has(s, 'smash'), 'smash');
  assert.equal(s.lives, lives, 'no life lost');
  assert.ok(s.floors[2].smashed);
  assert.equal(s.next, 3);
  assert.ok(!s.superBall, 'super is used up');
}

// falling 3 floors in a row turns on súper bola
{
  const s = initTower(5, 'normal');
  for (let i = 1; i <= 3; i++) {
    dropOn(s, i, K.GAP);
    s.fall = i - 1;
    step(s, dt);
  }
  assert.ok(s.superBall && s.events.some((e) => e.type === 'super'), 'super after 3 floors');
}

// finish platform advances the level
{
  const s = initTower(6, 'facil');
  const n = s.floors.length;
  const last = n - 1;
  s.next = last;
  s.y = s.floors[last].y - 1;
  s.vy = 100;
  step(s, dt);
  assert.ok(has(s, 'level'), 'level event');
  assert.equal(s.level, 2);
  for (let i = 0; i < 120; i++) step(s, dt);
  assert.equal(s.built, 2, 'new tower built');
  assert.ok(s.floors.length > n, 'taller tower');
  assert.equal(s.next, 0);
}

// game over
{
  const s = initTower(8, 'dificil');
  assert.equal(s.lives, 2);
  dropOn(s, 2, K.SPIKE);
  step(s, dt);
  s.invuln = 0;
  dropOn(s, 2, K.SPIKE);
  step(s, dt);
  assert.ok(s.over && has(s, 'over'), 'game over');
  const t = s.t;
  step(s, dt);
  assert.equal(s.t, t, 'stops after game over');
}

// long run with a simple auto-player: turn the nearest hole (gap/glass) under the ball, avoid spikes
function autoSpin(s: TowerState): number {
  const f = s.floors[s.next];
  if (!f || f.finish) return 0;
  const rot = floorRot(s, f);
  let best = 0;
  let bestD = Infinity;
  for (let j = 0; j < SEGS; j++) {
    const k = f.segs[j];
    if (k !== K.GAP && k !== K.GLASS && k !== K.BROKEN) continue;
    const screen = (j + 0.5) * SEG + rot;
    const d = ((wrap(screen - FRONT) + Math.PI) % (Math.PI * 2)) - Math.PI;
    if (Math.abs(d) < Math.abs(bestD)) {
      bestD = d;
      best = j;
    }
  }
  void best;
  if (!Number.isFinite(bestD) || Math.abs(bestD) < 0.08) return 0;
  const sign = f.counter ? -1 : 1;
  return (bestD > 0 ? -1 : 1) * sign;
}

for (const diff of ['facil', 'normal', 'dificil'] as const) {
  const s = initTower(123, diff);
  let maxLevel = 1;
  let ticks = 0;
  for (; ticks < 60 * 60 * 4 && !s.over; ticks++) {
    setSpin(s, autoSpin(s));
    step(s, dt);
    s.events.length = 0;
    maxLevel = Math.max(maxLevel, s.level);
    assert.ok(Number.isFinite(s.y) && Number.isFinite(s.cam) && Number.isFinite(s.score), 'finite numbers');
  }
  assert.ok(s.passed > 10, `${diff}: auto-player goes down (${s.passed})`);
  console.log(`  ${diff}: nivel ${maxLevel}, pisos ${s.passed}, puntos ${Math.floor(s.score)}, estrellas ${s.stars}, vidas ${s.lives}, ${s.over ? 'perdió' : 'sigue'} (${Math.round(ticks / 60)} s)`);
}

console.log('torre-rebote ok');
