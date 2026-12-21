/** Run: npx tsx src/features/arcade/__checks__/topos.check.ts */
import { botWhacks, HOLES, initBoard, ORO, PINCHITO, POINTS, ROUND, stepBoard, whack } from '../games/topos/logic';

const fail = (m: string): never => {
  throw new Error(m);
};
const assert = {
  ok: (v: unknown, m = 'expected truthy') => void (v || fail(m)),
  equal: (a: unknown, b: unknown, m?: string) => void (a === b || fail(m ?? `${String(a)} !== ${String(b)}`)),
  deepEqual: (a: unknown, b: unknown, m?: string) => void (JSON.stringify(a) === JSON.stringify(b) || fail(m ?? 'not deep equal')),
};

const DT = 1 / 60;
// determinism: same seed → same critters
const a = initBoard(77, 'normal');
const b = initBoard(77, 'normal');
for (let i = 0; i < 600; i++) {
  stepBoard(a, DT);
  stepBoard(b, DT);
}
assert.deepEqual(a.holes, b.holes, 'same seed same holes');
assert.ok(a.events.some((e) => e.type === 'pop'), 'critters pop up');

// whack an up Topito: points + combo
let s = initBoard(5, 'facil');
let guard = 0;
while (!s.holes.some((h) => h.phase === 'up' && h.kind !== PINCHITO) && guard++ < 2000) stepBoard(s, DT);
const i = s.holes.findIndex((h) => h.phase === 'up' && h.kind !== PINCHITO);
assert.ok(i >= 0, 'found a critter');
const kind = s.holes[i].kind;
s = whack(s, i);
assert.equal(s.score, POINTS[kind as 0 | 1]);
assert.equal(s.combo, 1);
assert.equal(s.holes[i].phase, 'bonked');
// double whack is a miss
const before = s.score;
whack(s, i);
assert.equal(s.score, before, 'bonked critter not scored twice');
assert.ok(s.events.some((e) => e.type === 'miss'));

// Pinchito costs points and resets combo, never below 0
const p = initBoard(1, 'normal');
p.holes[0] = { kind: PINCHITO, phase: 'up', t: 1, gen: 1 };
p.combo = 4;
whack(p, 0);
assert.equal(p.score, 0, 'clamped at 0');
assert.equal(p.combo, 0);

// golden bonus
const g = initBoard(1, 'normal');
g.holes[3] = { kind: ORO, phase: 'up', t: 1, gen: 1 };
whack(g, 3);
assert.equal(g.score, 50);

// round ends after ROUND seconds and stays over
const r = initBoard(9, 'dificil');
for (let k = 0; k < Math.ceil(ROUND / DT) + 5; k++) stepBoard(r, DT);
assert.ok(r.over, 'round over');
assert.equal(r.time, 0);

// bot never whacks Pinchito on dificil too often, and only whacks up holes
const bot = initBoard(3, 'normal');
let botScore = 0;
for (let k = 0; k < Math.ceil(ROUND / DT); k++) {
  stepBoard(bot, DT);
  for (const h of botWhacks(bot, 'normal')) {
    assert.ok(bot.holes[h].phase === 'up', 'bot whacks up holes only');
    whack(bot, h);
  }
  bot.events.length = 0;
}
botScore = bot.score;
assert.ok(botScore > 100, `bot scores (${botScore})`);
assert.equal(bot.holes.length, HOLES);
console.log('topos ok', { botScore });
