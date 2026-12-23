/**
 * Tiny self-check for the pure game logic and the network protocol (fake in-memory transport).
 * Not imported by the app. Run: cd apps/mobile && npx tsx src/features/call/games/__checks__.ts
 */
import { EMOJI_PUZZLES, FORBIDDEN, MIME, TRIVIA, WHO_AM_I, CHALLENGES } from './banks';
import { applyAction, applyTick, createSession, GAMES } from './registry';
import { decodePoints, DRAW_MS, encodePoints, isNearGuess, isRightGuess, MAX_INK, type DibujoData } from './logic/dibujo';
import { HIDDEN } from '@/features/arcade/games/cartas/deck';
import type { OchoState } from '@/features/arcade/games/ocholocos/logic';
import { getBuiltinPack } from '@/features/learn/content/builtin';
import type { ColeData } from './logic/cole';
import { TABLETOP, type MesaData } from './logic/mesa';
import { GameNet } from './net';
import type { GameCtx, GameSession, GameWire } from './types';
import { acceptSnapshot, electHost, utf8Decode, utf8Encode } from './util';

let failures = 0;
function check(name: string, ok: boolean) {
  if (!ok) failures++;
  console.log(`${ok ? '✔' : '✘'} ${name}`);
}

let seed = 42;
const rand = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
let now = 1_000_000;
const players = ['a', 'b', 'c'];
const ctx = (): GameCtx => ({ now, rand, present: players });
const act = (s: GameSession, type: string, from: string, extra: Record<string, unknown> = {}) => applyAction(s, { type, from, ...extra }, ctx());

check('banks ≥ 60', [WHO_AM_I, FORBIDDEN, MIME, EMOJI_PUZZLES, TRIVIA, CHALLENGES].every((b) => b.length >= 60));
check('utf8 roundtrip', utf8Decode(utf8Encode('¡Hola ñandú 🐼👩‍🏫!')) === '¡Hola ñandú 🐼👩‍🏫!');
check('host election skips observers & absent', electHost(['c', 'b', 'a'], ['observer-x', 'c', 'b']) === 'b');
check('host election fallback', electHost(['z'], ['observer-x', 'q']) === 'q');

// ¿Quién soy?
let s = createSession('quien-soy', 'a', players, ctx());
check('quien-soy distinct words', new Set(Object.values((s.data as { words: Record<string, string> }).words)).size === 3);
s = act(s, 'claim', 'a');
s = act(s, 'vote', 'b', { target: 'a', ok: true });
check('quien-soy majority of 2 others = 1 vote', s.scores.a === 1);
s = act(s, 'vote', 'a', { target: 'a', ok: true });
check('quien-soy no self vote', s.scores.a === 1);

// ¡No lo digas!
s = createSession('no-lo-digas', 'a', players, ctx());
s = act(s, 'said', 'b', { target: 'a' });
check('no-lo-digas needs 2 votes with 3 players', !(s.data as { out: string[] }).out.includes('a'));
s = act(s, 'said', 'c', { target: 'a' });
check('no-lo-digas eliminated', (s.data as { out: string[] }).out.includes('a'));
s = act(s, 'said', 'c', { target: 'b' });
s = act(s, 'said', 'a', { target: 'b' });
check('no-lo-digas last standing wins', s.over && s.winners[0] === 'c');

// Número
s = createSession('numero', 'a', players, ctx());
s = act(s, 'hint', 'b', { target: 'a', k: 'up' });
s = act(s, 'hint', 'c', { target: 'a', k: 'up' });
check('numero debounces double hint', (s.data as { attempts: Record<string, number> }).attempts.a === 1);
now += 2000;
s = act(s, 'hint', 'b', { target: 'a', k: 'ok' });
check('numero solved', (s.data as { solved: string[] }).solved.includes('a'));

// Trivia timer
s = createSession('trivia', 'a', players, ctx());
now += 16_000;
s = applyTick(s, ctx());
check('trivia reveals after timeout', (s.data as { phase: string }).phase === 'reveal');

// PPT bracket with 3 players: one bye
s = createSession('ppt', 'a', players, ctx());
for (let i = 0; i < 40 && !s.over; i++) {
  const d = s.data as { a: string; b: string; phase: string };
  if (d.phase === 'choose') {
    s = act(s, 'choose', d.a, { c: 'piedra' });
    s = act(s, 'choose', d.b, { c: 'tijera' });
  } else {
    now += 5000;
    s = applyTick(s, ctx());
  }
}
check('ppt tournament ends with a champion', s.over && s.winners.length === 1);

// Snapshot acceptance
const x = createSession('emoji', 'a', players, ctx());
const y = { ...x, sid: 'zzz', startedAt: x.startedAt + 1 };
check('earliest session wins', acceptSnapshot(y, x) && !acceptSnapshot(x, y));
check('newer version accepted', acceptSnapshot(x, { ...x, v: x.v + 1 }));

// ───────────────────── Protocol over a fake in-memory transport ─────────────────────

interface Peer {
  id: string;
  hidden: boolean;
  net: GameNet;
  inbox: number;
}
let busNow = 5_000_000;
const clock = { now: () => busNow, rand };
const peers = new Map<string, Peer>();
const queue: { from: string; to: string; json: string }[] = [];
const sent: { from: string; to: string[] | 'all'; wire: GameWire }[] = [];

function addPeer(id: string, hidden = false): Peer {
  const t = {
    get me() {
      return hidden ? null : id;
    },
    present: () => [...peers.values()].filter((p) => !p.hidden).map((p) => p.id),
    send: (wire: GameWire, to?: string[]) => {
      if (hidden) return;
      sent.push({ from: id, to: to ?? 'all', wire });
      for (const p of peers.values()) {
        if (p.id === id) continue;
        if (to && !to.includes(p.id)) continue;
        queue.push({ from: id, to: p.id, json: JSON.stringify(wire) }); // serialize like the wire does
      }
    },
  };
  const peer: Peer = { id, hidden, inbox: 0, net: new GameNet(t, () => {}, clock) };
  peers.set(id, peer);
  for (const p of peers.values()) if (p.id !== id && !hidden) p.net.participantJoined(id);
  return peer;
}
function flush() {
  for (let n = 0; queue.length && n < 10_000; n++) {
    const m = queue.shift()!;
    const p = peers.get(m.to);
    if (!p) continue;
    p.inbox++;
    p.net.receive(m.from, JSON.parse(m.json));
  }
}
function leave(id: string) {
  const p = peers.get(id)!;
  peers.delete(id);
  for (const q of peers.values()) if (!p.hidden) q.net.participantLeft(id);
  flush();
}
function advance(ms: number) {
  for (let t = 0; t < ms; t += 250) {
    busNow += 250;
    for (const p of peers.values()) p.net.tick();
    flush();
  }
}
const mesaOf = (p: Peer) => p.net.session?.data as MesaData;
const ocho = (p: Peer) => mesaOf(p).state as OchoState;

const A = addPeer('a');
const B = addPeer('b');
const C = addPeer('c');
const O = addPeer('observer-mom', true);

// Ocho locos: hidden hands
A.net.start('mesa', { tb: 'ocholocos', seat: ['a', 'b', 'c'], names: { a: 'Ana', b: 'Beto', c: 'Caro' } });
flush();
check('mesa: everyone has the session', [A, B, C, O].every((p) => p.net.session?.game === 'mesa' && p.net.session.sid === A.net.session!.sid));
check('mesa: 3 kid seats, no bots', mesaOf(A).seats.length === 3 && mesaOf(A).seats.every((s) => !s.cpu));
check('mesa: B sees only its own hand', ocho(B).hands[1].every((c) => c !== HIDDEN) && ocho(B).hands[0].every((c) => c === HIDDEN) && ocho(B).hands[2].every((c) => c === HIDDEN));
check('mesa: C sees only its own hand', ocho(C).hands[2].every((c) => c !== HIDDEN) && ocho(C).hands[1].every((c) => c === HIDDEN));
check('mesa: host renders its own view', ocho(A).hands[0].every((c) => c !== HIDDEN) && ocho(A).hands[1].every((c) => c === HIDDEN));
check('mesa: observer (parent) sees no hand', ocho(O).hands.every((h) => h.every((c) => c === HIDDEN)) && ocho(O).deck.every((c) => c === HIDDEN));
check('mesa: full state only to the next host candidate (b)', B.net.hasFull && !C.net.hasFull && !O.net.hasFull);
const leaked = sent.filter((m) => m.wire.t === 'state' && m.wire.view === 'full');
check('mesa: full snapshots are always targeted to one kid', leaked.length > 0 && leaked.every((m) => m.to !== 'all' && m.to.length === 1 && m.to[0] === 'b'));
const pubs = sent.filter((m) => m.wire.t === 'state' && m.to === 'all');
check('mesa: broadcasts are public views only', pubs.length > 0 && pubs.every((m) => m.wire.t === 'state' && m.wire.view === 'pub' && (m.wire.s.data as MesaData & { state: OchoState }).state.hands.every((h) => h.every((c) => c === HIDDEN))));

const full = () => (A.net as unknown as { full: GameSession<MesaData> }).full;
const turnOf = () => (full().data.state as OchoState).turn;
const v0 = A.net.session!.v;
const notTurn = [A, B, C].find((_, i) => i !== turnOf())!;
notTurn.net.act({ type: 'move', m: { t: 'draw' } });
flush();
check('mesa: out-of-turn move is dropped', A.net.session!.v === v0);
// spoofed sender in the payload is ignored: the transport identity wins
const cur = [A, B, C][turnOf()];
const spoofer = [A, B, C].find((p) => p !== cur && p !== A) ?? B;
spoofer.net.act({ type: 'move', m: { t: 'draw' }, from: cur.id });
flush();
check('mesa: spoofed `from` is ignored', A.net.session!.v === v0);
O.net.act({ type: 'move', m: { t: 'draw' } });
flush();
check('mesa: observers cannot act', A.net.session!.v === v0);
const move = TABLETOP.ocholocos.legalMoves(full().data.state)[0];
cur.net.act({ type: 'move', m: move });
flush();
check('mesa: legal move from the right kid is applied everywhere', A.net.session!.v > v0 && B.net.session!.v === A.net.session!.v && C.net.session!.v === A.net.session!.v);
check('mesa: views still redacted after a move', ocho(C).hands[0].every((c) => c === HIDDEN) && ocho(C).hands[2].every((c) => c !== HIDDEN));

// Host leaves: B (candidate, has the full state) takes over and A's seat becomes a bot.
const before = (B.net as unknown as { full: GameSession<MesaData> }).full.data.state as OchoState;
leave('a');
check('mesa: candidate takes over as host', B.net.isHost && C.net.session?.host === 'b');
const bFull = (B.net as unknown as { full: GameSession<MesaData> }).full;
check('mesa: takeover keeps the real hands', JSON.stringify((bFull.data.state as OchoState).hands) === JSON.stringify(before.hands));
check('mesa: leaver seat played by a bot', bFull.data.seats[0].cpu && bFull.data.seats[0].id === 'a');
check('mesa: new candidate gets the full state', C.net.hasFull);
const vT = B.net.session!.v;
for (let i = 0; i < 40 && turnOf2() !== 0 && !B.net.session!.over; i++) {
  const st = (B.net as unknown as { full: GameSession<MesaData> }).full.data.state as OchoState;
  const who = st.turn === 1 ? B : C;
  const m = TABLETOP.ocholocos.legalMoves(st)[0];
  if (m) who.net.act({ type: 'move', m });
  flush();
}
function turnOf2() {
  return ((B.net as unknown as { full: GameSession<MesaData> }).full.data.state as OchoState).turn;
}
if (!B.net.session!.over && turnOf2() === 0) {
  const vb = B.net.session!.v;
  advance(2000);
  check('mesa: bot plays the empty seat', B.net.session!.v > vb);
} else check('mesa: game advanced after takeover', B.net.session!.v > vT);
B.net.end();
flush();
check('mesa: end clears everyone', !B.net.session && !C.net.session && !O.net.session);

// Race (Tuercas): everyone plays at once on their own board; a bot takes over from a kid who leaves
{
  const E1 = addPeer('r1');
  const E2 = addPeer('r2');
  E1.net.start('mesa', { tb: 'tuercas', seat: ['r1', 'r2'], variant: '4', difficulty: 'dificil' });
  flush();
  type Race = { cpu: boolean[]; boards: { moves: number; sol: [number, number][] }[] };
  const race = (p: Peer) => mesaOf(p).state as Race;
  check('race: rivals get my board without the solution', race(E2).boards[0].sol.length === 0 && race(E2).boards[1].sol.length > 0);
  for (const p of [E2, E1]) {
    const [from, to] = ((E1.net as unknown as { full: GameSession<MesaData> }).full.data.state as Race).boards[0].sol[0];
    p.net.act({ type: 'move', m: { t: 'mv', from, to } });
    flush();
  }
  check('race: both kids move without waiting for a turn', race(E1).boards.every((b) => b.moves === 1));
  const vr = E1.net.session!.v;
  E1.net.act({ type: 'move', m: { t: 'tick' } });
  flush();
  check('race: kids cannot move the clock', E1.net.session!.v === vr);
  leave('r2');
  advance(60_000);
  check('race: the bot finishes the board of the kid who left', E1.net.session!.over && (mesaOf(E1).result?.winners[0] ?? -1) === 1);
  E1.net.end();
  flush();
  leave('r1');
}

// Gato vs Pandi Bot (1 kid + bot): CPU runs on the host tick
B.net.start('mesa', { tb: 'gato', seat: ['b'], bots: 1 });
flush();
check('mesa: bot seat added', mesaOf(B).seats.length === 2 && mesaOf(B).seats[1].cpu && mesaOf(B).seats[1].id === null);
check('mesa: C watches (not seated)', !B.net.session!.players.includes('c'));
B.net.act({ type: 'move', m: { cell: 4 } });
flush();
const vg = B.net.session!.v;
advance(1500);
check('mesa: bot answered', B.net.session!.v > vg && (mesaOf(C).state as { board: (number | null)[] }).board.filter((x) => x === 1).length === 1);
C.net.act({ type: 'sys:join' });
flush();
check('mesa: watcher takes the bot seat', mesaOf(B).seats[1].id === 'c' && !mesaOf(B).seats[1].cpu && B.net.session!.players.includes('c'));
B.net.end();
flush();

// Trivia del colegio: the answer never leaves the host before the reveal
const pack = getBuiltinPack('builtin:matematicas:sumas:3')!;
const pinfo = { id: pack.id, title: pack.title, emoji: '➕', color: '#000', subject: pack.subject, grade: pack.grade };
sent.length = 0;
check('cole: starts with a pack', B.net.start('cole', { pack: pinfo, source: pack }));
flush();
const cd = (p: Peer) => p.net.session?.data as ColeData;
check('cole: 10 rounds', cd(B).total === 10);
check('cole: kids/observer get no rounds and no answer', [C, O].every((p) => cd(p).rounds.length === 0 && !('answer' in cd(p).q) && !('explanation' in cd(p).q) && cd(p).reveal === null));
const nonFull = sent.filter((m) => m.wire.t === 'state' && m.wire.view !== 'full');
check('cole: no non-candidate message carries the answers', nonFull.every((m) => m.wire.t === 'state' && (m.wire.s.data as ColeData).rounds.length === 0));
check('cole: start without a pack fails cleanly', !C.net.start('cole', {}) && C.net.session?.host === 'b');
const right = (B.net as unknown as { full: GameSession<ColeData> }).full.data.rounds[0].answer;
C.net.act({ type: 'answer', i: right });
flush();
check('cole: B can’t see C’s choice before the reveal', cd(B).answers.c?.a === -1 && cd(C).answers.c?.a === right);
busNow += 3000;
B.net.act({ type: 'answer', i: (right + 1) % cd(B).q.options.length });
flush();
check('cole: everyone answered → reveal', cd(C).phase === 'reveal' && cd(C).reveal?.answer === right && cd(O).phase === 'reveal');
check('cole: right answer scores 100+, wrong 0', (C.net.session!.scores.c ?? 0) >= 100 && (C.net.session!.scores.b ?? 0) === 0);
advance(7000);
check('cole: next round after the reveal', cd(C).idx === 1 && cd(C).phase === 'q');
advance(25_000);
check('cole: timeout reveals without answers', cd(C).idx >= 1 && (cd(C).phase === 'reveal' || cd(C).idx >= 2));

// Dibuja y adivina
{
  const D = (x: GameSession) => x.data as DibujoData;
  check('dibujo: guess normalize (accents, article, plural)', isRightGuess('  Un PLATANO! ', 'Plátano') && isRightGuess('pingüinos', 'Pingüino') && isRightGuess('la sandia', 'Sandía') && !isRightGuess('gat', 'Gato'));
  check('dibujo: near = one typo', isNearGuess('jirafo', 'Jirafa') && isNearGuess('elefnte', 'Elefante') && !isNearGuess('perro', 'Gato'));
  check('dibujo: points roundtrip', decodePoints(encodePoints([{ x: 0, y: 1 }, { x: 0.5, y: 0.25 }])).every((p, i) => Math.abs(p.x - [0, 0.5][i]) < 0.001 && Math.abs(p.y - [1, 0.25][i]) < 0.001));
  let g = createSession('dibujo', 'a', players, ctx(), { theme: 'animales' });
  const drawer = D(g).drawer;
  const guessers = players.filter((p) => p !== drawer);
  const word = D(g).word;
  check('dibujo: 3 players draw twice', D(g).turnsEach === 2 && D(g).order.length === 3);
  const priv = GAMES.dibujo.viewFor!(g, guessers[0]);
  check('dibujo: guessers never get the word', D(priv).word === '' && D(priv).used.length === 0 && D(GAMES.dibujo.viewFor!(g, null)).word === '' && D(GAMES.dibujo.viewFor!(g, drawer)).word === word);
  check('dibujo: mask hides letters', D(g).mask.every((ch) => ch === '_' || ch === ' ') && D(g).mask.length === word.length);
  g = act(g, 'stroke', drawer, { c: 1, w: 1, p: encodePoints([{ x: 0.1, y: 0.1 }, { x: 0.5, y: 0.5 }]) });
  g = act(g, 'stroke', guessers[0], { c: 1, w: 1, p: 'AAAAAAAA' });
  g = act(g, 'stroke', drawer, { c: 99, w: 1, p: 'AAAA' });
  g = act(g, 'stroke', drawer, { c: 1, w: 1, p: '<script>' });
  check('dibujo: only the drawer draws valid strokes', D(g).strokes.length === 1);
  let big = g;
  for (let i = 0; i < 12; i++) big = act(big, 'stroke', drawer, { c: 0, w: 0, p: 'A'.repeat(1600) });
  check('dibujo: ink is capped', D(big).ink <= MAX_INK);
  g = act(g, 'undo', drawer);
  check('dibujo: undo', D(g).strokes.length === 0 && D(g).ink === 0);
  g = act(g, 'guess', guessers[0], { text: 'zzz' });
  g = act(g, 'guess', drawer, { text: word });
  check('dibujo: wrong guess counted, drawer cannot guess', D(g).tries[guessers[0]] === 1 && D(g).phase === 'draw');
  now += DRAW_MS * 0.8;
  g = applyTick(g, ctx());
  g = applyTick(g, ctx());
  check('dibujo: hints appear with time', D(g).hints.length >= 1 && D(g).mask.some((ch) => ch !== '_' && ch !== ' '));
  g = act(g, 'guess', guessers[1], { text: `una ${word.toLowerCase()}` });
  check('dibujo: first right guess wins +2, drawer +1', D(g).phase === 'reveal' && D(g).winner === guessers[1] && g.scores[guessers[1]] === 2 && g.scores[drawer] === 1);
  g = act(g, 'guess', guessers[0], { text: word });
  check('dibujo: no second winner', g.scores[guessers[0]] === 0);
  now += 5000;
  g = applyTick(g, ctx());
  check('dibujo: next drawer, new word', D(g).phase === 'draw' && D(g).drawer !== drawer && D(g).turn === 1 && D(g).strokes.length === 0);
  for (let i = 0; i < 10 && !g.over; i++) {
    now += DRAW_MS + 10;
    g = applyTick(g, ctx());
    now += 5000;
    g = applyTick(g, ctx());
  }
  check('dibujo: ends after everyone drew twice', g.over && g.winners.includes(guessers[1]));
  let l = createSession('dibujo', 'a', players, ctx());
  l = applyAction(l, { type: 'sys:left', from: D(l).drawer }, ctx());
  check('dibujo: drawer leaves → reveal', D(l).phase === 'reveal' && D(l).winner === null);
}

console.log(failures ? `\n${failures} check(s) failed` : '\nAll good 🐼');
