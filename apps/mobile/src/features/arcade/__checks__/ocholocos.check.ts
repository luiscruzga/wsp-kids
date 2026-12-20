import assert from '../games/cartas/assert';
import { game, fits, playable, canDraw, type OchoState } from '../games/ocholocos/logic';
import { cardOf, rankOf } from '../games/cartas/deck';

const P = (n: number) => Array.from({ length: n }, (_, i) => ({ name: `P${i}`, emoji: 'x', color: '#000' }));

// deal sizes + no starting 8 + all 52 accounted
for (const n of [2, 3, 4]) {
  const s = game.initialState(P(n), 42 + n, { difficulty: 'normal' });
  assert.equal(s.hands[0].length, n === 4 ? 5 : 7);
  assert.notEqual(rankOf(s.discard[0]), 8);
  const all = [...s.hands.flat(), ...s.deck, ...s.discard].sort((a, b) => a - b);
  assert.deepEqual(all, Array.from({ length: 52 }, (_, i) => i));
}

// matching rules + 8 wild
const base: OchoState = { seed: 1, n: 2, hands: [[cardOf(0, 5), cardOf(1, 9), cardOf(2, 8), cardOf(3, 2)], [cardOf(1, 3)]], deck: [cardOf(3, 4)], discard: [cardOf(0, 9)], suit: 0, turn: 0, phase: 'play', drawn: null, stuck: 0, winner: null, last: null };
assert.ok(fits(base, cardOf(0, 5)), 'same suit');
assert.ok(fits(base, cardOf(1, 9)), 'same rank');
assert.ok(fits(base, cardOf(2, 8)), '8 wild');
assert.ok(!fits(base, cardOf(3, 2)));
assert.equal(playable(base, 0).length, 3);
// illegal → same object; wrong player → same object
assert.equal(game.reduce(base, { t: 'play', card: cardOf(3, 2) }, 0), base);
assert.equal(game.reduce(base, { t: 'play', card: cardOf(0, 5) }, 1), base);
assert.equal(game.reduce(base, { t: 'draw' }, 0), base, 'cannot draw with playable cards');
// play an 8 → choose suit → next turn with new suit
let s = game.reduce(base, { t: 'play', card: cardOf(2, 8) }, 0);
assert.equal(s.phase, 'suit');
assert.equal(game.currentPlayer(s), 0);
s = game.reduce(s, { t: 'suit', suit: 3 }, 0);
assert.equal(s.suit, 3);
assert.equal(s.turn, 1);
// P1 has no match → draw (reshuffle path: empty deck)
const noDeck: OchoState = { ...s, deck: [], discard: [cardOf(0, 1), cardOf(0, 2), cardOf(2, 8)] };
assert.ok(canDraw(noDeck));
const drew = game.reduce(noDeck, { t: 'draw' }, 1);
assert.equal(drew.discard.length, 1, 'reshuffled, top kept');
assert.equal(drew.hands[1].length, 2);
assert.equal(drew.deck.length, 1);
// after drawing, only the drawn card may be played; pass allowed
assert.ok(game.legalMoves(drew).some((m) => m.t === 'pass'));
// winning play
const win: OchoState = { ...base, hands: [[cardOf(0, 5)], [cardOf(1, 3)]] };
const w = game.reduce(win, { t: 'play', card: cardOf(0, 5) }, 0);
assert.equal(w.phase, 'over');
assert.deepEqual(game.outcome(w)?.winners, [0]);
// viewFor hides other hands
const v = game.viewFor!(base, 1);
assert.ok(v.hands[0].every((c) => c === -1));
assert.deepEqual(v.hands[1], base.hands[1]);

// full CPU games terminate (all difficulties, 2–4 players)
let games = 0;
for (const d of ['facil', 'normal', 'dificil'] as const)
  for (const n of [2, 3, 4])
    for (let seed = 0; seed < 40; seed++) {
      let st = game.initialState(P(n), seed * 31 + n, { difficulty: d });
      let steps = 0;
      while (!game.outcome(st)) {
        const p = game.currentPlayer(st);
        const m = game.cpuMove(st, d, seed + steps);
        assert.ok(m, 'cpu must have a move');
        const nx = game.reduce(st, m!, p);
        assert.notEqual(nx, st, `cpu move must be legal ${JSON.stringify(m)}`);
        st = nx;
        assert.ok(++steps < 5000, 'game must end');
        const total = st.hands.flat().length + st.deck.length + st.discard.length;
        assert.equal(total, 52);
      }
      games++;
    }
console.log(`ocholocos OK (${games} CPU games)`);
