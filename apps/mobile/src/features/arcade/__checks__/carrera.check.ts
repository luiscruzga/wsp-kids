import { botSteer, CAR_Y, initRace, laneX, MULTI_TIME, raceRanking, roadScore, steer, stepRace } from '../games/carrera/logic';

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
let s = initRace(1, 'normal', 1);
assert.equal(s.roads.length, 1);
assert.equal(s.timeLimit, 0);
steer(s, 0, -1);
steer(s, 0, -1);
assert.equal(s.roads[0].lane, 0, 'clamped to lane 0');
for (let i = 0; i < 30; i++) stepRace(s, dt);
assert.ok(Math.abs(s.roads[0].x - laneX(0)) < 1, 'car slides to its lane');
// cone crash
s = initRace(2, 'normal', 1);
s.nextRow = 1e9;
s.roads[0].objects[0] = { active: true, kind: 0, lane: 1, y: CAR_Y - 1 };
stepRace(s, dt);
assert.equal(s.roads[0].lives, 2);
// coin
s.roads[0].objects[1] = { active: true, kind: 2, lane: 1, y: CAR_Y - 1 };
stepRace(s, dt);
assert.equal(s.roads[0].coins, 1);
// star shield blocks the next cone
s.roads[0].invuln = 0;
s.roads[0].objects[2] = { active: true, kind: 3, lane: 1, y: CAR_Y - 1 };
stepRace(s, dt);
assert.ok(s.roads[0].shield > 0);
s.roads[0].objects[3] = { active: true, kind: 0, lane: 1, y: CAR_Y - 1 };
stepRace(s, dt);
assert.equal(s.roads[0].lives, 2, 'shield saved a life');
// two roads get identical rows; time limit ends the race
s = initRace(5, 'facil', 2);
assert.equal(s.timeLimit, MULTI_TIME);
for (let i = 0; i < 600; i++) stepRace(s, dt);
assert.deepEqual(s.roads[0].objects, s.roads[1].objects);
let guard = 0;
while (!s.over && guard++ < 60 * 70) stepRace(s, dt);
assert.ok(s.over);
assert.equal(raceRanking(s).length, 2);
// bot dodges a cone in its lane
s = initRace(7, 'dificil', 2);
s.roads[1].objects[0] = { active: true, kind: 0, lane: 1, y: CAR_Y - 20 };
assert.ok(botSteer(s.roads[1], 'dificil') !== 0);
// solo crash-out ends the game
s = initRace(8, 'dificil', 1);
s.nextRow = 1e9;
for (let k = 0; k < 3; k++) {
  s.roads[0].invuln = 0;
  s.roads[0].objects[k] = { active: true, kind: 0, lane: s.roads[0].lane, y: CAR_Y - 1 };
  stepRace(s, dt);
}
assert.ok(s.over && roadScore(s.roads[0]) >= 0);
console.log('carrera ok');
