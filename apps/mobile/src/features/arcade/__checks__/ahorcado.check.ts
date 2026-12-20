import assert from '../games/cartas/assert';
import { game, normalizeWord, validateWord } from '../games/ahorcado/logic';
import { THEMES } from '../games/ahorcado/words';

const P = (n: number) => Array.from({ length: n }, (_, i) => ({ name: `P${i}`, emoji: 'x', color: '#000' }));

assert.equal(normalizeWord('Pingüino'), 'PINGUINO');
assert.equal(normalizeWord('Ñandú'), 'ÑANDU');
assert.equal(normalizeWord('árbol'), 'ARBOL');
assert.equal(validateWord('ab'), 'Mínimo 3 letras');
assert.ok(validateWord('hola mundo'));
assert.ok(validateWord('abc1'));
assert.equal(validateWord('Camión'), null);
for (const t of Object.values(THEMES)) for (const w of t.words) assert.equal(validateWord(w), null, w);

// solo
let s = game.initialState(P(1), 7, { difficulty: 'normal', variant: 'animales' });
assert.equal(s.phase, 'guess');
assert.equal(game.currentPlayer(s), 0);
const letters = Array.from(new Set(s.word.split('')));
for (const l of letters) s = game.reduce(s, { t: 'guess', letter: l }, 0);
assert.equal(s.phase, 'over');
assert.deepEqual(game.outcome(s)?.winners, [0]);
// losing
s = game.initialState(P(1), 7, { difficulty: 'dificil', variant: 'animales' });
const wrong = 'ABCDEFGHIJKLMNÑOPQRSTUVWXYZ'.split('').filter((l) => !s.word.includes(l));
for (const l of wrong.slice(0, 5)) s = game.reduce(s, { t: 'guess', letter: l }, 0);
assert.equal(s.phase, 'over');
assert.deepEqual(game.outcome(s)?.winners, []);
// repeated guess is illegal
const s2 = game.initialState(P(1), 9, { difficulty: 'normal' });
const g1 = game.reduce(s2, { t: 'guess', letter: 'A' }, 0);
assert.equal(game.reduce(g1, { t: 'guess', letter: 'A' }, 0), g1);

// turnos: 3 players, rounds rotate chooser
let t = game.initialState(P(3), 3, { difficulty: 'normal', variant: 'comida' });
assert.equal(t.phase, 'pick');
assert.equal(game.currentPlayer(t), 0);
assert.equal(game.reduce(t, { t: 'pick', word: 'ab' }, 0), t, 'invalid word rejected');
assert.equal(game.reduce(t, { t: 'pick', word: 'gato' }, 1), t, 'only chooser picks');
t = game.reduce(t, { t: 'pick', word: 'Ñoquis' }, 0);
assert.equal(t.word, 'ÑOQUIS');
assert.equal(game.currentPlayer(t), 1);
const hidden = game.viewFor!(t, 1);
assert.equal(hidden.word, '??????');
t = game.reduce(t, { t: 'guess', letter: 'Z' }, 1); // miss → next guesser skipping chooser
assert.equal(t.turn, 2);
t = game.reduce(t, { t: 'guess', letter: 'O' }, 2); // hit → keeps turn, +1
assert.equal(t.turn, 2);
assert.equal(t.scores[2], 1);
for (const l of ['Ñ', 'Q', 'U', 'I', 'S']) t = game.reduce(t, { t: 'guess', letter: l }, 2);
assert.equal(t.phase, 'roundOver');
assert.equal(t.solvedBy, 2);
assert.equal(t.scores[2], 6 + 3);
assert.deepEqual(game.autoStep!(t)?.action, { t: 'next' });
t = game.reduce(t, { t: 'next' }, -1);
assert.equal(t.chooser, 1);
assert.equal(t.phase, 'pick');
// play remaining rounds via CPU logic
let guard = 0;
while (!game.outcome(t)) {
  const auto = game.autoStep!(t);
  if (auto) t = game.reduce(t, auto.action, -1);
  else {
    const p = game.currentPlayer(t);
    const m = game.cpuMove(t, 'dificil', guard)!;
    const nx = game.reduce(t, m, p);
    assert.notEqual(nx, t);
    t = nx;
  }
  assert.ok(++guard < 500);
}
assert.equal(t.round, 3);
console.log('ahorcado OK', t.scores);
