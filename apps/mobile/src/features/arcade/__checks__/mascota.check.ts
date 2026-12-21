import { avgHappiness, care, CLEAN, DAY_SECONDS, FOOD, initPet, petScore, petStars, SLEEP, stepPet, toggleSleep, type PetState } from '../games/mascota/logic';

// Tiny assert (the app has no @types/node). Run with: npx tsx <this file>
const fail = (m: string): never => {
  throw new Error(m);
};
const assert = {
  ok: (v: unknown, m = "expected truthy") => void (v || fail(m)),
  equal: (a: unknown, b: unknown, m?: string) => void (a === b || fail(m ?? `${String(a)} !== ${String(b)}`)),
  deepEqual: (a: unknown, b: unknown, m?: string) => void (JSON.stringify(a) === JSON.stringify(b) || fail(m ?? `${JSON.stringify(a)} !deep= ${JSON.stringify(b)}`)),
};

const run = (s: PetState, secs: number) => {
  let st = s;
  for (let i = 0; i < secs * 5; i++) st = stepPet(st, 0.2).state;
  return st;
};

assert.deepEqual(run(initPet(5, 'normal'), 30), run(initPet(5, 'normal'), 30));
let s = run(initPet(5, 'normal'), 10);
assert.ok(s.needs.every((v) => v < 80), 'needs decay');
assert.ok(run(initPet(5, 'dificil'), 10).needs[FOOD] < run(initPet(5, 'facil'), 10).needs[FOOD], 'harder decays faster');
// care refills and caps at 100
s = care(s, FOOD, 500).state;
assert.equal(s.needs[FOOD], 100);
// sleeping: sleep goes up, actions blocked
let z = toggleSleep(run(initPet(1, 'normal'), 20)).state;
assert.ok(z.sleeping);
assert.equal(care(z, CLEAN, 20).state, z, 'no care while sleeping');
const before = z.needs[SLEEP];
z = run(z, 3);
assert.ok(z.needs[SLEEP] > before, 'sleep restores');
// a wish appears and can be granted for a bonus
let w = initPet(9, 'normal');
let wishSeen = false;
for (let i = 0; i < 100 && !wishSeen; i++) {
  w = stepPet(w, 0.2).state;
  wishSeen = w.wish >= 0;
}
assert.ok(wishSeen, 'wish shows up');
const granted = care(w, w.wish, 30);
assert.equal(granted.state.bonus, 60);
assert.ok(granted.events.some((e) => e.type === 'wishDone'));
// day ends, score/stars
const end = run(initPet(2, 'facil'), DAY_SECONDS + 1);
assert.ok(end.over);
assert.ok(petScore(end) > 0);
assert.ok(avgHappiness(end) >= 0 && avgHappiness(end) <= 100);
assert.ok(petStars(end) >= 0 && petStars(end) <= 3);
console.log('mascota ok');
