import { beforeAll, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { createApp } from '../src/create-app.js';
import { getDb } from '../src/db/client.js';
import { paradeEntries } from '../src/db/schema.js';
import { seed } from '../src/db/seed-data.js';
import { grantOnce, PARADE_THEMES, PARADE_XP, paradeDays, themeOfDay } from '../src/services/parade.js';
import { xpEvents } from '../src/db/schema.js';
import { and as andWhere } from 'drizzle-orm';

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

const CONFIG = {
  v: 1,
  body: 'clasico',
  skinTone: '#F2C29B',
  eyes: 'happy',
  mouth: 'smile',
  hair: { style: 'short', color: '#3B2A20' },
  top: { style: 'tee', color: '#FF6B3D' },
  bottom: { style: 'pants', color: '#4DA8FF' },
  shoes: { style: 'sneakers', color: '#1E1B2E' },
  hat: { style: 'none', color: '#FFC83D' },
  glasses: { style: 'none', color: '#1E1B2E' },
  back: { style: 'none', color: '#FF7AA8' },
};

let sofia: string, emi: string, mati: string, valen: string, tomi: string, luis: string;
const entryOf: Record<string, string> = {};

const enter = (token: string) => call('/v1/parade/entries', { method: 'POST', token, body: {} });
const vote = (token: string, id: string, stars: number) => call(`/v1/parade/entries/${id}/vote`, { method: 'PUT', token, body: { stars } });

beforeAll(async () => {
  await seed(await getDb());
  [sofia, emi, mati, valen, tomi, luis] = await Promise.all(['sofia', 'emi', 'mati', 'valen', 'tomi', 'papa.luis@pandi.dev'].map(login));
});

describe('desfile de skins', () => {
  it('has a big theme list and a different theme every day', () => {
    expect(PARADE_THEMES.length).toBeGreaterThanOrEqual(40);
    expect(new Set(PARADE_THEMES.map((t) => t.id)).size).toBe(PARADE_THEMES.length);
    expect(themeOfDay('2026-12-21')).toEqual(themeOfDay('2026-12-21'));
    const seen = new Set<string>();
    for (let i = 0; i < PARADE_THEMES.length; i++) seen.add(themeOfDay(new Date(Date.UTC(2026, 0, 1 + i)).toISOString().slice(0, 10)).id);
    expect(seen.size).toBe(PARADE_THEMES.length);
  });

  it('is only for kids', async () => {
    expect((await call('/v1/parade/today')).status).toBe(401);
    expect((await call('/v1/parade/today', { token: luis })).status).toBe(403);
    expect((await enter(luis)).status).toBe(403);
  });

  it('shows today and needs an avatar to enter', async () => {
    const t = await call('/v1/parade/today', { token: sofia });
    expect(t.status).toBe(200);
    expect(t.body.theme.id).toBe(themeOfDay(paradeDays().today).id);
    expect(t.body.myEntry).toBeNull();
    expect(t.body.yesterday).toBeNull();
    expect((await enter(sofia)).status).toBe(409);
  });

  it('one look per day, with XP only the first time', async () => {
    for (const [name, token] of [['sofia', sofia], ['emi', emi], ['mati', mati], ['valen', valen], ['tomi', tomi]] as const) {
      expect((await call('/v1/avatar', { method: 'PUT', token, body: { config: CONFIG } })).status).toBe(200);
      const r = await enter(token);
      expect(r.status).toBe(201);
      expect(r.body.xp.gained).toBe(PARADE_XP.enter);
      expect(r.body.entry.mine).toBe(true);
      expect(r.body.entry.config.v).toBe(1);
      entryOf[name] = r.body.entry.id;
    }
    expect((await enter(sofia)).status).toBe(409);
    expect((await call('/v1/parade/entries', { method: 'POST', token: sofia, body: { day: '2020-01-01' } })).status).toBe(400);
  });

  it('lists only my circle and hides scores until I vote', async () => {
    const l = await call('/v1/parade/entries', { token: sofia });
    expect(l.status).toBe(200);
    expect(l.body.open).toBe(true);
    const ids = l.body.items.map((e: { id: string }) => e.id);
    expect(ids.sort()).toEqual([entryOf.sofia, entryOf.emi, entryOf.mati, entryOf.valen].sort()); // tomi is not Sofía's friend
    const emis = l.body.items.find((e: { id: string }) => e.id === entryOf.emi);
    expect(emis.votes).toBeNull();
    expect(emis.starsTotal).toBeNull();
    const mine = l.body.items.find((e: { mine: boolean }) => e.mine);
    expect(mine.votes).toBe(0);
    expect((await call('/v1/parade/entries?pageSize=51', { token: sofia })).status).toBe(400);
    expect((await call('/v1/parade/entries?day=2999-01-01', { token: sofia })).status).toBe(400);
    const today = await call('/v1/parade/today', { token: sofia });
    expect(today.body.friendEntries).toBe(3);
    expect(today.body.pendingVotes).toBe(3);
  });

  it('votes: friends only, not my own, can change, totals stay right', async () => {
    expect((await vote(sofia, entryOf.sofia, 5)).status).toBe(409);
    expect((await vote(sofia, entryOf.tomi, 5)).status).toBe(404);
    expect((await vote(sofia, 'nope', 5)).status).toBe(404);
    expect((await vote(sofia, entryOf.emi, 6)).status).toBe(400);
    expect((await vote(sofia, entryOf.emi, 0)).status).toBe(400);
    const a = await vote(sofia, entryOf.emi, 3);
    expect(a.status).toBe(200);
    expect(a.body.entry).toMatchObject({ myVote: 3, votes: 1, starsTotal: 3 });
    expect(a.body.xp).toBeNull();
    const b = await vote(sofia, entryOf.emi, 5);
    expect(b.body.entry).toMatchObject({ myVote: 5, votes: 1, starsTotal: 5 });
    const c = await vote(valen, entryOf.emi, 4);
    expect(c.body.entry).toMatchObject({ votes: 2, starsTotal: 9 });
  });

  it('gives a small bonus for voting several friends, once', async () => {
    expect((await vote(sofia, entryOf.mati, 2)).body.xp).toBeNull();
    const third = await vote(sofia, entryOf.valen, 4);
    expect(third.body.votesCast).toBe(3);
    expect(third.body.xp.gained).toBe(PARADE_XP.votes);
    expect((await vote(sofia, entryOf.valen, 5)).body.xp).toBeNull();
    expect((await call('/v1/parade/today', { token: sofia })).body.pendingVotes).toBe(0);
  });

  it('yesterday: podium of my circle, scores open, winner bonus once, no more votes', async () => {
    const db = await getDb();
    const { today, yesterday } = paradeDays();
    await db.update(paradeEntries).set({ day: yesterday }).where(eq(paradeEntries.day, today));
    const s = await call('/v1/parade/today', { token: sofia });
    expect(s.body.myEntry).toBeNull();
    expect(s.body.yesterday.total).toBe(4);
    expect(s.body.yesterday.podium).toHaveLength(3);
    expect(s.body.yesterday.podium[0].entry.id).toBe(entryOf.emi);
    expect(s.body.yesterday.podium[0].entry.starsTotal).toBe(9);
    expect(s.body.yesterday.iWon).toBe(false);
    expect(s.body.xp).toBeNull();
    const e = await call('/v1/parade/today', { token: emi });
    expect(e.body.yesterday.myRank).toBe(1);
    expect(e.body.yesterday.iWon).toBe(true);
    expect(e.body.xp.gained).toBe(PARADE_XP.win);
    expect((await call('/v1/parade/today', { token: emi })).body.xp).toBeNull();
    expect((await vote(mati, entryOf.sofia, 5)).status).toBe(409);
    const old = await call(`/v1/parade/entries?day=${yesterday}&sort=stars`, { token: sofia });
    expect(old.body.open).toBe(false);
    expect(old.body.items[0].id).toBe(entryOf.emi);
    expect(old.body.items.every((x: { votes: number | null }) => x.votes !== null)).toBe(true);
    // a new day: Sofía can present again
    expect((await enter(sofia)).status).toBe(201);
  });
});

describe('desfile: bonos de una sola vez', () => {
  it('dos premios iguales a la vez dan XP una sola vez', async () => {
    const db = await getDb();
    const login2 = await app.request('/v1/auth/mock/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ identifier: 'valen', password: 'pandi1234', quick: true }) });
    const token = ((await login2.json()) as { token: string }).token;
    const me = await app.request('/v1/me', { headers: { authorization: `Bearer ${token}` } });
    const userId = ((await me.json()) as { id: string }).id;
    const ref = 'parade-win:2026-01-02';
    const got = await Promise.all(Array.from({ length: 5 }, () => grantOnce(db, userId, ref, 20)));
    expect(got.filter((g) => g && g.gained > 0)).toHaveLength(1);
    const rows = await db.select().from(xpEvents).where(andWhere(eq(xpEvents.userId, userId), eq(xpEvents.refId, ref)));
    expect(rows).toHaveLength(1);
  });
});
