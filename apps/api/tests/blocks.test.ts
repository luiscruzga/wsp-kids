import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { createApp } from '../src/create-app.js';
import { getDb } from '../src/db/client.js';
import { callParticipants, calls, friendships } from '../src/db/schema.js';
import { seed } from '../src/db/seed-data.js';
import { capturePush } from '../src/services/push.js';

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

type RoomDto = { id: string; name: string; kind: string; blocked: string | null; unreadCount: number; lastMessage: unknown; activeCall: unknown };

let parent: string; // Andrea → Valentina, Tomás
let parentId: string;
let kid: string; // Tomás
let kidId: string;
let friend: string;
let friendId: string;
let directId: string;
let groupId: string;
let familyId: string;

const NONE = { blockedRoomIds: [], blockedFriendIds: [], chatBlocked: false, gamesBlocked: false, appBlocked: false };
const block = async (b: Record<string, unknown>) => {
  const r = await call(`/v1/parent/children/${kidId}/settings`, { method: 'PUT', token: parent, body: b });
  expect(r.status).toBe(200);
  return r.body;
};
const say = (roomId: string, token: string, body = `hola ${Math.random().toString(36).slice(2, 8)}`) => call(`/v1/rooms/${roomId}/messages`, { method: 'POST', token, body: { kind: 'text', body } });
const roomOf = async (id: string, token = kid) => (await call('/v1/rooms', { token })).body.items.find((r: RoomDto) => r.id === id) as RoomDto;
const expectBlocked = (r: { status: number; body: any }, scope: string) => {
  expect(r.status).toBe(403);
  expect(r.body.error).toMatchObject({ code: 'blocked', details: { scope } });
};

beforeAll(async () => {
  const db = await getDb();
  await seed(db);
  parent = await login('mama.andrea@pandi.dev');
  kid = await login('tomi');
  parentId = (await call('/v1/me', { token: parent })).body.id;
  kidId = (await call('/v1/me', { token: kid })).body.id;
  await block({ quietHoursEnabled: false, dailyLimitMinutes: 0 });
  const pals = (await call('/v1/friends', { token: kid })).body.items.filter((f: { family?: boolean }) => !f.family);
  const pal = pals[0].user;
  friendId = pal.id;
  friend = await login(pal.username);
  directId = (await call('/v1/rooms', { method: 'POST', token: kid, body: { memberIds: [friendId] } })).body.id;
  familyId = (await call('/v1/rooms', { method: 'POST', token: kid, body: { memberIds: [parentId] } })).body.id;
  // a group with the friend and somebody else
  const third = pals[1]?.user.id as string;
  expect(third).toBeTruthy();
  groupId = (await call('/v1/rooms', { method: 'POST', token: kid, body: { name: 'Los tres', memberIds: [friendId, third] } })).body.id;
  // the friend's own quiet hours must not get in the way of these tests
  const { childSettings } = await import('../src/db/schema.js');
  await db.insert(childSettings).values({ childId: friendId, quietHoursEnabled: false }).onConflictDoUpdate({ target: childSettings.childId, set: { quietHoursEnabled: false, dailyLimitMinutes: 0 } });
});

afterEach(async () => {
  capturePush(null);
  await block(NONE);
});

describe('blocks', () => {
  it('starts with nothing blocked and validates the input', async () => {
    const s = (await call(`/v1/parent/children/${kidId}/settings`, { token: parent })).body;
    expect(s).toMatchObject(NONE);
    expect((await call(`/v1/parent/children/${kidId}/settings`, { method: 'PUT', token: parent, body: { appBlocked: 'si' } })).status).toBe(400);
    const pedro = await login('papa.pedro@pandi.dev');
    expect((await call(`/v1/parent/children/${kidId}/settings`, { method: 'PUT', token: pedro, body: { appBlocked: true } })).status).toBe(404);
    expect((await call(`/v1/parent/children/${kidId}/settings`, { method: 'PUT', token: kid, body: { appBlocked: false } })).status).toBe(403);
  });

  it('one chat: closed for the kid (read, write, calls, pushes), the others stay open', async () => {
    await block({ blockedRoomIds: [groupId] });
    expectBlocked(await say(groupId, kid), 'room');
    expectBlocked(await call(`/v1/rooms/${groupId}/messages`, { token: kid }), 'room');
    expectBlocked(await call(`/v1/rooms/${groupId}/calls`, { method: 'POST', token: kid, body: { kind: 'voice' } }), 'room');
    expect((await say(directId, kid)).status).toBe(201);
    // the rest of the group keeps talking; the kid gets no push, unread count nor preview
    const pushed: string[] = [];
    capturePush((ids) => pushed.push(...ids));
    expect((await say(groupId, friend)).status).toBe(201);
    expect(pushed.length).toBeGreaterThan(0);
    expect(pushed).not.toContain(kidId);
    expect(await roomOf(groupId)).toMatchObject({ blocked: 'room', unreadCount: 0, lastMessage: null, activeCall: null });
    expect((await call(`/v1/rooms/${groupId}`, { token: kid })).body.blocked).toBe('room');
    const sync = (await call('/v1/sync', { token: kid })).body;
    expect(sync.rooms.find((r: RoomDto) => r.id === groupId).unreadCount).toBe(0);
    expect(sync.blocks).toMatchObject({ app: false, chat: false, games: false, roomIds: [groupId] });
    await block(NONE);
    expect((await call(`/v1/rooms/${groupId}/messages`, { token: kid })).status).toBe(200);
  });

  it('one friend: no messages nor calls in either direction, and no new rooms together', async () => {
    await block({ blockedFriendIds: [friendId] });
    expectBlocked(await say(directId, kid), 'friend');
    expectBlocked(await call(`/v1/rooms/${directId}/calls`, { method: 'POST', token: kid, body: { kind: 'video' } }), 'friend');
    expectBlocked(await say(directId, friend), 'friend');
    expectBlocked(await call(`/v1/rooms/${directId}/calls`, { method: 'POST', token: friend, body: { kind: 'video' } }), 'friend');
    // the friend can still read what they had
    expect((await call(`/v1/rooms/${directId}/messages`, { token: friend })).status).toBe(200);
    expectBlocked(await call('/v1/rooms', { method: 'POST', token: kid, body: { name: 'Otra', memberIds: [friendId] } }), 'friend');
    expectBlocked(await call('/v1/rooms', { method: 'POST', token: friend, body: { name: 'Otra', memberIds: [kidId] } }), 'friend');
    // shared groups with more people keep working
    expect((await say(groupId, kid)).status).toBe(201);
    // the friendship itself is untouched
    const db = await getDb();
    expect((await db.select().from(friendships).where(eq(friendships.status, 'approved'))).some((f) => [f.childA, f.childB].includes(kidId) && [f.childA, f.childB].includes(friendId))).toBe(true);
  });

  it('chat: every chat closed except the family', async () => {
    await block({ chatBlocked: true });
    expectBlocked(await say(directId, kid), 'chat');
    expectBlocked(await say(groupId, kid), 'chat');
    expectBlocked(await call('/v1/rooms', { method: 'POST', token: kid, body: { memberIds: [friendId] } }), 'chat');
    expect((await say(familyId, kid)).status).toBe(201);
    expect((await call('/v1/games', { token: kid })).status).toBe(200);
  });

  it('games: nothing that plays or shares games, chat and learning stay', async () => {
    await block({ gamesBlocked: true });
    expectBlocked(await call('/v1/pets/eggs/open', { method: 'POST', token: kid, body: {} }), 'games');
    expectBlocked(await call('/v1/creations', { method: 'POST', token: kid, body: {} }), 'games');
    expectBlocked(await call(`/v1/rooms/${directId}/messages`, { method: 'POST', token: kid, body: { kind: 'arcade', arcadeId: 'gato' } }), 'games');
    expect((await say(directId, kid)).status).toBe(201);
    expect((await call('/v1/study-packs', { token: kid })).status).toBe(200);
  });

  it('app: only family, SOS and what the pause screen needs', async () => {
    await block({ appBlocked: true });
    for (const p of ['/v1/me', '/v1/sync', '/v1/rooms', '/v1/friends', '/v1/notifications']) expect((await call(p, { token: kid })).status, p).toBe(200);
    expect((await call('/v1/sync', { token: kid })).body.blocks.app).toBe(true);
    expectBlocked(await call('/v1/games', { token: kid }), 'app');
    expectBlocked(await call('/v1/wall', { token: kid }), 'app');
    expectBlocked(await call('/v1/me', { method: 'PATCH', token: kid, body: { displayName: 'Otro' } }), 'app');
    expectBlocked(await say(directId, kid), 'app');
    expect((await say(familyId, kid)).status).toBe(201);
    expect((await call('/v1/sos', { method: 'POST', token: kid, body: {} })).status).toBe(200);
    expect((await say(familyId, parent)).status).toBe(201);
  });

  it('takes the kid out of a call that just got blocked, and hides it', async () => {
    const db = await getDb();
    const id = 'call-block-test';
    await db.insert(calls).values({ id, roomId: groupId, kind: 'voice', startedBy: friendId, livekitRoom: 'x' });
    await db.insert(callParticipants).values([{ callId: id, userId: kidId }, { callId: id, userId: friendId }]);
    await block({ blockedRoomIds: [groupId] });
    const parts = await db.select().from(callParticipants).where(eq(callParticipants.callId, id));
    expect(parts.find((p) => p.userId === kidId)!.leftAt).toBeTruthy();
    expect(parts.find((p) => p.userId === friendId)!.leftAt).toBeNull();
    expect((await call('/v1/sync', { token: kid })).body.incomingCalls.some((x: { id: string }) => x.id === id)).toBe(false);
    expectBlocked(await call(`/v1/calls/${id}/join`, { method: 'POST', token: kid }), 'room');
    expect((await call(`/v1/calls/${id}/leave`, { method: 'POST', token: kid })).status).toBe(200);
  });
});
