import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/create-app.js';
import { getDb } from '../src/db/client.js';
import { seed } from '../src/db/seed-data.js';
import { deserialize, minRunMs, placeStars } from '../src/services/mundo-walk.js';

const app = createApp();

async function call(path: string, opts: { method?: string; body?: unknown; token?: string } = {}) {
  const res = await app.request(path, {
    method: opts.method ?? 'GET',
    headers: { 'content-type': 'application/json', ...(opts.token ? { authorization: `Bearer ${opts.token}` } : {}) },
    body: opts.body ? JSON.stringify(opts.body) : undefined,
  });
  const text = await res.text();
  return { status: res.status, body: text ? JSON.parse(text) : null };
}
const login = async (identifier: string) => (await call('/v1/auth/mock/login', { method: 'POST', body: { identifier, password: 'pandi1234', quick: true } })).body.token as string;
const meId = async (token: string) => (await call('/v1/me', { token })).body.id as string;
const world = { v: 1, blocks: 'm1;0.1.5,o.2' };
// the server checks real elapsed time: the test moves the clock instead of waiting
let clock = Date.now();
const tick = (ms: number) => vi.setSystemTime((clock += ms));
const start = (token: string, id: string) => call(`/v1/creations/${id}/conquer/start`, { method: 'POST', token });
const finish = (token: string, id: string, runId: string, timeMs: number) => call(`/v1/creations/${id}/conquer`, { method: 'POST', token, body: { runId, timeMs } });
/** A full honest run: start, walk for `timeMs`, finish. */
async function conquer(token: string, id: string, timeMs: number) {
  const s = await start(token, id);
  if (s.status !== 201) return s;
  tick(timeMs + 200);
  return finish(token, id, s.body.runId, timeMs);
}

// sofia ↔ emi, mati, valen are approved friends; tomi is NOT sofia's friend. luis = sofia's dad.
let sofia: string, emi: string, mati: string, tomi: string, luis: string;
let sofiaId: string, emiId: string, matiId: string;
let isla: string, secreto: string, juego: string;

afterAll(() => vi.useRealTimers());

beforeAll(async () => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(clock);
  await seed(await getDb());
  [sofia, emi, mati, tomi, luis] = await Promise.all(['sofia', 'emi', 'mati', 'tomi', 'papa.luis@pandi.dev'].map(login));
  [sofiaId, emiId, matiId] = await Promise.all([sofia, emi, mati].map(meId));
  const mk = async (body: Record<string, unknown>) => (await call('/v1/creations', { method: 'POST', token: sofia, body })).body.id as string;
  isla = await mk({ kind: 'world', title: 'Isla de Sofi', data: world });
  secreto = await mk({ kind: 'world', title: 'Mundo secreto', data: world, shared: false });
  juego = (
    await call('/v1/creations', {
      method: 'POST',
      token: sofia,
      body: {
        kind: 'game',
        title: 'Lluvia',
        data: { v: 1, title: 'Lluvia', emoji: '🥟', mechanic: 'atrapa', scene: 'cielo', hero: { kind: 'bicho', emoji: '🐼', color: 'tangerine' }, good: [{ emoji: '🥟', points: 10 }], bad: [{ emoji: '🧅' }], powerups: [], speed: 3, amount: 3, gravity: 2, lives: 3, goal: { type: 'puntos', value: 200 }, messages: { start: '¡Dale!', win: '¡Ganaste!', lose: '¡Casi!' } },
      },
    })
  ).body.id as string;
  expect(isla && secreto && juego).toBeTruthy();
});

describe('conquista de mundos', () => {
  it('needs a session, the child role and a visible shared world', async () => {
    expect((await call('/v1/conquest/worlds')).status).toBe(401);
    expect((await call('/v1/conquest/worlds', { token: luis })).status).toBe(403);
    expect((await call('/v1/conquest/summary', { token: luis })).status).toBe(403);
    expect((await conquer(luis, isla, 20000)).status).toBe(403);
    expect((await conquer(tomi, isla, 20000)).status).toBe(404); // not a friend
    expect((await call(`/v1/creations/${isla}/flag`, { token: tomi })).status).toBe(404);
    expect((await conquer(emi, secreto, 20000)).status).toBe(404); // not shared
    expect((await conquer(sofia, secreto, 20000)).status).toBe(409); // own but private
    expect((await conquer(emi, juego, 20000)).status).toBe(409); // games have no flag
    expect((await call(`/v1/creations/${juego}/flag`, { token: emi })).status).toBe(409);
  });

  it('validates the body strictly', async () => {
    const s = await start(emi, isla);
    expect(s.status).toBe(201);
    expect(s.body.stars).toBe(5);
    tick(30000);
    expect((await finish(emi, isla, s.body.runId, 200)).status).toBe(400);
    expect((await finish(emi, isla, s.body.runId, 12.5)).status).toBe(400);
    expect((await finish(emi, isla, s.body.runId, 99_999_999)).status).toBe(400);
    expect((await call(`/v1/creations/${isla}/conquer`, { method: 'POST', token: emi, body: { runId: s.body.runId, timeMs: 20000, extra: 1 } })).status).toBe(400);
    expect((await call(`/v1/creations/${isla}/conquer`, { method: 'POST', token: emi, body: { timeMs: 20000 } })).status).toBe(400);
  });

  it('only accepts times the kid could really have walked', async () => {
    // no run started (or someone else's id)
    expect((await finish(emi, isla, 'nope', 20000)).status).toBe(409);
    // faster than the time that really went by on the server
    let s = await start(emi, isla);
    tick(5000);
    expect((await finish(emi, isla, s.body.runId, 20000)).status).toBe(409);
    // the run is used up even when it failed
    tick(30000);
    expect((await finish(emi, isla, s.body.runId, 20000)).status).toBe(409);
    // faster than a perfect walk between the stars
    s = await start(emi, isla);
    tick(60000);
    expect((await finish(emi, isla, s.body.runId, 1500)).status).toBe(409);
    // a new start replaces the old run
    const a = await start(emi, isla);
    const b = await start(emi, isla);
    tick(40000);
    expect((await finish(emi, isla, a.body.runId, 30000)).status).toBe(409);
    expect((await finish(emi, isla, b.body.runId, 39000)).status).toBe(200);
  });

  it('the minimum time comes from the same stars the app shows', async () => {
    const { spawn, stars } = placeStars(deserialize(world.blocks));
    expect(stars).toHaveLength(5);
    const min = minRunMs(spawn, stars);
    expect(min).toBeGreaterThan(3000);
    expect(min).toBeLessThan(20000);
  });

  it('a faster run takes it away and the loser is told', async () => {
    const a = await conquer(emi, isla, 30000);
    expect(a.status).toBe(200);
    expect(a.body).toMatchObject({ improved: true, conquered: false, myBestMs: 30000, flag: { mine: true, timeMs: 30000, user: { id: emiId } } });

    const slower = await conquer(mati, isla, 45000);
    expect(slower.body).toMatchObject({ improved: true, conquered: false, myBestMs: 45000, flag: { mine: false, timeMs: 30000 } });

    const faster = await conquer(mati, isla, 21000);
    expect(faster.body).toMatchObject({ improved: true, conquered: true, myBestMs: 21000, flag: { mine: true, timeMs: 21000 } });
    expect(faster.body.top.map((t: { timeMs: number }) => t.timeMs)).toEqual([21000, 30000]);

    const notes = await call('/v1/notifications?page=1&pageSize=20', { token: emi });
    expect(notes.body.items.some((n: { type: string; data: { creationId: string } }) => n.type === 'world_flag_lost' && n.data.creationId === isla)).toBe(true);
  });

  it('a worse run keeps the best time; improving your own flag is not a new conquest', async () => {
    const worse = await conquer(mati, isla, 50000);
    expect(worse.body).toMatchObject({ improved: false, conquered: false, myBestMs: 21000 });
    const better = await conquer(mati, isla, 20000);
    expect(better.body).toMatchObject({ improved: true, conquered: false, myBestMs: 20000, flag: { mine: true, timeMs: 20000 } });
  });

  it('the owner can race in their own shared world', async () => {
    const r = await conquer(sofia, isla, 26000);
    expect(r.body).toMatchObject({ improved: true, conquered: false, myBestMs: 26000 });
    expect(r.body.top.map((t: { timeMs: number }) => t.timeMs)).toEqual([20000, 26000, 30000]);
  });

  it('lists the worlds to explore with flag and my best, paginated', async () => {
    const l = await call('/v1/conquest/worlds?page=1&pageSize=10', { token: emi });
    expect(l.status).toBe(200);
    const it = l.body.items.find((w: { id: string }) => w.id === isla);
    expect(it).toMatchObject({ kind: 'world', title: 'Isla de Sofi', myBestMs: 30000, flag: { timeMs: 20000, mine: false } });
    expect(it.data).toBeUndefined();
    expect(l.body.items.some((w: { id: string }) => w.id === secreto || w.id === juego)).toBe(false);
    expect((await call('/v1/conquest/worlds?pageSize=51', { token: emi })).status).toBe(400);
    expect((await call('/v1/conquest/worlds?nope=1', { token: emi })).status).toBe(400);
    // tomi is nobody's friend here: nothing of sofia's
    const t = await call('/v1/conquest/worlds', { token: tomi });
    expect(t.body.items.some((w: { id: string }) => w.id === isla)).toBe(false);
  });

  it('hides the face of a holder who is not my friend', async () => {
    const friends = (await call('/v1/friends?page=1&pageSize=50', { token: emi })).body;
    const emiKnowsMati = JSON.stringify(friends).includes(matiId);
    const f = await call(`/v1/creations/${isla}/flag`, { token: emi });
    if (emiKnowsMati) expect(f.body.flag.user.id).toBe(matiId);
    else expect(f.body.flag.user).toBeNull();
    // sofia is friends with both
    const s = await call(`/v1/creations/${isla}/flag`, { token: sofia });
    expect(s.body.flag.user.id).toBe(matiId);
    expect(JSON.stringify(s.body)).not.toContain('friendCode');
  });

  it('counts flags for me and for the clubs', async () => {
    const club = await call('/v1/clubs', { method: 'POST', token: mati, body: { name: 'Los veloces', emoji: '⚡', color: 'mint' } });
    expect(club.status).toBe(201);
    const mine = await call('/v1/conquest/summary', { token: mati });
    expect(mine.status).toBe(200);
    expect(mine.body).toMatchObject({ flags: 1, clubFlags: 1, club: { name: 'Los veloces' } });
    expect(mine.body.clubs[0]).toMatchObject({ flags: 1, mine: true, club: { name: 'Los veloces', emoji: '⚡' } });
    const other = await call('/v1/conquest/summary', { token: sofia });
    expect(other.body).toMatchObject({ flags: 0, conquered: 1, club: null, clubFlags: 0 });
    expect(other.body.worlds).toBeGreaterThanOrEqual(1);
    expect(other.body.clubs[0]).toMatchObject({ flags: 1, mine: false });
    const f = await call(`/v1/creations/${isla}/flag`, { token: sofia });
    expect(f.body.flag.club).toMatchObject({ name: 'Los veloces', color: 'mint' });
    void sofiaId;
  });
});
