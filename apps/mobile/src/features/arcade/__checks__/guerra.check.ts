import assert from '../games/cartas/assert';
import { game } from '../games/guerra/logic';

const P = [{ name: 'a', emoji: 'x', color: '#000' }, { name: 'b', emoji: 'y', color: '#000' }];
let s = game.initialState(P, 11, { difficulty: 'normal' });
assert.equal(game.reduce(s, { t: 'flip' }, 1), s, 'wrong player');
let guard = 0;
while (!game.outcome(s)) {
  const a = game.autoStep!(s);
  s = a ? game.reduce(s, a.action, -1) : game.reduce(s, game.cpuMove(s, 'normal', 0)!, game.currentPlayer(s));
  assert.ok(++guard < 200);
}
assert.equal(s.battles, 26);
assert.equal(s.won[0] + s.won[1] + s.pot, 52);
console.log('guerra OK', s.won, game.outcome(s));
