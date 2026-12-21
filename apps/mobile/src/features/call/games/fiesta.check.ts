/**
 * Self-check for "Fiesta en vivo" (live arena games in calls): wire codec, lobby/round reducer,
 * and the host/guest runners over a fake in-memory network with latency, jitter, packet loss and
 * a host that leaves. Not imported by the app.
 * Run: cd apps/mobile && npx tsx src/features/call/games/fiesta.check.ts
 */
import type { PlayerInput } from '@/features/arcade/engine/arena';
import * as equiposSim from '@/features/arcade/games/equipos/sim';
import type { PlayerProfile } from '@/features/arcade/types';
import { COUNTDOWN_MS, fiestaSeatOf, ROUND_END_MS, type FiestaData } from './logic/fiesta';
import { GameNet, type GameTransport } from './net';
import { applyAction, applyTick, createSession } from './registry';
import { decodeFrame, decodeHud, decodeInput, encodeFrame, encodeHud, encodeInput, RT_FRAME, RT_INPUT, seqNewer } from './rt/codec';
import { GuestView, InputSender, RENDER_DELAY_MS } from './rt/guest';
import { HostRunner } from './rt/host';
import { RT_GAMES, RT_IDS, rtLayout } from './rt/sims';
import type { GameCtx, GameSession, GameWire } from './types';

let failures = 0;
function check(name: string, ok: boolean) {
  if (!ok) failures++;
  console.log(`${ok ? '✔' : '✘'} ${name}`);
}
let seed = 7;
const rand = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;

// ───────────────────── codec ─────────────────────
{
  const slots = 20;
  const buf = new Array(2 + slots * 5).fill(0);
  buf[0] = 0.4;
  buf[1] = -0.6;
  const put = (slot: number, x: number, y: number, s: number, rot: number, tint: number) => buf.splice(2 + slot * 5, 5, x, y, s, rot, tint);
  put(0, 12.34, 56.78, 1, 0.5, -1);
  put(3, 99.99, -42.5, 1.25, 31.4, 4); // big rotation wraps
  put(19, 0, 100, 0.5, -3, 9);
  const bytes = encodeFrame(300, 65535, buf, [{ type: 'good', player: 2 }, { type: 'shake' }]);
  const f = decodeFrame(bytes, buf.length)!;
  const near = (a: number, b: number, eps: number) => Math.abs(a - b) <= eps;
  check('codec: frame size is 8 + 9 per visible sprite + 2 per event', bytes.length === 8 + 3 * 9 + 2 * 2);
  check('codec: key and seq wrap', f.key === (300 & 255) && f.seq === 65535);
  check('codec: sprites roundtrip', near(f.buf[2], 12.34, 0.01) && near(f.buf[3], 56.78, 0.01) && near(f.buf[2 + 3 * 5 + 1], -42.5, 0.01) && near(f.buf[2 + 3 * 5 + 2], 1.25, 0.03) && f.buf[2 + 3 * 5 + 4] === 4);
  const wrapped = f.buf[2 + 3 * 5 + 3];
  check('codec: rotation is wrapped but equivalent', near(Math.cos(wrapped), Math.cos(31.4), 0.001) && near(Math.sin(wrapped), Math.sin(31.4), 0.001));
  check('codec: hidden sprites stay hidden', f.buf[2 + 1 * 5 + 2] === 0 && f.buf[2 + 10 * 5 + 2] === 0);
  check('codec: shake + events', near(f.buf[0], 0.4, 0.05) && near(f.buf[1], -0.6, 0.05) && f.events.length === 2 && f.events[0].player === 2 && f.events[1].player === undefined);
  const inp = decodeInput(encodeInput(5, 257, { x: -1, y: 0.5, action: true }))!;
  check('codec: input roundtrip', inp.key === 5 && inp.seq === 1 && near(inp.input.x, -1, 0.01) && near(inp.input.y, 0.5, 0.01) && inp.input.action);
  const hud = decodeHud(encodeHud(9, { scores: ['🎋3', 4], timeLeft: 12.34, extra: { team: [3, 4] } }))!;
  check('codec: hud roundtrip (utf8)', hud.key === 9 && hud.hud.scores[0] === '🎋3' && hud.hud.scores[1] === 4 && hud.hud.timeLeft === 12.3 && (hud.hud.extra as { team: number[] }).team[1] === 4);
  check('codec: garbage is rejected', decodeFrame(new Uint8Array([1, 2, 3]), 100) === null && decodeInput(new Uint8Array([9, 9, 9, 9, 9, 9])) === null && decodeHud(new Uint8Array([3, 1, 123])) === null);
  check('codec: seqNewer handles wrap', seqNewer(2, 65534) && !seqNewer(65534, 2) && !seqNewer(5, 5));
  check('sims: every game fits one byte per slot', RT_IDS.every((id) => RT_GAMES[id].slots <= 255));
  const worst = encodeFrame(1, 1, new Array(2 + equiposSim.SLOTS * 5).fill(1));
  check(`codec: worst equipos frame is small (${worst.length} bytes)`, worst.length < 1200);
}

// ───────────────────── reducer ─────────────────────
{
  let now = 1_000_000;
  const kids = ['a', 'b', 'c'];
  const ctx = (present = kids): GameCtx => ({ now, rand, present });
  const act = (s: GameSession, type: string, from: string, extra: Record<string, unknown> = {}) => applyAction(s, { type, from, ...extra }, ctx());
  const d = (s: GameSession) => s.data as FiestaData;
  let s = createSession('fiesta', 'a', kids, ctx(), { rt: 'equipos', rounds: 3 });
  check('fiesta: team game starts in the lobby with 4 seats (3 kids + 1 bot)', d(s).phase === 'lobby' && d(s).seats.length === 4 && d(s).seats.filter((x) => x.id === null).length === 1 && s.players.length === 3);
  check('fiesta: mixed teams by default', JSON.stringify(d(s).teams) === '[0,1,0,1]');
  const bTeam = d(s).teams![fiestaSeatOf(d(s), 'b')];
  s = act(s, 'team', 'b', { team: 1 - bTeam });
  check('fiesta: full team (no bot to swap with) refuses the change', d(s).teams![fiestaSeatOf(d(s), 'b')] === bTeam);
  s = act(s, 'team', 'a', { team: 1 });
  check('fiesta: kid swaps places with a bot of the other team', d(s).teams![fiestaSeatOf(d(s), 'a')] === 1 && d(s).seats.filter((x) => x.id).length === 3);
  s = act(s, 'size', 'b', { size: '3' });
  check('fiesta: only the host changes the team size', d(s).seats.length === 4);
  s = act(s, 'size', 'a', { size: '4' });
  check('fiesta: 4 contra 4 → 8 seats, kids kept', d(s).seats.length === 8 && s.players.length === 3 && d(s).tally.length === 8);
  s = act(s, 'size', 'a', { size: '3x2' });
  check('fiesta: three teams of 2', d(s).seats.length === 6 && new Set(d(s).teams).size === 3);
  s = act(s, 'size', 'a', { size: '2' });
  s = act(s, 'go', 'b');
  check('fiesta: only the host starts', d(s).phase === 'lobby');
  s = act(s, 'go', 'a');
  check('fiesta: go → countdown', d(s).phase === 'countdown' && d(s).startAt === now + COUNTDOWN_MS && d(s).runner === 'a');
  const run1 = d(s).run;
  s = act(s, 'rt:round', 'a', { run: run1, ranking: [0, 2, 1, 3] });
  check('fiesta: no result before play', d(s).phase === 'countdown');
  now += COUNTDOWN_MS + 10;
  s = applyTick(s, ctx());
  check('fiesta: countdown → play', d(s).phase === 'play');
  s = act(s, 'rt:round', 'b', { run: run1, ranking: [1, 3, 0, 2] });
  check('fiesta: a guest cannot report the round', d(s).phase === 'play');
  s = act(s, 'rt:round', 'a', { run: run1 + 5, ranking: [1, 3, 0, 2] });
  check('fiesta: a stale run is ignored', d(s).phase === 'play');
  s = act(s, 'rt:round', 'a', { run: run1, ranking: [99] });
  check('fiesta: bad ranking is ignored', d(s).phase === 'play');
  s = act(s, 'rt:round', 'a', { run: run1, ranking: [1, 3, 0, 2], scores: ['🎋15', '🎋9', '🎋15', '🎋9'] });
  const t = d(s).teams!;
  check('fiesta: the whole team wins the round', d(s).phase === 'roundEnd' && d(s).tally.every((v, i) => v === (t[i] === t[1] ? 1 : 0)));
  now += ROUND_END_MS + 10;
  s = applyTick(s, ctx());
  check('fiesta: next round with a new seed and run', d(s).phase === 'countdown' && s.round === 2 && d(s).run === run1 + 1);
  // c leaves and comes back: bot in between
  s = applyAction(s, { type: 'sys:left', from: 'c' }, ctx(['a', 'b']));
  check('fiesta: a kid who leaves is played by a bot', d(s).seats[fiestaSeatOf(d(s), 'c')].cpu && !s.players.includes('c') && d(s).phase === 'countdown' && d(s).run === run1 + 1);
  s = act(s, 'sys:join', 'c');
  check('fiesta: and gets the seat back', !d(s).seats[fiestaSeatOf(d(s), 'c')].cpu && s.players.includes('c'));
  s = act(s, 'sys:join', 'zed');
  check('fiesta: a watcher takes the bot seat', fiestaSeatOf(d(s), 'zed') >= 0 && d(s).seats.every((x) => x.id !== null));
  s = act(s, 'sys:join', 'observer-mom');
  check('fiesta: observers never sit', fiestaSeatOf(d(s), 'observer-mom') < 0);
  for (let r = 2; r <= 3; r++) {
    now += COUNTDOWN_MS + 10;
    s = applyTick(s, ctx());
    s = act(s, 'rt:round', 'a', { run: d(s).run, ranking: [1, 3, 0, 2] });
    now += ROUND_END_MS + 10;
    s = applyTick(s, ctx());
  }
  const winnersTeam = t[1];
  check('fiesta: podium after the last round, winners = kids of the best team', s.over && s.winners.length > 0 && s.winners.every((id) => d(s).teams![fiestaSeatOf(d(s), id)] === winnersTeam) && s.winners.every((id) => s.scores[id] === 3));

  let solo = createSession('fiesta', 'a', ['a', 'b'], ctx(['a', 'b']), { rt: 'monedas', rounds: 1 });
  check('fiesta: free-for-all skips the lobby, 4 seats', d(solo).phase === 'countdown' && d(solo).seats.length === 4 && d(solo).teams === null);
  let ok = true;
  try {
    createSession('fiesta', 'a', ['a'], ctx(['a']), { rt: 'nope' });
    ok = false;
  } catch {
    /* expected */
  }
  check('fiesta: unknown game refuses to start', ok);
  const nine = createSession('fiesta', 'k0', Array.from({ length: 9 }, (_, i) => `k${i}`), ctx(), { rt: 'equipos' });
  check('fiesta: 9 kids → 8 play (4 vs 4), 1 watches', d(nine).seats.length === 8 && nine.players.length === 8 && rtLayout('equipos', 8).seats === 8);
  now += COUNTDOWN_MS + 10;
  solo = applyTick(applyTick(solo, ctx(['a', 'b'])), ctx(['a', 'b']));
  solo = applyAction(solo, { type: 'rt:round', from: 'a', run: d(solo).run, ranking: [2, 0, 1, 3] }, ctx(['a', 'b']));
  now += ROUND_END_MS + 10;
  solo = applyTick(solo, ctx(['a', 'b']));
  check('fiesta: a bot can win (nobody on the podium)', solo.over && solo.winners.length === 0);
}

// ───────────────────── live round over a lossy network ─────────────────────
interface Packet {
  at: number;
  from: string;
  to: string[] | null;
  bytes: Uint8Array;
}
function lossyNet(opts: { latency: number; jitter: number; loss: number }) {
  let queue: Packet[] = [];
  let sent = 0;
  let lost = 0;
  let bytes = 0;
  return {
    send(now: number, from: string, to: string[] | null, data: Uint8Array) {
      sent++;
      bytes += data.length;
      if (rand() < opts.loss) {
        lost++;
        return;
      }
      queue.push({ at: now + opts.latency + rand() * opts.jitter, from, to, bytes: data });
    },
    /** Packets due at `now` (jitter may reorder them). */
    due(now: number): Packet[] {
      const out = queue.filter((p) => p.at <= now);
      queue = queue.filter((p) => p.at > now);
      return out;
    },
    stats: () => ({ sent, lost, bytes }),
  };
}

function liveRound(name: string, net: ReturnType<typeof lossyNet>, seconds: number) {
  const entry = RT_GAMES.equipos;
  const layout = rtLayout('equipos', 3, '2');
  const ids = ['host', 'bea', 'caro'];
  const players: PlayerProfile[] = Array.from({ length: layout.seats }, (_, i) => ({ name: `P${i}`, emoji: '🐼', color: '#fff', cpu: i >= ids.length }));
  const key = 4;
  let now = 0;
  let over: number[] | null = null;
  const host = new HostRunner({ entry, players, seed: 99, difficulty: 'normal', teams: layout.teams, key, send: (b) => net.send(now, 'host', null, b), onOver: (r) => (over = r) });
  const len = host.buf.length;
  const guests = ['bea', 'caro', 'observer-mom'].map((id) => ({ id, view: new GuestView(len, key), sender: new InputSender(key), out: new Array<number>(len).fill(0), maxErr: 0, jumps: 0, prevX: NaN }));
  const beaSeat = 1;
  const xOf = (buf: number[], seat: number) => buf[2 + (equiposSim.SLOT.critters + seat) * 5];
  const startX = xOf(host.buf, beaSeat);
  host.running = true;
  let hostFrames = 0;
  let inputsSeen = 0;
  for (let step = 0; step < seconds * 60 && !over; step++) {
    now += 1000 / 60;
    // host's own stick + guests' sticks (observers never send)
    host.setInput(0, { x: 0, y: 1, action: false }, now);
    for (const g of guests.slice(0, 2)) {
      const want: PlayerInput = g.id === 'bea' ? { x: -1, y: 0, action: step % 90 === 0 } : { x: 0, y: step % 120 < 60 ? -1 : 1, action: false };
      const pkt = g.sender.poll(want, now);
      if (pkt) net.send(now, g.id, ['host'], pkt);
    }
    for (const p of net.due(now)) {
      if (p.bytes[0] === RT_INPUT && (!p.to || p.to.includes('host'))) {
        const seat = ids.indexOf(p.from);
        const inp = decodeInput(p.bytes);
        if (seat > 0 && inp && inp.key === key) {
          host.setInput(seat, inp.input, now, inp.seq);
          inputsSeen++;
        }
      } else if (p.from === 'host') {
        if (p.bytes[0] === RT_FRAME) hostFrames++;
        for (const g of guests) g.view.receive(p.bytes, now);
      }
    }
    host.advance(now);
    for (const g of guests) {
      if (!g.view.sample(now, g.out)) continue;
      const x = xOf(g.out, beaSeat);
      g.maxErr = Math.max(g.maxErr, Math.abs(x - xOf(host.buf, beaSeat)));
      if (!Number.isNaN(g.prevX) && Math.abs(x - g.prevX) > 6) g.jumps++;
      g.prevX = x;
    }
  }
  const st = net.stats();
  const kbps = (st.bytes * 8) / 1000 / (now / 1000);
  console.log(`  ${name}: ${st.sent} paquetes (${st.lost} perdidos), ${kbps.toFixed(0)} kbit/s en total, error máx. de posición ${guests[0].maxErr.toFixed(1)} u`);
  return { host, guests, over, startX, hostFrames, inputsSeen, xOf, beaSeat, now, kbps };
}

{
  const clean = liveRound('red buena (40 ms)', lossyNet({ latency: 40, jitter: 5, loss: 0 }), 6);
  check('rt: host streams ~20 frames/s', clean.hostFrames > 6 * 17 && clean.hostFrames <= 6 * 21);
  check('rt: guest inputs reach the sim (Bea crossed the field)', clean.xOf(clean.host.buf, clean.beaSeat) < clean.startX - 20 && clean.inputsSeen > 30);
  check('rt: guests and the observer render the round', clean.guests.every((g) => g.view.accepted > 80 && g.view.hud !== null && g.view.hud.scores.length === 4));
  check('rt: interpolation stays close to the host and never jumps', clean.guests.every((g) => g.maxErr < 12 && g.jumps === 0));
  check('rt: guest input is throttled (≤ 30 packets/s each)', clean.inputsSeen <= 2 * 6 * 31);
  check(`rt: bandwidth is small (${clean.kbps.toFixed(0)} kbit/s)`, clean.kbps < 160);

  const bad = liveRound('red mala (150 ms ± 80, 25 % de pérdida)', lossyNet({ latency: 150, jitter: 80, loss: 0.25 }), 8);
  check('rt: lossy network still plays (frames arrive, some dropped as stale)', bad.guests.every((g) => g.view.accepted > 8 * 20 * 0.5));
  check('rt: reordered frames are dropped, never shown', bad.guests.some((g) => g.view.dropped > 0));
  check('rt: inputs still drive the critter with 25 % loss', bad.xOf(bad.host.buf, bad.beaSeat) < bad.startX - 20);
  check('rt: the view never runs ahead of the newest frame', bad.guests.every((g) => g.view.silence(bad.now) >= 0 && g.maxErr < 30));

  // a kid whose packets stop (left the call): the bot takes the seat when the session says so
  const net = lossyNet({ latency: 30, jitter: 0, loss: 0 });
  const entry = RT_GAMES.equipos;
  const players: PlayerProfile[] = [0, 1, 2, 3].map((i) => ({ name: `P${i}`, emoji: '🐼', color: '#fff', cpu: i >= 2 }));
  let now = 0;
  let ranking: number[] | null = null;
  const host = new HostRunner({ entry, players, seed: 5, difficulty: 'normal', teams: [0, 1, 0, 1], key: 1, send: (b) => net.send(now, 'host', null, b), onOver: (r) => (ranking = r) });
  const x0 = host.buf[2 + (equiposSim.SLOT.critters + 1) * 5];
  host.advance((now += 16));
  check('rt: frozen during the countdown but frames flow', net.stats().sent >= 2 && host.buf[2 + (equiposSim.SLOT.critters + 1) * 5] === x0);
  host.running = true;
  for (let i = 0; i < 120; i++) host.advance((now += 1000 / 60));
  const still = host.buf[2 + (equiposSim.SLOT.critters + 1) * 5];
  check('rt: a kid with no input stands still (not a bot yet)', Math.abs(still - x0) < 1);
  host.setSeats(players.map((p, i) => ({ cpu: !!p.cpu || i === 1 })));
  for (let i = 0; i < 240; i++) host.advance((now += 1000 / 60));
  check('rt: once the seat is marked cpu the bot plays it', Math.abs(host.buf[2 + (equiposSim.SLOT.critters + 1) * 5] - x0) > 5);
  host.setInput(0, { x: 1, y: 0, action: false }, now, 10);
  host.setInput(0, { x: -1, y: 0, action: false }, now, 9);
  check('rt: an input packet that arrives late is ignored', (host as unknown as { inputs: { input: PlayerInput }[] }).inputs[0].input.x === 1);
  host.setSeats(players.map(() => ({ cpu: true })));
  for (let i = 0; i < 60 * 150 && !ranking; i++) host.advance((now += 1000 / 60));
  check('rt: the round ends and reports a ranking of every seat', !!ranking && (ranking as number[]).length === 4 && host.over);
  const sentAfter = net.stats().sent;
  host.advance((now += 16));
  check('rt: nothing is sent after the round is over', net.stats().sent === sentAfter);
  check('rt: guests render ~80 ms in the past', RENDER_DELAY_MS >= 50 && RENDER_DELAY_MS <= 120);
}

// ───────────────────── host leaves (session protocol) ─────────────────────
{
  interface Peer {
    id: string;
    net: GameNet;
  }
  let busNow = 9_000_000;
  const clock = { now: () => busNow, rand };
  const peers: Peer[] = [];
  let queue: { from: string; to: string[] | null; wire: GameWire }[] = [];
  const present = () => peers.map((p) => p.id).filter((id) => !id.startsWith('observer-'));
  const add = (id: string, hidden = false) => {
    const t: GameTransport = { me: hidden ? null : id, present, send: (wire, to) => queue.push({ from: id, to: to ?? null, wire: JSON.parse(JSON.stringify(wire)) }) };
    const p = { id, net: new GameNet(t, () => {}, clock) };
    peers.push(p);
    return p;
  };
  const flush = () => {
    for (let i = 0; i < 50 && queue.length; i++) {
      const q = queue;
      queue = [];
      for (const m of q) for (const p of peers) if (p.id !== m.from && (!m.to || m.to.includes(p.id))) p.net.receive(m.from, m.wire);
    }
  };
  const tick = (ms: number) => {
    for (let t = 0; t < ms; t += 250) {
      busNow += 250;
      for (const p of peers) p.net.tick();
      flush();
    }
  };
  const A = add('a');
  const B = add('b');
  const C = add('c');
  const O = add('observer-mom', true);
  const d = (p: Peer) => p.net.session!.data as FiestaData;
  check('net: fiesta starts', A.net.start('fiesta', { rt: 'equipos', rounds: 3 }));
  flush();
  check('net: everyone (and the hidden parent) gets the lobby', [B, C, O].every((p) => p.net.session?.game === 'fiesta' && d(p).phase === 'lobby'));
  C.net.act({ type: 'team', team: 1 - d(C).teams![fiestaSeatOf(d(C), 'c')] });
  flush();
  O.net.act({ type: 'go' });
  B.net.act({ type: 'go' });
  flush();
  check('net: guests and observers cannot start the round', d(A).phase === 'lobby');
  A.net.act({ type: 'go' });
  flush();
  tick(COUNTDOWN_MS + 500);
  check('net: play phase reaches everyone', [A, B, C, O].every((p) => d(p).phase === 'play'));
  A.net.act({ type: 'rt:round', run: d(A).run, ranking: [0, 2, 1, 3] });
  flush();
  tick(ROUND_END_MS + 500);
  check('net: round 1 counted, round 2 counting down', d(B).phase === 'countdown' && B.net.session!.round === 2 && d(B).tally.reduce((x, y) => x + y, 0) === 2);
  tick(COUNTDOWN_MS + 500);
  const runBefore = d(B).run;
  const tallyBefore = JSON.stringify(d(B).tally);
  // host leaves in the middle of round 2
  peers.splice(peers.indexOf(A), 1);
  for (const p of peers) p.net.participantLeft('a');
  flush();
  check('net: the next kid takes over as host', B.net.isHost && C.net.session?.host === 'b' && O.net.session?.host === 'b');
  check('net: the interrupted round is replayed (new run, countdown again)', d(C).phase === 'countdown' && d(C).run === runBefore + 1 && d(C).replay && C.net.session!.round === 2);
  check('net: rounds already won are kept and the old host seat is a bot', JSON.stringify(d(C).tally) === tallyBefore && d(C).seats[fiestaSeatOf(d(C), 'a')].cpu && d(C).runner === 'b');
  C.net.act({ type: 'rt:round', run: d(C).run, ranking: [1, 3, 0, 2] });
  flush();
  tick(COUNTDOWN_MS + 500);
  B.net.act({ type: 'rt:round', run: runBefore, ranking: [1, 3, 0, 2] });
  flush();
  check('net: a result of the old run is ignored after the takeover', d(B).phase === 'play');
  for (let r = 2; r <= 3; r++) {
    B.net.act({ type: 'rt:round', run: d(B).run, ranking: [1, 3, 0, 2] });
    flush();
    tick(ROUND_END_MS + 500);
    tick(COUNTDOWN_MS + 500);
  }
  check('net: the match finishes with the new host', !!B.net.session?.over && !!C.net.session?.over && !!O.net.session?.over);
  check('net: the new host can replay', B.net.canRestart(B.net.session));
}

console.log(failures ? `\n${failures} check(s) failed` : '\nAll fiesta checks passed');
if (failures) process.exit(1);
