import assert from '../games/cartas/assert';
import { autoFinishStep, autoTarget, canAutoFinish, canPlace, deal, drawStock, isWon, move, type KlondikeState } from '../games/solitario/logic';
import { cardOf } from '../games/cartas/deck';

const s = deal(123);
assert.equal(s.tableau.map((c) => c.down.length + c.up.length).join(','), '1,2,3,4,5,6,7');
assert.equal(s.stock.length, 24);
const all = [...s.stock, ...s.tableau.flatMap((c) => [...c.down, ...c.up])].sort((a, b) => a - b);
assert.deepEqual(all, Array.from({ length: 52 }, (_, i) => i));

// draw 1 / draw 3 / recycle
let d = drawStock(s);
assert.equal(d.waste.length, 1);
let d3 = deal(5, 3);
d3 = drawStock(d3);
assert.equal(d3.waste.length, 3);
for (let i = 0; i < 7; i++) d3 = drawStock(d3);
assert.equal(d3.stock.length, 0);
d3 = drawStock(d3);
assert.equal(d3.stock.length, 24, 'recycle');
assert.equal(d3.waste.length, 0);

// placement rules
const empty: KlondikeState = { draw: 1, stock: [], waste: [], found: [[], [], [], []], tableau: Array.from({ length: 7 }, () => ({ down: [], up: [] })), moves: 0, time: 0 };
const t1: KlondikeState = { ...empty, tableau: empty.tableau.map((c, i) => (i === 0 ? { down: [], up: [cardOf(3, 9)] } : c)) }; // 9♠
assert.ok(canPlace(t1, [cardOf(0, 8)], { t: 'tab', i: 0 }), '8♥ on 9♠');
assert.ok(!canPlace(t1, [cardOf(2, 8)], { t: 'tab', i: 0 }), '8♣ not on 9♠');
assert.ok(!canPlace(t1, [cardOf(0, 7)], { t: 'tab', i: 0 }));
assert.ok(canPlace(t1, [cardOf(1, 13)], { t: 'tab', i: 1 }), 'K on empty');
assert.ok(!canPlace(t1, [cardOf(1, 12)], { t: 'tab', i: 1 }), 'only K on empty');
assert.ok(canPlace(t1, [cardOf(2, 1)], { t: 'found', i: 2 }), 'A to foundation');
assert.ok(!canPlace(t1, [cardOf(2, 2)], { t: 'found', i: 2 }));
// moving uncovers a face-down card
const t2: KlondikeState = { ...empty, tableau: empty.tableau.map((c, i) => (i === 0 ? { down: [cardOf(1, 5)], up: [cardOf(0, 1)] } : c)) };
const m = move(t2, { t: 'tab', i: 0, idx: 0 }, { t: 'found', i: 0 });
assert.deepEqual(m.tableau[0].up, [cardOf(1, 5)]);
assert.equal(m.found[0].length, 1);
assert.equal(move(t2, { t: 'tab', i: 0, idx: 0 }, { t: 'found', i: 1 }), t2, 'illegal → same');
assert.deepEqual(autoTarget(t2, { t: 'tab', i: 0, idx: 0 }), { t: 'found', i: 0 });

// auto finish from an all-face-up position
const nearly: KlondikeState = { ...empty, tableau: empty.tableau.map((c, i) => (i < 4 ? { down: [], up: Array.from({ length: 13 }, (_, k) => cardOf(i, 13 - k)) } : c)) };
assert.ok(canAutoFinish(nearly));
let f = nearly;
for (let i = 0; i < 60 && !isWon(f); i++) f = autoFinishStep(f);
assert.ok(isWon(f));

// greedy random play never breaks invariants
for (let seed = 0; seed < 30; seed++) {
  let g = deal(seed);
  for (let step = 0; step < 400; step++) {
    let moved = false;
    for (let i = 0; i < 7 && !moved; i++)
      for (let idx = 0; idx < g.tableau[i].up.length && !moved; idx++) {
        const tg = autoTarget(g, { t: 'tab', i, idx });
        if (tg && tg.t === 'found') {
          g = move(g, { t: 'tab', i, idx }, tg);
          moved = true;
        }
      }
    if (!moved) {
      const tg = autoTarget(g, { t: 'waste' });
      g = tg ? move(g, { t: 'waste' }, tg) : drawStock(g);
    }
    const total = g.stock.length + g.waste.length + g.found.flat().length + g.tableau.flatMap((c) => [...c.down, ...c.up]).length;
    assert.equal(total, 52);
  }
}
console.log('solitario OK');
