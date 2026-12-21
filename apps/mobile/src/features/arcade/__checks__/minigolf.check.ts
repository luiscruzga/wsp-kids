import {
  BALL_R,
  cloneGolf,
  COURSE,
  coursePar,
  CUP_R,
  EXTRA,
  golfScore,
  golfStars,
  initGolf,
  nextTurn,
  onCourse,
  ranking,
  shoot,
  SPLASH_TIME,
  step,
  totals,
  type GolfState,
  type HoleDef,
} from '../games/minigolf/logic';

// Tiny assert (the app has no @types/node). Run with: npx tsx <this file>
const fail = (m: string): never => {
  throw new Error(m);
};
const assert = {
  ok: (v: unknown, m = 'expected truthy') => void (v || fail(m)),
  equal: (a: unknown, b: unknown, m?: string) => void (a === b || fail(m ?? `${String(a)} !== ${String(b)}`)),
  deepEqual: (a: unknown, b: unknown, m?: string) => void (JSON.stringify(a) === JSON.stringify(b) || fail(m ?? 'not deep equal')),
};

const DT = 1 / 60;
const finite = (s: GolfState) => [s.ball.x, s.ball.y, s.ball.vx, s.ball.vy, s.t].every(Number.isFinite);

/** Runs until the ball rests (or the hole ends). Calls `each` every frame. */
function settle(s: GolfState, each?: (s: GolfState) => void, max = 2400) {
  for (let i = 0; i < max && (s.phase === 'roll' || s.phase === 'splash'); i++) {
    step(s, DT);
    each?.(s);
  }
}

const box = (over: Partial<HoleDef>): HoleDef => ({
  name: 'Test',
  emoji: '🧪',
  tip: '',
  gimmick: 'recta',
  par: 3,
  w: 220,
  h: 80,
  areas: [[{ x: 10, y: 10 }, { x: 210, y: 10 }, { x: 210, y: 70 }, { x: 10, y: 70 }]],
  blocks: [],
  zones: [],
  bumpers: [],
  sliders: [],
  spinners: [],
  tunnels: [],
  tee: { x: 30, y: 40 },
  cup: { x: 180, y: 40 },
  caddie: { x: 0, y: 0 },
  ...over,
});

// ── course sanity ──
assert.equal(COURSE.length, 9, 'nine holes');
assert.equal(coursePar(), COURSE.reduce((a, h) => a + h.par, 0));
for (const h of COURSE) {
  assert.ok(onCourse(h, h.tee.x, h.tee.y), `${h.name}: tee on the felt`);
  assert.ok(onCourse(h, h.cup.x, h.cup.y), `${h.name}: cup on the felt`);
  assert.ok(!onCourse(h, h.caddie.x, h.caddie.y), `${h.name}: caddie off the felt`);
}
assert.deepEqual(
  COURSE.map((h) => h.gimmick),
  ['recta', 'curva', 'rebote', 'arena', 'agua', 'molino', 'paredes', 'tunel', 'castillo'],
);

// ── every hole is solvable in ≤ par + 2 (beam search over angles × powers) ──
const ANGLES = 48;
const POWERS = [0.12, 0.2, 0.28, 0.36, 0.45, 0.55, 0.66, 0.78, 0.9, 1];
function solve(h: HoleDef, maxStrokes: number): number | null {
  let beam: GolfState[] = [initGolf(1, [h])];
  for (let depth = 1; depth <= maxStrokes; depth++) {
    const cands: { s: GolfState; d: number }[] = [];
    for (const st of beam) {
      for (let a = 0; a < ANGLES; a++) {
        for (const p of POWERS) {
          const c = cloneGolf(st);
          shoot(c, (a / ANGLES) * Math.PI * 2, p);
          settle(c);
          if (c.phase === 'holed' && c.sunk) return depth;
          if (c.phase === 'aim') cands.push({ s: c, d: Math.hypot(c.ball.x - h.cup.x, c.ball.y - h.cup.y) });
        }
      }
    }
    cands.sort((x, y) => x.d - y.d);
    const next: GolfState[] = [];
    const seen = new Set<string>();
    for (const c of cands) {
      const key = `${Math.round(c.s.ball.x / 8)},${Math.round(c.s.ball.y / 8)}`;
      if (seen.has(key)) continue;
      seen.add(key);
      next.push(c.s);
      if (next.length >= 5) break;
    }
    beam = next;
  }
  return null;
}
const solved: string[] = [];
for (const h of COURSE) {
  const n = solve(h, h.par + 2);
  assert.ok(n !== null, `${h.name} should be solvable in ≤ ${h.par + 2}`);
  solved.push(`${h.name} ${n}/${h.par}`);
}
console.log('solver:', solved.join(' · '));

// ── walls keep the ball inside every hole (a fan of shots from the tee) ──
for (const h of COURSE) {
  for (let a = 0; a < 36; a++) {
    for (const p of [0.3, 0.7, 1]) {
      const s = initGolf(1, [h]);
      shoot(s, (a / 36) * Math.PI * 2 + 0.05, p);
      settle(s, (x) => {
        if (x.phase === 'roll') assert.ok(onCourse(h, x.ball.x, x.ball.y), `${h.name}: ball left the course`);
      });
      assert.ok(!s.events.some((e) => e.type === 'oob'), `${h.name}: no squeeze-through (a=${a} p=${p})`);
      assert.ok(finite(s));
    }
  }
}

// diagonal wall reflection (hole 2 corner) bounces back inside
{
  const h = COURSE[1];
  const s = initGolf(1, [h]);
  s.ball.x = 30;
  s.ball.y = 40;
  shoot(s, (-3 * Math.PI) / 4, 0.5); // up-left into the 45° corner
  let bounced = false;
  settle(s, (x) => (bounced = bounced || x.events.some((e) => e.type === 'wall')));
  assert.ok(bounced, 'hits the diagonal wall');
  assert.ok(onCourse(h, s.ball.x, s.ball.y));
}

// straight wall: reflection reverses the normal component with restitution < 1
{
  const h = box({ cup: { x: 200, y: 62 } });
  const s = initGolf(1, [h]);
  s.ball.x = 100;
  s.ball.y = 40;
  shoot(s, Math.PI / 2, 0.5);
  const vy0 = s.ball.vy;
  let flipped = false;
  for (let i = 0; i < 120 && !flipped; i++) {
    step(s, DT);
    if (s.ball.vy < 0) flipped = true;
  }
  assert.ok(flipped, 'bounces off the bottom wall');
  assert.ok(Math.abs(s.ball.vy) < vy0, 'loses energy');
  assert.ok(s.ball.y <= 70 - BALL_R + 0.01);
}

// ── cup: fast ball lips out, slow ball drops ──
{
  const h = box({});
  const fast = initGolf(1, [h]);
  fast.ball.x = 120;
  shoot(fast, 0, 1);
  settle(fast);
  assert.ok(fast.events.some((e) => e.type === 'lipout'), 'fast ball lips out');
  assert.ok(!(fast.phase === 'holed' && fast.sunk), 'fast ball does not sink');

  const slow = initGolf(1, [h]);
  slow.ball.x = 165;
  shoot(slow, 0, 0.15);
  settle(slow);
  assert.ok(slow.phase === 'holed' && slow.sunk, 'slow ball sinks');
  assert.equal(slow.cards[0][0], 1, 'hole in one recorded');
  assert.ok(slow.events.some((e) => e.type === 'sink'));
  assert.ok(Math.hypot(slow.ball.x - h.cup.x, slow.ball.y - h.cup.y) < CUP_R);
}

// ── water: back to the last spot, +1 stroke ──
{
  const h = box({ zones: [{ kind: 'water', pts: [{ x: 90, y: 10 }, { x: 120, y: 10 }, { x: 120, y: 70 }, { x: 90, y: 70 }] }] });
  const s = initGolf(1, [h]);
  shoot(s, 0, 0.6);
  for (let i = 0; i < 600 && s.phase === 'roll'; i++) step(s, DT);
  assert.equal(s.phase, 'splash');
  assert.ok(s.events.some((e) => e.type === 'splash'));
  for (let i = 0; i < Math.ceil(SPLASH_TIME / DT) + 2; i++) step(s, DT);
  assert.equal(s.phase, 'aim');
  assert.equal(s.ball.x, h.tee.x);
  assert.equal(s.ball.y, h.tee.y);
  assert.equal(s.strokes, 2, 'shot + penalty');
}

// ── sand slows the ball ──
{
  const plain = box({ cup: { x: 205, y: 15 } });
  const sandy = box({ cup: { x: 205, y: 15 }, zones: [{ kind: 'sand', pts: [{ x: 50, y: 10 }, { x: 210, y: 10 }, { x: 210, y: 70 }, { x: 50, y: 70 }] }] });
  const a = initGolf(1, [plain]);
  const b = initGolf(1, [sandy]);
  shoot(a, 0, 0.6);
  shoot(b, 0, 0.6);
  settle(a);
  settle(b);
  assert.ok(b.events.some((e) => e.type === 'sand'));
  assert.ok(b.ball.x < a.ball.x - 30, `sand stops it sooner (${b.ball.x.toFixed(1)} vs ${a.ball.x.toFixed(1)})`);
}

// ── stroke limit ends the hole ──
{
  const h = box({ par: 1 });
  const s = initGolf(1, [h]);
  let shots = 0;
  while (s.phase === 'aim' && shots < 20) {
    shoot(s, Math.PI, 0.02);
    settle(s);
    shots++;
  }
  assert.equal(shots, 1 + EXTRA, 'par + EXTRA strokes allowed');
  assert.equal(s.phase, 'holed');
  assert.ok(!s.sunk);
  assert.equal(s.cards[0][0], 1 + EXTRA + 1);
  assert.ok(s.events.some((e) => e.type === 'limit'));
  assert.ok(!shoot(s, 0, 1), 'no shots after the hole ended');
}

// ── turnos: players rotate per hole and the ranking is by fewest strokes ──
{
  const course = [box({ par: 2 }), box({ par: 2 })];
  const s = initGolf(3, course);
  /** Plays the current turn: `extra` tiny shots away, then a putt from next to the cup. */
  const play = (extra: number) => {
    for (let i = 0; i < extra; i++) {
      shoot(s, Math.PI, 0.01);
      settle(s);
    }
    s.ball.x = s.course[s.hole].cup.x - 14;
    s.ball.y = s.course[s.hole].cup.y;
    shoot(s, 0, 0.15);
    settle(s);
    assert.ok(s.phase === 'holed' && s.sunk);
  };
  const seen: string[] = [];
  const plan = [
    [2, 0, 1],
    [1, 0, 3],
  ];
  while (!s.over) {
    seen.push(`${s.hole}:${s.player}`);
    play(plan[s.hole][s.player]);
    for (let i = 0; i < 10; i++) step(s, DT); // holed waits for the host
    assert.equal(s.phase, 'holed');
    nextTurn(s);
  }
  assert.deepEqual(seen, ['0:0', '0:1', '0:2', '1:0', '1:1', '1:2']);
  assert.deepEqual(totals(s), [5, 2, 6]);
  assert.deepEqual(ranking(s), [1, 0, 2]);
  assert.equal(s.phase, 'done');
  assert.ok(s.events.some((e) => e.type === 'done'));
}

// ── windmill / sliders can nudge a resting ball without counting a stroke ──
{
  const h = COURSE[6];
  const s = initGolf(1, [h]);
  const sl = h.sliders[0];
  // resting dead in the slider's lane, ahead of it
  s.ball.y = sl.y;
  s.ball.x = sl.x + sl.amp.x * 0.9;
  s.lastX = s.ball.x;
  s.lastY = s.ball.y;
  const x0 = s.ball.x;
  let rolled = false;
  for (let i = 0; i < 400; i++) {
    step(s, DT);
    rolled = rolled || s.phase === 'roll';
  }
  assert.equal(s.strokes, 0, 'nudges are free');
  assert.ok(rolled, 'the wall knocks the ball');
  assert.ok(onCourse(h, s.ball.x, s.ball.y));
  assert.ok(Math.abs(s.ball.x - x0) > 3, 'ball was moved');
}

// ── magic tunnel teleports ──
{
  const h = COURSE[7];
  const tn = h.tunnels[0];
  const s = initGolf(1, [h]);
  s.ball.x = tn.x - 20;
  s.ball.y = tn.y;
  shoot(s, 0, 0.3);
  settle(s);
  assert.ok(s.events.some((e) => e.type === 'teleport'), 'enters the tunnel');
  assert.ok(s.ball.y < 90, 'comes out in the upper green');
}

// ── long random sims never produce NaN and always end ──
{
  let seed = 12345;
  const rnd = () => ((seed = (Math.imul(seed, 1103515245) + 12345) | 0) >>> 0) / 4294967296;
  const s = initGolf(4);
  let guard = 0;
  while (!s.over && guard++ < 5000) {
    if (s.phase === 'aim') shoot(s, rnd() * Math.PI * 2, rnd());
    step(s, DT);
    assert.ok(finite(s), 'finite');
    if (s.phase === 'holed') nextTurn(s);
  }
  // also run the clock for a while
  for (let i = 0; i < 300000 && !s.over; i++) {
    if (s.phase === 'aim') shoot(s, rnd() * Math.PI * 2, rnd());
    step(s, DT);
    if (s.phase === 'holed') nextTurn(s);
    if (!finite(s)) fail('NaN in long sim');
  }
  assert.ok(s.over, 'random kids still finish the course (stroke limit)');
  for (const c of s.cards) for (const x of c) assert.ok(x >= 1 && x <= 20);
}

// ── scoring ──
assert.equal(golfScore(coursePar()), 200);
assert.equal(golfScore(coursePar() - 3), 230);
assert.equal(golfScore(999), 0);
assert.equal(golfStars(coursePar()), 3);
assert.equal(golfStars(coursePar() + 5), 2);
assert.equal(golfStars(coursePar() + 30), 0);

// ── deterministic ──
{
  const a = initGolf(1);
  const b = initGolf(1);
  shoot(a, -1.4, 0.7);
  shoot(b, -1.4, 0.7);
  settle(a);
  settle(b);
  assert.deepEqual(a.ball, b.ball);
}

console.log('minigolf ok');
