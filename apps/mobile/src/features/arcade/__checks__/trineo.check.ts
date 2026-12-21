import { chunkContent, crestsIn, DIFF, groundY, initSled, MINV, nextFlagX, slopeAt, step, stormGap, type SledState } from '../games/trineo/logic';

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
const finite = (s: SledState) => [s.x, s.y, s.v, s.vx, s.vy, s.ang, s.score, s.stormX].every(Number.isFinite);
/** Simple auto-player: heavy on downhills, light on uphills, a flip now and then when high. */
const auto = (s: SledState, i: number) => {
  if (s.onGround) return slopeAt(s.terrain, s.x) > 0.05;
  if (s.air > 0.2 && s.air < 0.24 && groundY(s.terrain, s.x) - s.y > 30) return i % 2 === 0;
  return false;
};
/** Puts Pandi on the ground at x with speed v, far from the storm and with no obstacles in the way. */
const place = (s: SledState, x: number, v: number) => {
  s.x = x;
  s.y = groundY(s.terrain, x);
  s.v = v;
  s.onGround = true;
  s.stormX = x - 500;
  s.events.length = 0;
  const c = Math.floor(x / 160);
  for (let k = c - 1; k <= c + 2; k++) for (const o of chunkContent(s.seed, s.difficulty, k, s.terrain).obstacles) s.gone.push(o.id);
};

// determinism: same seed + same input = same run (and the same hills)
{
  const a = initSled(42, 'normal');
  const b = initSled(42, 'normal');
  for (let i = 0; i < 3600; i++) {
    step(a, dt, auto(a, i));
    step(b, dt, auto(b, i));
  }
  assert.deepEqual(a, b, 'same seed, same run');
  assert.ok(initSled(1, 'normal').terrain.p1 !== initSled(2, 'normal').terrain.p1, 'different seeds, different hills');
  assert.deepEqual(chunkContent(7, 'facil', 5), chunkContent(7, 'facil', 5));
}

// holding on a downhill makes Pandi faster than not holding
{
  const base = initSled(3, 'normal');
  let x = base.x + 200;
  while (slopeAt(base.terrain, x) < 0.4) x += 1;
  const heavy = initSled(3, 'normal');
  const light = initSled(3, 'normal');
  place(heavy, x, 60);
  place(light, x, 60);
  for (let i = 0; i < 12; i++) {
    step(heavy, dt, true);
    step(light, dt, false);
  }
  assert.ok(heavy.onGround && light.onGround, 'still on the snow');
  assert.ok(heavy.v > light.v + 1, `holding is faster downhill (${heavy.v.toFixed(1)} vs ${light.v.toFixed(1)})`);
}

// releasing on an uphill with speed launches into the air (holding keeps you glued longer)
{
  const s = initSled(5, 'normal');
  const crest = crestsIn(s.terrain, s.x + 300, s.x + 1200)[0];
  assert.ok(crest !== undefined, 'found a hilltop');
  const x = crest - 30;
  assert.ok(slopeAt(s.terrain, x) < 0, 'start on the uphill side');
  place(s, x, 140);
  let launched = false;
  for (let i = 0; i < 90 && !launched; i++) {
    step(s, dt, false);
    launched = !s.onGround;
  }
  assert.ok(launched, 'released → flies');
  assert.ok(s.events.some((e) => e.type === 'launch'));
  assert.ok(s.x < crest + 25, 'takes off around the hilltop');
  const g = initSled(5, 'normal');
  place(g, x, 80);
  let gluedSteps = 0;
  for (let i = 0; i < 40 && g.onGround; i++, gluedSteps++) step(g, dt, true);
  const r = initSled(5, 'normal');
  place(r, x, 80);
  let freeSteps = 0;
  for (let i = 0; i < 40 && r.onGround; i++, freeSteps++) step(r, dt, false);
  assert.ok(gluedSteps >= freeSteps, 'holding sticks to the snow at least as long');
}

// a perfect landing (parallel to a downhill) gives a boost and an event
{
  const s = initSled(9, 'normal');
  let x = s.x + 300;
  while (slopeAt(s.terrain, x) < 0.45) x += 1;
  place(s, x, 0);
  const th = Math.atan(slopeAt(s.terrain, x));
  s.onGround = false;
  s.y = groundY(s.terrain, x) - 0.3;
  s.vx = 100 * Math.cos(th);
  s.vy = 100 * Math.sin(th);
  s.air = 0.8;
  const score = s.score;
  for (let i = 0; i < 30 && !s.onGround; i++) step(s, dt, false);
  assert.ok(s.onGround, 'landed');
  assert.ok(s.events.some((e) => e.type === 'perfect'), 'perfect event');
  assert.ok(s.v > 110, `speed boost (${s.v.toFixed(1)})`);
  assert.ok(s.score > score + 20 && s.perfects === 1 && s.streak === 1);
  // landing mid-flip is a bad landing and slows down
  const b = initSled(9, 'normal');
  place(b, x, 0);
  b.onGround = false;
  b.y = groundY(b.terrain, x) - 0.3;
  b.vx = 100 * Math.cos(th);
  b.vy = 100 * Math.sin(th);
  b.air = 0.8;
  b.flipRot = Math.PI;
  b.flipTarget = Math.PI * 2;
  for (let i = 0; i < 30 && !b.onGround; i++) step(b, dt, false);
  assert.ok(b.events.some((e) => e.type === 'bad') && b.v < 60, 'bad landing');
}

// a quick tap in the air starts a flip; a finished flip pays on landing
{
  const s = initSled(11, 'normal');
  let x = s.x + 300;
  while (slopeAt(s.terrain, x) < 0.4) x += 1;
  place(s, x - 60, 0);
  s.onGround = false;
  s.y = groundY(s.terrain, x - 60) - 45;
  s.vx = 90;
  s.vy = -20;
  s.air = 0.5;
  step(s, dt, true);
  step(s, dt, false);
  assert.ok(s.events.some((e) => e.type === 'flipStart') && s.flipTarget > 6, 'tap → flip');
  let flipped = false;
  for (let i = 0; i < 240 && !s.onGround; i++) {
    step(s, dt, false);
    flipped ||= s.events.some((e) => e.type === 'flip');
  }
  assert.ok(s.onGround && (flipped || s.events.some((e) => e.type === 'flip')) && s.flips === 1, 'flip counted');
}

// the storm ends the run if Pandi stops
{
  const s = initSled(13, 'normal');
  let i = 0;
  for (; i < 60 * 60 && !s.over; i++) {
    if (s.onGround) s.v = MINV;
    else {
      s.vx = MINV;
      s.vy = Math.max(s.vy, 0);
    }
    step(s, dt, false);
  }
  assert.ok(s.over, 'caught by the storm');
  assert.ok(s.events.some((e) => e.type === 'over'));
  assert.ok(stormGap(s) <= 0);
  const x = s.x;
  step(s, dt, true);
  assert.equal(s.x, x, 'nothing moves after the end');
}

// checkpoints push the storm back (extra time)
{
  const s = initSled(17, 'facil');
  const fx = nextFlagX(s);
  place(s, fx - 0.5, 60);
  s.stormX = s.x - 80;
  const before = stormGap(s);
  step(s, dt, false);
  assert.ok(s.events.some((e) => e.type === 'checkpoint' && e.value === DIFF.facil.bonus), 'checkpoint event');
  assert.equal(s.checks, 1);
  assert.ok(stormGap(s) > before + 100, `storm pushed back (${before.toFixed(0)} → ${stormGap(s).toFixed(0)})`);
  assert.ok(nextFlagX(s) > fx);
}

// obstacles slow you down
{
  const s = initSled(19, 'dificil');
  let o = undefined as undefined | { x: number; id: number };
  for (let c = 2; !o && c < 40; c++) o = chunkContent(s.seed, s.difficulty, c, s.terrain).obstacles[0];
  assert.ok(o, 'found an obstacle');
  place(s, o!.x - 3, 40);
  s.gone = s.gone.filter((id) => id !== o!.id);
  step(s, dt, true);
  assert.ok(s.events.some((e) => e.type === 'crash') && s.crashes === 1 && s.v < 30, 'crash slows down');
}

// long runs with the auto-player never throw or produce NaN, on every difficulty
for (const diff of ['facil', 'normal', 'dificil'] as const) {
  for (const seed of [1, 2024, 99999]) {
    const s = initSled(seed, diff);
    let i = 0;
    for (; i < 60 * 300 && !s.over; i++) {
      step(s, dt, auto(s, i));
      assert.ok(finite(s), `finite state (${diff} ${seed} step ${i})`);
      s.events.length = 0;
    }
    assert.ok(s.x > s.start + 500, `${diff}/${seed}: went somewhere (${Math.floor(s.x - s.start)})`);
    assert.ok(s.gone.length <= 200, 'gone list is pruned');
  }
}
// facil gives a slower storm than dificil
assert.ok(DIFF.facil.storm < DIFF.dificil.storm && DIFF.facil.obst < DIFF.dificil.obst);
console.log('trineo ok');
