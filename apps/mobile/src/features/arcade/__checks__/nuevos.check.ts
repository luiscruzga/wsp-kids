/** Rompe el hielo, La Última, Tuercas, Spider, Bloques, Batalla naval. Run: npx tsx src/features/arcade/__checks__/nuevos.check.ts */
import type { TurnBasedGame } from '../engine/turn';
import * as bloques from '../games/bloques/logic';
import assert from '../games/cartas/assert';
import * as ultima from '../games/laultima/logic';
import * as naval from '../games/naval/logic';
import * as hielo from '../games/rompehielos/logic';
import * as spider from '../games/spider/logic';
import * as tuercas from '../games/tuercas/logic';
import type { Difficulty } from '../types';

const P = (n: number, cpu = true) => Array.from({ length: n }, (_, i) => ({ name: `P${i}`, emoji: 'x', color: '#000', cpu }));
const LEVELS: Difficulty[] = ['facil', 'normal', 'dificil'];

/** Plays with bots until the end, exactly like the hosts do. */
function playOut<S, A>(g: TurnBasedGame<S, A>, n: number, seed: number, d: Difficulty, variant?: string, each?: (s: S) => void) {
  let s = g.initialState(P(n), seed, { difficulty: d, variant });
  let steps = 0;
  while (!g.outcome(s)) {
    assert.ok(++steps < 6000, `${g.id}: the game must end`);
    const p = g.currentPlayer(s);
    const a = p >= 0 ? g.cpuMove(s, d, seed + steps * 7919) : g.autoStep?.(s)?.action;
    assert.ok(a, `${g.id}: someone must be able to move`);
    const next = g.reduce(s, a!, p);
    assert.notEqual(next, s, `${g.id}: bot moves are legal ${JSON.stringify(a)}`);
    s = JSON.parse(JSON.stringify(next)) as S;
    each?.(s);
  }
  return { s, steps, out: g.outcome(s)! };
}

const report: string[] = [];

// ── Rompe el hielo ──
{
  const full = Array<number>(49).fill(1);
  assert.equal(hielo.smash(full, 7, 24, 0).fell.length, 1, 'one hole brings nothing down');
  const a = hielo.smash(full, 7, 24, 0).ice;
  const b = hielo.smash(a, 7, 24, 8);
  assert.equal(b.fell.length, 3, 'two diagonal holes bring down the two between them');
  assert.ok(!hielo.smash(full.map((v, i) => (i === 3 ? 2 : v)), 7, 24, 3).fell.length, 'thick ice only cracks');
  const s = hielo.game.initialState(P(2), 5, { difficulty: 'normal' });
  assert.equal(hielo.game.reduce(s, { t: 'hit', cell: s.peng }, 0), s, 'the penguin block cannot be hit');
  assert.equal(hielo.game.reduce(s, { t: 'hit', cell: 0 }, 1), s, 'not your turn');
  const turns: number[] = [];
  let hard = 0;
  for (const d of LEVELS) for (const n of [2, 3, 4]) for (let i = 0; i < 12; i++) {
    const r = playOut(hielo.game, n, i * 97 + n, d, '1');
    turns.push(r.steps / (n - 1));
    assert.equal(r.out.ranking!.length, n);
  }
  for (let i = 0; i < 40; i++) {
    let st = hielo.game.initialState(P(2), i, { difficulty: 'normal', variant: '1' });
    for (let k = 0; !hielo.game.outcome(st); k++) st = hielo.game.reduce(st, st.phase === 'fall' ? { t: 'next' } : hielo.game.cpuMove(st, st.turn === i % 2 ? 'dificil' : 'facil', i * 31 + k)!, st.phase === 'fall' ? -1 : st.turn);
    if (hielo.game.outcome(st)!.winners[0] === i % 2) hard++;
  }
  turns.sort((x, y) => x - y);
  assert.ok(hard >= 26, `hard should beat easy (${hard}/40)`);
  assert.ok(turns[Math.floor(turns.length / 2)] >= 6, 'rounds are not too short');
  report.push(`hielo ${turns[0]}–${turns[turns.length - 1]} turnos, difícil gana ${hard}/40`);
}

// ── La Última ──
{
  const all = Array.from({ length: 108 }, (_, i) => i);
  const count = (k: number) => all.filter((c) => ultima.kindOf(c) === k).length;
  assert.deepEqual([0, 1, 9, 10, 11, 12, 13, 14].map(count), [4, 8, 8, 8, 8, 8, 4, 4]);
  const g = ultima.game;
  const base = { ...g.initialState(P(3), 1, { difficulty: 'normal' }), color: 0, discard: [1] };
  const plus2 = 23; // red +2
  assert.equal(ultima.kindOf(plus2), ultima.PLUS2);
  const s = { ...base, hands: [[plus2, 30, 31], [32], [33]] };
  const r = g.reduce(s, { t: 'play', card: plus2 }, 0);
  assert.equal(r.hands[1].length, 3, '+2 gives two cards');
  assert.equal(r.turn, 2, 'and skips the turn');
  const two = { ...base, hands: [[3, 30], [32], [33]] };
  assert.equal(g.reduce(two, { t: 'play', card: 3 }, 0).hands[0].length, 3, 'forgetting to shout costs 2 cards');
  assert.equal(g.reduce(two, { t: 'play', card: 3, shout: true }, 0).hands[0].length, 1);
  const wild = g.reduce({ ...base, hands: [[104, 30, 31], [32], [33]] }, { t: 'play', card: 104 }, 0);
  assert.equal(wild.phase, 'color');
  const colored = g.reduce(wild, { t: 'color', color: 2 }, 0);
  assert.ok(colored.color === 2 && colored.hands[1].length === 5 && colored.turn === 2, '+4 picks color, gives 4 and skips');
  const rev = g.reduce({ ...base, hands: [[21, 30, 31], [32], [33]] }, { t: 'play', card: 21 }, 0);
  assert.ok(ultima.kindOf(21) === ultima.REVERSE && rev.dir === -1 && rev.turn === 2, 'reverse changes direction');
  const v = g.viewFor!(base, 1);
  assert.ok(v.hands[0].every((c) => c === -1) && v.deck.every((c) => c === -1) && v.hands[1].every((c) => c >= 0), 'hands stay secret');
  for (const d of LEVELS) for (const n of [2, 3, 4]) for (let i = 0; i < 25; i++)
    playOut(g, n, i * 13 + n, d, undefined, (x) => assert.equal(new Set([...x.hands.flat(), ...x.deck, ...x.discard]).size, 108, 'no card is lost'));
  report.push('última OK');
}

// ── Tuercas ──
{
  let slow = 0;
  for (const v of ['4', '6', '9']) for (let i = 0; i < 25; i++) {
    const t = Date.now();
    let s = tuercas.game.initialState(P(1, false), i * 101, { difficulty: 'normal', variant: v });
    slow = Math.max(slow, Date.now() - t);
    const sol = s.boards[0].sol;
    for (const [from, to] of sol) s = tuercas.game.reduce(s, { t: 'mv', from, to }, 0);
    assert.ok(tuercas.game.outcome(s)?.winners[0] === 0 && tuercas.game.outcome(s)?.stars === 3, 'every level can be solved');
  }
  let s = tuercas.game.initialState(P(2, false), 3, { difficulty: 'normal', variant: '4' });
  const [from, to] = s.boards[1].sol[0];
  const start = s.boards[1].bolts;
  s = tuercas.game.reduce(s, { t: 'mv', from, to }, 1);
  assert.deepEqual(s.boards[0].bolts, start, 'each player has their own board');
  assert.deepEqual(tuercas.game.reduce(s, { t: 'undo' }, 1).boards[1].bolts, start, 'undo');
  assert.equal(tuercas.game.viewFor!(s, 0).boards[1].sol.length, 0);
  for (const d of LEVELS) playOut(tuercas.game, 3, 11, d, '6');
  report.push(`tuercas: nivel más lento ${slow} ms`);
}

// ── Spider ──
{
  const b = spider.deal(7, 1, 8);
  assert.equal(b.cols.reduce((n, c) => n + c.d.length + c.u.length, 0), 54);
  assert.equal(b.stock.length, 50);
  const empty = { d: [], u: [] };
  // K…2 waiting for the A
  const almost = { ...b, stock: [], cols: [{ d: [60], u: Array.from({ length: 12 }, (_, i) => 12 - i) }, { d: [], u: [0] }, ...Array(8).fill(empty)] };
  const full = spider.act(almost, { t: 'mv', from: 1, idx: 0, to: 0 }, false);
  assert.ok(full.done === 1 && full.cols[0].u[0] === 60 && !full.cols[0].d.length, 'a complete run leaves and the next card turns over');
  assert.equal(spider.act(full, { t: 'undo' }, false).done, 0);
  assert.ok(!spider.movable({ ...b, suits: 4, cols: [{ d: [], u: [4, 16] }, ...Array(9).fill(empty)] }, 0, 0), 'mixed suits do not move together');
  // random legal play never loses a card
  let r = b;
  for (let k = 0; k < 400; k++) {
    const options = r.cols.flatMap((c, i) => c.u.map((_, idx) => ({ from: i, idx, to: spider.autoTarget(r, i, idx) }))).filter((m) => m.to >= 0);
    const m = options[k % Math.max(1, options.length)];
    r = spider.act(r, m && k % 9 ? { t: 'mv', ...m } : { t: 'deal' }, false);
    const cards = [...r.stock, ...r.cols.flatMap((c) => [...c.d, ...c.u])];
    assert.equal(new Set(cards).size + r.done * 13, 104);
  }
  for (const d of LEVELS) playOut(spider.game, 2, 5, d, '1');
  const size = JSON.stringify(spider.game.initialState(P(4), 1, { difficulty: 'normal' })).length;
  assert.ok(size < 9000, `state fits in a call message (${size})`);
  report.push(`spider ${size} bytes`);
}

// ── Bloques ──
{
  const cells = Array<number>(64).fill(0);
  for (let c = 0; c < 7; c++) cells[c] = 1;
  const d = bloques.drop(cells, 0, 0, 7);
  assert.ok(d.lines === 1 && d.cells.every((x) => !x), 'a full row disappears');
  const scores: number[] = [];
  for (const l of LEVELS) for (let i = 0; i < 6; i++) {
    const r = playOut(bloques.game, 2, i * 17, l);
    scores.push(...r.s.boards.map((b) => b.score));
  }
  assert.ok(Math.max(...scores) > 100);
  const s = bloques.game.initialState(P(1, false), 3, { difficulty: 'normal' });
  assert.equal(bloques.game.autoStep!(s), null, 'no clock when playing alone');
  assert.equal(bloques.game.reduce(s, { t: 'put', slot: 0, r: 7.5, c: 0 }, 0), s);
  report.push(`bloques: bots ${Math.min(...scores)}–${Math.max(...scores)} puntos`);
}

// ── Batalla naval ──
{
  const g = naval.game;
  const s = g.initialState(P(2), 9, { difficulty: 'normal' });
  assert.deepEqual(s.fleets.map((f) => new Set(f.flat()).size), [14, 14]);
  assert.ok(g.viewFor!(s, 0).fleets[1].every((x) => !x.length), 'the rival fleet is secret');
  assert.ok(naval.fleetSeenBy(s, 1, 0).every((x) => !x.length) && naval.fleetSeenBy(s, 0, 0).every((x) => x.length), 'on one phone too');
  let p = g.reduce(g.reduce(s, { t: 'ready' }, 0), { t: 'ready' }, 1);
  assert.equal(p.phase, 'play');
  p = g.reduce(p, { t: 'shoot', cell: p.fleets[1][0][0] }, 0);
  assert.ok(p.last?.hit && p.turn === 0, 'a hit shoots again');
  const steps = LEVELS.map((d) => {
    let n = 0;
    for (let i = 0; i < 20; i++) n += playOut(g, 2, i * 7, d).steps;
    return Math.round(n / 20);
  });
  assert.ok(steps[2] < steps[0], 'hard aims better than easy');
  report.push(`naval: disparos ${steps.join('/')}`);
}
(globalThis as unknown as { console: { log: (...a: unknown[]) => void } }).console.log(`nuevos OK · ${report.join(' · ')}`);
