import { addIngredient, clearPlate, cocinaStars, DIFF, initCocina, orderLength, serve, SHIFT_SECONDS, stepCocina, undoIngredient, type CocinaState } from '../games/cocina/logic';

// Tiny assert (the app has no @types/node). Run with: npx tsx <this file>
const fail = (m: string): never => {
  throw new Error(m);
};
const assert = {
  ok: (v: unknown, m = "expected truthy") => void (v || fail(m)),
  equal: (a: unknown, b: unknown, m?: string) => void (a === b || fail(m ?? `${String(a)} !== ${String(b)}`)),
  deepEqual: (a: unknown, b: unknown, m?: string) => void (JSON.stringify(a) === JSON.stringify(b) || fail(m ?? `${JSON.stringify(a)} !deep= ${JSON.stringify(b)}`)),
};

const run = (s: CocinaState, secs: number) => {
  let st = s;
  for (let i = 0; i < secs * 10; i++) st = stepCocina(st, 0.1).state;
  return st;
};

// determinism
assert.deepEqual(run(initCocina(7, 'normal'), 20), run(initCocina(7, 'normal'), 20));
let s = run(initCocina(3, 'facil'), 1);
assert.ok(s.customers.length >= 1, 'first customer arrives quickly');
assert.ok(s.customers.every((c) => c.order.length <= DIFF.facil.maxIng), 'facil orders are short');
assert.equal(orderLength({ level: 99, difficulty: 'facil' }), 3);
// serve empty plate does nothing
assert.equal(serve(s).result.kind, 'empty');
// build the exact order → ok, points, combo
const c = s.customers[0];
let p = s;
for (const ing of c.order) p = addIngredient(p, ing);
assert.deepEqual(p.plate, c.order);
const ok = serve(p);
assert.equal(ok.result.kind, 'ok');
assert.ok(ok.state.score > 0 && ok.state.combo === 1 && ok.state.plate.length === 0);
assert.ok(!ok.state.customers.some((x) => x.id === c.id), 'served customer leaves');
// wrong dish: mistake, combo reset, patience drops
let w = addIngredient(s, c.order[0] === 1 ? 2 : 1);
w = addIngredient(w, 1);
w = addIngredient(w, 1);
const wrong = serve(w);
if (wrong.result.kind === 'wrong') {
  assert.equal(wrong.state.mistakes, 1);
  assert.equal(wrong.state.combo, 0);
}
// undo / clear
assert.equal(undoIngredient(addIngredient(s, 1)).plate.length, 0);
assert.equal(clearPlate(addIngredient(s, 1)).plate.length, 0);
assert.equal(addIngredient(s, 99), s, 'unknown ingredient ignored');
// impatient customers leave and count as missed
let l = run(initCocina(11, 'dificil'), 60);
assert.ok(l.missed > 0, 'nobody served → customers leave');
// shift ends
l = run(initCocina(11, 'normal'), SHIFT_SECONDS + 1);
assert.ok(l.over && l.t === SHIFT_SECONDS);
assert.equal(stepCocina(l, 0.1).state, l);
assert.equal(cocinaStars({ score: 0, difficulty: 'normal' }), 0);
assert.equal(cocinaStars({ score: 5000, difficulty: 'normal' }), 3);
console.log('cocina ok');
