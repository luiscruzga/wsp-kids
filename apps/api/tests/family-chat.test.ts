import { beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/create-app.js';
import { getDb } from '../src/db/client.js';
import { seed } from '../src/db/seed-data.js';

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

let parent: string; // Andrea → Valentina, Tomás
let otherParent: string;
let kid: string; // Tomás
let kidId: string;
let parentId: string;
let otherParentId: string;
let friendId: string;

beforeAll(async () => {
  await seed(await getDb());
  parent = await login('mama.andrea@pandi.dev');
  kid = await login('tomi');
  kidId = (await call('/v1/me', { token: kid })).body.id;
  parentId = (await call('/v1/me', { token: parent })).body.id;
  const s = await call('/v1/auth/mock/signup', { method: 'POST', body: { email: 'ajeno.familia@pandi.test', password: 'superclave1', displayName: 'Adulto Ajeno' } });
  otherParent = (await call('/v1/auth/mock/verify', { method: 'POST', body: { attemptId: s.body.attemptId, code: s.body.devCode } })).body.token;
  otherParentId = (await call('/v1/me', { token: otherParent })).body.id;
  await call(`/v1/parent/children/${kidId}/settings`, { method: 'PUT', token: parent, body: { quietHoursEnabled: false, dailyLimitMinutes: 0 } });
  const friends = (await call('/v1/friends', { token: kid })).body.items as { user: { id: string; role: string }; family?: boolean }[];
  friendId = friends.find((f) => !f.family)!.user.id;
});

describe('family chat (kid ↔ their adults)', () => {
  it('lists the kid’s adults first in /friends, but not in the adults’ view', async () => {
    const res = await call('/v1/friends', { token: kid });
    expect(res.status).toBe(200);
    const first = res.body.items[0];
    expect(first.family).toBe(true);
    expect(first.user.id).toBe(parentId);
    expect(first.friendshipId).toBe(`family:${parentId}`);
    const asParent = await call(`/v1/friends?childId=${kidId}`, { token: parent });
    expect(asParent.body.items.some((f: { family?: boolean }) => f.family)).toBe(false);
  });

  it('lets the kid see their adult’s presence', async () => {
    const res = await call(`/v1/presence?ids=${parentId},${otherParentId}`, { token: kid });
    expect(res.body.items.map((p: { userId: string }) => p.userId)).toEqual([parentId]);
  });

  it('opens one shared direct chat from either side', async () => {
    const fromKid = await call('/v1/rooms', { method: 'POST', token: kid, body: { memberIds: [parentId] } });
    expect(fromKid.status).toBe(201);
    expect(fromKid.body.kind).toBe('direct');
    expect(fromKid.body.family).toBe(true);
    const fromParent = await call('/v1/rooms', { method: 'POST', token: parent, body: { memberIds: [kidId] } });
    expect(fromParent.status).toBe(200);
    expect(fromParent.body.id).toBe(fromKid.body.id);
    expect(fromParent.body.family).toBe(true);
    const parentRooms = await call('/v1/rooms', { token: parent });
    expect(parentRooms.body.items.map((r: { id: string }) => r.id)).toContain(fromKid.body.id);
  });

  it('refuses groups with adults and chats with other people’s kids', async () => {
    expect((await call('/v1/rooms', { method: 'POST', token: kid, body: { memberIds: [parentId, friendId] } })).status).toBe(403);
    expect((await call('/v1/rooms', { method: 'POST', token: kid, body: { memberIds: [otherParentId] } })).status).toBe(403);
    expect((await call('/v1/rooms', { method: 'POST', token: otherParent, body: { memberIds: [kidId] } })).status).toBe(404);
    expect((await call('/v1/rooms', { method: 'POST', token: parent, body: { memberIds: [friendId] } })).status).toBe(404);
  });

  it('keeps working during quiet hours and with calls turned off', async () => {
    const room = (await call('/v1/rooms', { method: 'POST', token: kid, body: { memberIds: [parentId] } })).body;
    const friendRoom = (await call('/v1/rooms', { method: 'POST', token: kid, body: { memberIds: [friendId] } })).body;
    await call(`/v1/parent/children/${kidId}/settings`, {
      method: 'PUT',
      token: parent,
      body: { quietHoursEnabled: true, quietStart: '00:00', quietEnd: '23:59', canVoice: false, canVideo: false },
    });
    try {
      const blocked = await call(`/v1/rooms/${friendRoom.id}/messages`, { method: 'POST', token: kid, body: { kind: 'text', body: 'hola' } });
      expect(blocked.status).toBe(423);
      const ok = await call(`/v1/rooms/${room.id}/messages`, { method: 'POST', token: kid, body: { kind: 'text', body: 'Mamá, ¿me vienes a buscar?' } });
      expect(ok.status).toBe(201);
      const reply = await call(`/v1/rooms/${room.id}/messages`, { method: 'POST', token: parent, body: { kind: 'text', body: 'Voy en camino 💛' } });
      expect(reply.status).toBe(201);
      // calls: the friend room is refused by the kid's rules; the family room passes them (here only LiveKit is missing)
      const friendCall = await call(`/v1/rooms/${friendRoom.id}/calls`, { method: 'POST', token: kid, body: { kind: 'video' } });
      expect(friendCall.status).toBe(423);
      const familyCall = await call(`/v1/rooms/${room.id}/calls`, { method: 'POST', token: kid, body: { kind: 'video' } });
      expect([200, 503]).toContain(familyCall.status);
    } finally {
      await call(`/v1/parent/children/${kidId}/settings`, { method: 'PUT', token: parent, body: { quietHoursEnabled: false, canVoice: true, canVideo: true } });
    }
  });

  it('does not raise alerts for the adult’s own messages', async () => {
    const room = (await call('/v1/rooms', { method: 'POST', token: parent, body: { memberIds: [kidId] } })).body;
    const before = (await call(`/v1/parent/alerts?childId=${kidId}&pageSize=1`, { token: parent })).body.total;
    await call(`/v1/rooms/${room.id}/messages`, { method: 'POST', token: parent, body: { kind: 'text', body: 'No le digas a nadie tu contraseña, mi amor' } });
    expect((await call(`/v1/parent/alerts?childId=${kidId}&pageSize=1`, { token: parent })).body.total).toBe(before);
    // the kid's own flagged messages still reach their adults
    await call(`/v1/rooms/${room.id}/messages`, { method: 'POST', token: kid, body: { kind: 'text', body: 'eres un idiota' } });
    expect((await call(`/v1/parent/alerts?childId=${kidId}&pageSize=1`, { token: parent })).body.total).toBe(before + 1);
  });

  it('removes an adult from the family chat when they stop accompanying the kid', async () => {
    const inv = await call(`/v1/parent/children/${kidId}/coparent-invite`, { method: 'POST', token: parent });
    expect((await call('/v1/parent/coparent/accept', { method: 'POST', token: otherParent, body: { code: inv.body.code } })).status).toBe(200);
    const room = (await call('/v1/rooms', { method: 'POST', token: otherParent, body: { memberIds: [kidId] } })).body;
    expect(room.family).toBe(true);
    expect((await call(`/v1/parent/children/${kidId}/guardians/me`, { method: 'DELETE', token: otherParent })).status).toBe(200);
    expect((await call(`/v1/rooms/${room.id}`, { token: otherParent })).status).toBe(404);
    expect((await call('/v1/friends', { token: kid })).body.items.some((f: { user: { id: string } }) => f.user.id === otherParentId)).toBe(false);
  });
});
