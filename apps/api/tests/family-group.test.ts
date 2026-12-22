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
const idOf = async (token: string) => (await call('/v1/me', { token })).body.id as string;
const memberIds = (room: { members: { id: string }[] }) => room.members.map((m) => m.id).sort();

// Luis and Carla → Sofía and Emilia (one family) · Andrea → Valentina and Tomás (another family)
let luis: string, carla: string, sofia: string, emi: string, andrea: string, tomi: string;
let ids: Record<'luis' | 'carla' | 'sofia' | 'emi' | 'andrea' | 'tomi', string>;

beforeAll(async () => {
  await seed(await getDb());
  [luis, carla, sofia, emi, andrea, tomi] = await Promise.all(['papa.luis@pandi.dev', 'mama.carla@pandi.dev', 'sofia', 'emi', 'mama.andrea@pandi.dev', 'tomi'].map(login));
  ids = { luis: await idOf(luis), carla: await idOf(carla), sofia: await idOf(sofia), emi: await idOf(emi), andrea: await idOf(andrea), tomi: await idOf(tomi) };
  for (const kid of [ids.sofia, ids.emi]) await call(`/v1/parent/children/${kid}/settings`, { method: 'PUT', token: luis, body: { quietHoursEnabled: false, dailyLimitMinutes: 0 } });
});

async function newParent(email: string) {
  const s = await call('/v1/auth/mock/signup', { method: 'POST', body: { email, password: 'superclave1', displayName: 'Adulto Nuevo' } });
  const v = await call('/v1/auth/mock/verify', { method: 'POST', body: { attemptId: s.body.attemptId, code: s.body.devCode } });
  return v.body.token as string;
}

describe('family group', () => {
  it('lists only the caller’s family', async () => {
    const res = await call('/v1/family', { token: sofia });
    expect(res.status).toBe(200);
    expect(res.body.members.map((u: { id: string }) => u.id).sort()).toEqual([ids.luis, ids.carla, ids.emi].sort());
    expect(res.body.canCreateGroup).toBe(true);
    expect(res.body.group).toBeNull();
  });

  it('creates one group with both adults and both daughters, shared by everyone', async () => {
    const created = await call('/v1/family/group', { method: 'POST', token: luis });
    expect(created.status).toBe(200);
    expect(created.body.familyGroup).toBe(true);
    expect(created.body.family).toBe(true);
    expect(created.body.kind).toBe('group');
    expect(memberIds(created.body)).toEqual([ids.luis, ids.carla, ids.sofia, ids.emi].sort());
    const fromKid = await call('/v1/family/group', { method: 'POST', token: emi });
    expect(fromKid.body.id).toBe(created.body.id);
    expect((await call('/v1/family', { token: carla })).body.group.id).toBe(created.body.id);
    // other families can't see or join it
    expect((await call(`/v1/rooms/${created.body.id}`, { token: andrea })).status).toBe(404);
    expect((await call(`/v1/rooms/${created.body.id}`, { token: tomi })).status).toBe(404);
    const theirs = await call('/v1/family/group', { method: 'POST', token: andrea });
    expect(theirs.body.id).not.toBe(created.body.id);
    expect(memberIds(theirs.body)).not.toContain(ids.sofia);
  });

  it('keeps one-on-one chats separate from the group', async () => {
    const group = (await call('/v1/family/group', { method: 'POST', token: luis })).body;
    const direct = (await call('/v1/rooms', { method: 'POST', token: luis, body: { memberIds: [ids.sofia] } })).body;
    expect(direct.id).not.toBe(group.id);
    expect(memberIds(direct)).toEqual([ids.luis, ids.sofia].sort());
    await call(`/v1/rooms/${direct.id}/messages`, { method: 'POST', token: luis, body: { kind: 'text', body: 'Solo para ti, Sofi' } });
    expect((await call(`/v1/rooms/${direct.id}/messages`, { token: emi })).status).toBe(404);
  });

  it('is always open and its members are managed by the server', async () => {
    const group = (await call('/v1/family/group', { method: 'POST', token: luis })).body;
    await call(`/v1/parent/children/${ids.sofia}/settings`, { method: 'PUT', token: luis, body: { quietHoursEnabled: true, quietStart: '00:00', quietEnd: '23:59' } });
    try {
      expect((await call(`/v1/rooms/${group.id}/messages`, { method: 'POST', token: sofia, body: { kind: 'text', body: '¡Hola familia!' } })).status).toBe(201);
    } finally {
      await call(`/v1/parent/children/${ids.sofia}/settings`, { method: 'PUT', token: luis, body: { quietHoursEnabled: false } });
    }
    const friendId = (await call('/v1/friends', { token: sofia })).body.items.find((f: { family?: boolean }) => !f.family).user.id;
    expect((await call(`/v1/rooms/${group.id}/members`, { method: 'POST', token: sofia, body: { userIds: [friendId] } })).status).toBe(400);
    expect((await call(`/v1/rooms/${group.id}/leave`, { method: 'POST', token: emi })).status).toBe(400);
  });

  it('shares an Arcade game card ("¡Juguemos!") in the group', async () => {
    const group = (await call('/v1/family/group', { method: 'POST', token: luis })).body;
    const ok = await call(`/v1/rooms/${group.id}/messages`, { method: 'POST', token: emi, body: { kind: 'arcade', arcadeId: 'gato', body: '¡Juguemos Gato!' } });
    expect(ok.status).toBe(201);
    expect(ok.body.message.kind).toBe('arcade');
    expect(ok.body.message.meta.arcadeId).toBe('gato');
    expect(ok.body.message.body).toBe('¡Juguemos Gato!');
    expect((await call(`/v1/rooms/${group.id}/messages`, { method: 'POST', token: emi, body: { kind: 'arcade' } })).status).toBe(400);
    expect((await call(`/v1/rooms/${group.id}/messages`, { method: 'POST', token: emi, body: { kind: 'arcade', arcadeId: '../x' } })).status).toBe(400);
    const del = await call(`/v1/rooms/${group.id}/messages/${ok.body.message.id}?scope=all`, { method: 'DELETE', token: emi });
    expect(del.status).toBe(200);
  });

  it('follows the links: a new adult joins, and leaves when they stop accompanying', async () => {
    const group = (await call('/v1/family/group', { method: 'POST', token: luis })).body;
    const abuela = await newParent('abuela.familia@pandi.test');
    const abuelaId = await idOf(abuela);
    const inv = await call(`/v1/parent/children/${ids.sofia}/coparent-invite`, { method: 'POST', token: luis });
    expect((await call('/v1/parent/coparent/accept', { method: 'POST', token: abuela, body: { code: inv.body.code } })).status).toBe(200);
    expect(memberIds((await call(`/v1/rooms/${group.id}`, { token: luis })).body)).toContain(abuelaId);
    expect((await call(`/v1/rooms/${group.id}`, { token: abuela })).status).toBe(200);

    expect((await call(`/v1/parent/children/${ids.sofia}/guardians/me`, { method: 'DELETE', token: abuela })).status).toBe(200);
    expect((await call(`/v1/rooms/${group.id}`, { token: abuela })).status).toBe(404);
    expect(memberIds((await call(`/v1/rooms/${group.id}`, { token: luis })).body)).toEqual([ids.luis, ids.carla, ids.sofia, ids.emi].sort());
  });

  it('adds a new kid of the family', async () => {
    const group = (await call('/v1/family/group', { method: 'POST', token: luis })).body;
    const kid = await call('/v1/parent/children', { method: 'POST', token: carla, body: { displayName: 'Hermanita', username: 'hermanita', password: 'clavepeque1' } });
    expect(kid.status).toBe(201);
    expect(memberIds((await call(`/v1/rooms/${group.id}`, { token: luis })).body)).toContain(kid.body.id);
  });

  it('needs at least 3 people', async () => {
    const solo = await newParent('solo.familia@pandi.test');
    await call('/v1/parent/children', { method: 'POST', token: solo, body: { displayName: 'Hijo Único', username: 'hijounico', password: 'clavepeque1' } });
    expect((await call('/v1/family', { token: solo })).body.canCreateGroup).toBe(false);
    expect((await call('/v1/family/group', { method: 'POST', token: solo })).status).toBe(400);
  });
});
