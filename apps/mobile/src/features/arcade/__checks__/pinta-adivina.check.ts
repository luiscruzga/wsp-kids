import { currentWord, drawerOf, initPinta, isOver, pathFrom, ranking, resolveRound, shouldAddPoint, THEMES, totalRounds } from '../games/pinta-adivina/logic';

// Tiny assert (the app has no @types/node). Run with: npx tsx <this file>
const fail = (m: string): never => {
  throw new Error(m);
};
const assert = {
  ok: (v: unknown, m = "expected truthy") => void (v || fail(m)),
  equal: (a: unknown, b: unknown, m?: string) => void (a === b || fail(m ?? `${String(a)} !== ${String(b)}`)),
  deepEqual: (a: unknown, b: unknown, m?: string) => void (JSON.stringify(a) === JSON.stringify(b) || fail(m ?? `${JSON.stringify(a)} !deep= ${JSON.stringify(b)}`)),
};

let s = initPinta(3, 42, 'animales');
assert.equal(totalRounds(s), 6);
assert.deepEqual(initPinta(3, 42, 'animales'), s);
assert.ok(new Set(s.words).size === 6, 'no repeated words');
assert.ok(s.words.every((w) => THEMES.animales.words.includes(w)));
assert.equal(drawerOf(s), 0);
assert.ok(currentWord(s).length > 0);
// drawer cannot guess own drawing
assert.equal(resolveRound(s, 0), s);
s = resolveRound(s, 2);
assert.deepEqual(s.scores, [1, 0, 1]);
assert.equal(drawerOf(s), 1);
s = resolveRound(s, -1);
assert.deepEqual(s.scores, [1, 0, 1]);
while (!isOver(s)) s = resolveRound(s, (drawerOf(s) + 1) % 3);
assert.equal(s.history.length, 6);
assert.equal(resolveRound(s, 1), s, 'no rounds after the end');
const r = ranking(s);
assert.equal(r.length, 3);
assert.ok(s.scores[r[0]] >= s.scores[r[1]] && s.scores[r[1]] >= s.scores[r[2]]);
// every kid draws the same number of times
const draws = [0, 0, 0];
for (let i = 0; i < totalRounds(s); i++) draws[drawerOf(s, i)]++;
assert.deepEqual(draws, [2, 2, 2]);
// drawing helpers
assert.ok(!shouldAddPoint({ x: 0, y: 0 }, 1, 1, 3));
assert.ok(shouldAddPoint({ x: 0, y: 0 }, 3, 3, 3));
assert.ok(pathFrom([{ x: 0, y: 0 }]).startsWith('M0 0'));
assert.ok(pathFrom([{ x: 0, y: 0 }, { x: 5, y: 5 }, { x: 10, y: 0 }]).includes('Q'));
assert.equal(pathFrom([]), '');
console.log('pinta-adivina ok');
