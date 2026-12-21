import { beforeAll, describe, expect, it } from 'vitest';
import { and, eq } from 'drizzle-orm';
import { createApp } from '../src/create-app.js';
import { getDb } from '../src/db/client.js';
import { chests, clubs } from '../src/db/schema.js';
import { seed } from '../src/db/seed-data.js';
import { addDays, isoDay } from '../src/lib/time.js';
import { activeClubOf, clubsOf, MAX_CLUB_MEMBERS } from '../src/services/clubs.js';
import { periodKeys } from '../src/services/progress.js';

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
const post = (token: string, path: string, body?: unknown) => call(path, { method: 'POST', token, body: body ?? {} });

// friends (seed): sofia–emi, sofia–mati, sofia–valen, emi–valen, emi–tomi, mati–tomi, valen–tomi. jose: no approved friends.
let sofia: string, emi: string, mati: string, valen: string, tomi: string, jose: string, luis: string, pedro: string;
let sofiaId: string, emiId: string, matiId: string, tomiId: string, joseId: string;
let clubId: string;
let seq = 0;

beforeAll(async () => {
  await seed(await getDb());
  [sofia, emi, mati, valen, tomi, jose, luis, pedro] = await Promise.all(['sofia', 'emi', 'mati', 'valen', 'tomi', 'jose', 'papa.luis@pandi.dev', 'papa.pedro@pandi.dev'].map(login));
  [sofiaId, emiId, matiId, tomiId, joseId] = await Promise.all([sofia, emi, mati, tomi, jose].map(meId));
});

describe('clubs', () => {
  it('is only for kids', async () => {
    expect((await call('/v1/clubs/me', { token: luis })).status).toBe(403);
    expect((await post(luis, '/v1/clubs', { name: 'Papás' })).status).toBe(403);
    expect((await call('/v1/clubs/me')).status).toBe(401);
  });

  it('starts without a club', async () => {
    const r = await call('/v1/clubs/me', { token: sofia });
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({ club: null, invites: [], maxMembers: MAX_CLUB_MEMBERS });
    expect(r.body.week).toBe(periodKeys().week);
  });

  it('validates and moderates the club', async () => {
    expect((await post(sofia, '/v1/clubs', { name: 'A' })).status).toBe(400);
    expect((await post(sofia, '/v1/clubs', { name: 'Las pandas', emoji: 'abc' })).status).toBe(400);
    expect((await post(sofia, '/v1/clubs', { name: 'Las pandas', color: 'rojo' })).status).toBe(400);
    expect((await post(sofia, '/v1/clubs', { name: 'Las pandas', extra: 1 })).status).toBe(400);
    const bad = await post(sofia, '/v1/clubs', { name: 'los idiotas' });
    expect(bad.status).toBe(422);
    expect(bad.body.error.code).toBe('inappropriate');
  });

  it('creates a club; one active club per kid', async () => {
    const r = await post(sofia, '/v1/clubs', { name: '  Las   Pandas ', emoji: '🐼', color: 'mint' });
    expect(r.status).toBe(201);
    clubId = r.body.id;
    expect(r.body).toMatchObject({ name: 'Las Pandas', emoji: '🐼', color: 'mint', ownerId: sofiaId, memberCount: 1, isOwner: true, rank: 1 });
    expect(r.body.members[0]).toMatchObject({ role: 'owner', status: 'active', me: true });
    expect(r.body.members[0].user).toEqual({ id: sofiaId, displayName: 'Sofía', avatarUrl: expect.any(String) });
    expect((await post(sofia, '/v1/clubs', { name: 'Otro club' })).status).toBe(409);
    expect((await activeClubOf(await getDb(), sofiaId))?.id).toBe(clubId);
  });

  it('invites only approved friends, and only the owner can', async () => {
    expect((await post(sofia, `/v1/clubs/${clubId}/invite`, { userId: joseId })).status).toBe(404); // pending friendship
    expect((await post(sofia, `/v1/clubs/${clubId}/invite`, { userId: tomiId })).status).toBe(404); // friend of a friend
    const r = await post(sofia, `/v1/clubs/${clubId}/invite`, { userId: emiId });
    expect(r.status).toBe(201);
    expect(r.body.invited.map((m: { user: { id: string } }) => m.user.id)).toEqual([emiId]);
    expect((await post(sofia, `/v1/clubs/${clubId}/invite`, { userId: emiId })).status).toBe(409);
    // not a member yet: the club does not exist for emi's actions
    expect((await post(emi, `/v1/clubs/${clubId}/invite`, { userId: tomiId })).status).toBe(404);
    expect((await call(`/v1/clubs/${clubId}`, { method: 'PATCH', token: emi, body: { name: 'Hack' } })).status).toBe(404);
    const notes = await call('/v1/notifications', { token: emi });
    expect(JSON.stringify(notes.body)).toContain('club_invite');
  });

  it('shows the invitation and lets the kid accept', async () => {
    const before = await call('/v1/clubs/me', { token: emi });
    expect(before.body.club).toBeNull();
    expect(before.body.invites).toHaveLength(1);
    expect(before.body.invites[0]).toMatchObject({ club: { id: clubId, name: 'Las Pandas', memberCount: 1 }, invitedBy: { id: sofiaId } });
    expect((await post(mati, `/v1/clubs/${clubId}/accept`)).status).toBe(404); // not invited
    const r = await post(emi, `/v1/clubs/${clubId}/accept`);
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({ memberCount: 2, isOwner: false });
    expect((await post(emi, `/v1/clubs/${clubId}/accept`)).status).toBe(404);
    // members cannot edit, invite or remove
    expect((await call(`/v1/clubs/${clubId}`, { method: 'PATCH', token: emi, body: { name: 'Mío' } })).status).toBe(403);
    expect((await post(emi, `/v1/clubs/${clubId}/invite`, { userId: tomiId })).status).toBe(403);
    expect((await call(`/v1/clubs/${clubId}/members/${sofiaId}`, { method: 'DELETE', token: emi })).status).toBe(403);
    expect((await call(`/v1/clubs/${clubId}`, { method: 'DELETE', token: emi })).status).toBe(403);
  });

  it('lets a kid decline, and the owner cancel an invitation', async () => {
    expect((await post(sofia, `/v1/clubs/${clubId}/invite`, { userId: matiId })).status).toBe(201);
    expect((await post(mati, `/v1/clubs/${clubId}/decline`)).body).toEqual({ ok: true });
    expect((await post(mati, `/v1/clubs/${clubId}/decline`)).status).toBe(404);
    expect((await post(sofia, `/v1/clubs/${clubId}/invite`, { userId: matiId })).status).toBe(201);
    const r = await call(`/v1/clubs/${clubId}/members/${matiId}`, { method: 'DELETE', token: sofia });
    expect(r.status).toBe(200);
    expect(r.body.invited).toHaveLength(0);
    expect((await call('/v1/clubs/me', { token: mati })).body.invites).toHaveLength(0);
    expect((await call(`/v1/clubs/${clubId}/members/${sofiaId}`, { method: 'DELETE', token: sofia })).status).toBe(400);
  });

  it('edits the club (owner) with moderation', async () => {
    const r = await call(`/v1/clubs/${clubId}`, { method: 'PATCH', token: sofia, body: { name: 'Pandas veloces', emoji: '⚡', color: 'grape' } });
    expect(r.body).toMatchObject({ name: 'Pandas veloces', emoji: '⚡', color: 'grape' });
    expect((await call(`/v1/clubs/${clubId}`, { method: 'PATCH', token: sofia, body: {} })).status).toBe(400);
    expect((await call(`/v1/clubs/${clubId}`, { method: 'PATCH', token: sofia, body: { name: 'los idiotas' } })).status).toBe(422);
  });

  it('adds up weekly XP and ranks the clubs of my circle', async () => {
    // mati (friend of sofia, not of emi) makes a rival club with tomi
    const rival = await post(mati, '/v1/clubs', { name: 'Los cometas', emoji: '☄️', color: 'sky' });
    expect(rival.status).toBe(201);
    await post(mati, `/v1/clubs/${rival.body.id}/invite`, { userId: tomiId });
    await post(tomi, `/v1/clubs/${rival.body.id}/accept`);
    const play = (token: string, n: number) =>
      post(token, '/v1/progress/plays', { plays: Array.from({ length: n }, (_, i) => ({ clientId: `club-${Date.now()}-${seq++}-${i}`, kind: 'arcade', gameId: `g${i}`, durationSec: 120 })) });
    const luisT = luis;
    for (const kid of [sofiaId, emiId]) await call(`/v1/parent/children/${kid}/settings`, { method: 'PUT', token: luisT, body: { quietHoursEnabled: false, dailyLimitMinutes: 0 } });
    await call(`/v1/parent/children/${matiId}/settings`, { method: 'PUT', token: pedro, body: { quietHoursEnabled: false, dailyLimitMinutes: 0 } });
    expect((await play(sofia, 3)).status).toBe(200);
    expect((await play(emi, 2)).status).toBe(200);
    expect((await play(mati, 1)).status).toBe(200);

    const me = (await call('/v1/clubs/me', { token: sofia })).body.club;
    const sum = me.members.reduce((n: number, m: { weekXp: number }) => n + m.weekXp, 0);
    expect(me.weekXp).toBe(sum);
    expect(me.members[0].weekXp).toBeGreaterThanOrEqual(me.members[1].weekXp);
    expect(me.members.every((m: { level: number }) => m.level >= 1)).toBe(true);

    const board = await call('/v1/clubs/leaderboard?pageSize=10', { token: sofia });
    expect(board.status).toBe(200);
    expect(board.body.total).toBe(2);
    expect(board.body.items.map((i: { rank: number }) => i.rank)).toEqual([1, 2]);
    expect(board.body.items[0].club.weekXp).toBeGreaterThanOrEqual(board.body.items[1].club.weekXp);
    const mine = board.body.items.find((i: { mine: boolean }) => i.mine);
    expect(mine.club.id).toBe(clubId);
    expect(board.body.myRank).toBe(mine.rank);
    // faces: only me and my approved friends (tomi is not sofia's friend)
    const other = board.body.items.find((i: { mine: boolean }) => !i.mine);
    expect(other.club.memberCount).toBe(2);
    expect(other.friends.map((u: { id: string }) => u.id)).toEqual([matiId]);
    expect(JSON.stringify(board.body)).not.toContain('friendCode');
    // jose has no friends in clubs: empty league
    expect((await call('/v1/clubs/leaderboard', { token: jose })).body).toMatchObject({ total: 0, myRank: null });
    expect((await call('/v1/clubs/leaderboard?pageSize=500', { token: sofia })).status).toBe(400);
    expect((await clubsOf(await getDb(), [sofiaId, emiId, matiId, joseId])).size).toBe(3);
  });

  it('gives a chest to last week\'s members of the winning club, once per kid and week', async () => {
    const db = await getDb();
    const { week } = periodKeys();
    const last = isoDay(addDays(new Date(`${week}T00:00:00Z`), -7));
    const lastWeekDay = new Date(`${last}T12:00:00Z`);
    const { xpEvents, clubMembers } = await import('../src/db/schema.js');
    const xp = (userId: string, n: number) => db.insert(xpEvents).values({ id: `club-last-${userId}-${seq++}`, userId, source: 'play', refId: null, xp: n, day: last, week: last });
    const settleAgain = () => db.update(clubs).set({ meta: { settledWeek: last } }).where(eq(clubs.id, clubId));
    const chestsOf = async (id: string) => db.select().from(chests).where(and(eq(chests.userId, id), eq(chests.source, `club:${last}`)));
    // sofia was already in the club last week; emi joined this week
    await db.update(clubMembers).set({ joinedAt: lastWeekDay }).where(and(eq(clubMembers.clubId, clubId), eq(clubMembers.userId, sofiaId)));
    await xp(emiId, 500);

    // no rival played last week: no chest
    await settleAgain();
    expect((await call('/v1/clubs/me', { token: sofia })).body.lastWeek).toEqual({ week: last, rank: 1, rewarded: false });
    expect(await chestsOf(sofiaId)).toHaveLength(0);

    // with a rival that played, the club wins
    await xp(matiId, 100);
    await settleAgain();
    const first = await call('/v1/clubs/me', { token: sofia });
    expect(first.body.lastWeek).toEqual({ week: last, rank: 1, rewarded: true });
    expect((await call('/v1/clubs/me', { token: emi })).body.lastWeek).toBeNull();
    expect(await chestsOf(sofiaId)).toHaveLength(1);
    expect(await chestsOf(emiId)).toHaveLength(0); // joined this week

    // settling again (another winning club, or a race) never pays the same kid twice
    await settleAgain();
    expect((await call('/v1/clubs/me', { token: sofia })).body.lastWeek).toMatchObject({ rewarded: true });
    expect(await chestsOf(sofiaId)).toHaveLength(1);
  });

  it('keeps a kid in one club even when two joins race', async () => {
    const db = await getDb();
    const { clubMembers } = await import('../src/db/schema.js');
    // jose is in no club: two direct active rows for him can't coexist
    const [a] = await db.select({ id: clubs.id }).from(clubs).limit(1);
    await db.insert(clubMembers).values({ clubId: a!.id, userId: joseId, role: 'member', status: 'active', joinedAt: new Date() }).onConflictDoNothing();
    const others = await db.select({ id: clubs.id }).from(clubs);
    const b = others.find((o) => o.id !== a!.id)!;
    await expect(db.insert(clubMembers).values({ clubId: b.id, userId: joseId, role: 'member', status: 'active', joinedAt: new Date() })).rejects.toThrow();
    await db.delete(clubMembers).where(eq(clubMembers.userId, joseId));
  });

  it('lets parents see their own child club only', async () => {
    const r = await call(`/v1/parent/children/${emiId}/club`, { token: luis });
    expect(r.status).toBe(200);
    expect(r.body.club).toMatchObject({ id: clubId, memberCount: 2, isOwner: false });
    expect((await call(`/v1/parent/children/${emiId}/club`, { token: pedro })).status).toBe(404);
    expect((await call(`/v1/parent/children/${emiId}/club`, { token: sofia })).status).toBe(404);
    expect((await call(`/v1/parent/children/${joseId}/club`, { token: pedro })).body).toMatchObject({ club: null, invites: [] });
  });

  it('passes the club on when the owner leaves and deletes it when empty', async () => {
    expect((await post(mati, `/v1/clubs/${clubId}/leave`)).status).toBe(404); // not a member
    expect((await post(sofia, `/v1/clubs/${clubId}/leave`)).body).toEqual({ ok: true });
    const emiClub = (await call('/v1/clubs/me', { token: emi })).body.club;
    expect(emiClub).toMatchObject({ id: clubId, ownerId: emiId, isOwner: true, memberCount: 1 });
    expect(emiClub.members[0].role).toBe('owner');
    expect((await call('/v1/clubs/me', { token: sofia })).body.club).toBeNull();
    expect((await post(emi, `/v1/clubs/${clubId}/leave`)).status).toBe(200);
    expect(await (await getDb()).select().from(clubs).where(eq(clubs.id, clubId))).toHaveLength(0);
  });

  it('lets the owner delete the club', async () => {
    const mine = (await call('/v1/clubs/me', { token: mati })).body.club;
    expect((await call(`/v1/clubs/${mine.id}`, { method: 'DELETE', token: tomi })).status).toBe(403);
    expect((await call(`/v1/clubs/${mine.id}`, { method: 'DELETE', token: mati })).status).toBe(204);
    expect((await call('/v1/clubs/me', { token: tomi })).body.club).toBeNull();
  });
});
