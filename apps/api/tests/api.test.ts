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

async function login(identifier: string) {
  const r = await call('/v1/auth/mock/login', { method: 'POST', body: { identifier, password: 'pandi1234', quick: true } });
  expect(r.body.status).toBe('complete');
  return r.body.token as string;
}

let parent: string;
let kid: string;
let kidId: string;
let roomId: string;

beforeAll(async () => {
  await seed(await getDb());
  parent = await login('mama.andrea@pandi.dev');
  kid = await login('tomi');
  kidId = (await call('/v1/me', { token: kid })).body.id;
  await call(`/v1/parent/children/${kidId}/settings`, { method: 'PUT', token: parent, body: { quietHoursEnabled: false, dailyLimitMinutes: 0 } });
  const rooms = await call('/v1/rooms', { token: kid });
  roomId = rooms.body.items.find((r: { name: string }) => r.name === 'Los Robloxeros').id;
});

describe('auth', () => {
  it('requires a code for parents (2-step) and accepts the dev code', async () => {
    const r = await call('/v1/auth/mock/login', { method: 'POST', body: { identifier: 'papa.luis@pandi.dev', password: 'pandi1234' } });
    expect(r.body.status).toBe('needs_code');
    const v = await call('/v1/auth/mock/verify', { method: 'POST', body: { attemptId: r.body.attemptId, code: '123456' } });
    expect(v.status).toBe(200);
    expect(v.body.user.role).toBe('parent');
  });
  it('rejects wrong passwords and bad tokens', async () => {
    expect((await call('/v1/auth/mock/login', { method: 'POST', body: { identifier: 'tomi', password: 'nope' } })).status).toBe(401);
    expect((await call('/v1/me', { token: 'x.y.z' })).status).toBe(401);
  });
  it('signup + verify creates a parent', async () => {
    const s = await call('/v1/auth/mock/signup', { method: 'POST', body: { email: 'nuevo@example.com', password: 'superclave1', displayName: 'Nuevo Papá' } });
    const v = await call('/v1/auth/mock/verify', { method: 'POST', body: { attemptId: s.body.attemptId, code: s.body.devCode } });
    expect(v.body.user.role).toBe('parent');
  });
});

describe('chat + moderation', () => {
  it('masks profanity and creates alerts for parents', async () => {
    const before = (await call('/v1/parent/alerts', { token: parent })).body.total;
    const r = await call(`/v1/rooms/${roomId}/messages`, { method: 'POST', token: kid, body: { kind: 'text', body: 'qué weón jaja' } });
    expect(r.status).toBe(201);
    expect(r.body.moderation.flagged).toBe(true);
    expect(r.body.message.body).not.toContain('weón');
    const after = (await call('/v1/parent/alerts', { token: parent })).body.total;
    expect(after).toBeGreaterThan(before);
    const pv = await call(`/v1/parent/rooms/${roomId}/messages?limit=1`, { token: parent });
    expect(pv.body.items[0].bodyOriginal).toBe('qué weón jaja');
  });
  it('blocks kids during quiet hours', async () => {
    await call(`/v1/parent/children/${kidId}/settings`, { method: 'PUT', token: parent, body: { quietHoursEnabled: true, quietStart: '00:00', quietEnd: '23:59' } });
    const r = await call(`/v1/rooms/${roomId}/messages`, { method: 'POST', token: kid, body: { kind: 'text', body: 'hola' } });
    expect(r.status).toBe(423);
    await call(`/v1/parent/children/${kidId}/settings`, { method: 'PUT', token: parent, body: { quietHoursEnabled: false } });
  });
  it('denies access to rooms of other families', async () => {
    const luis = await login('papa.pedro@pandi.dev');
    const r = await call(`/v1/parent/rooms/${(await call('/v1/rooms', { token: await login('sofia') })).body.items.find((x: { kind: string; name: string }) => x.name === 'Valentina').id}/messages`, { token: luis });
    expect(r.status).toBe(404);
    expect((await call(`/v1/parent/children/${kidId}/summary`, { token: luis })).status).toBe(404);
  });
  it('only lets kids create rooms with approved friends', async () => {
    const sofi = await login('sofia');
    const jose = (await call('/v1/admin/users?q=jose', { token: await login('admin@pandi.dev') })).body.items[0];
    const r = await call('/v1/rooms', { method: 'POST', token: sofi, body: { name: 'test', memberIds: [jose.id] } });
    expect(r.status).toBe(403);
  });
});

describe('parents & admin', () => {
  it('builds a summary', async () => {
    const r = await call(`/v1/parent/children/${kidId}/summary`, { token: parent });
    expect(r.status).toBe(200);
    expect(r.body.totals.messages).toBeGreaterThan(0);
    expect(r.body.perDay).toHaveLength(7);
  });
  it('paginates and sorts admin users', async () => {
    const admin = await login('admin@pandi.dev');
    const r = await call('/v1/admin/users?pageSize=2&sort=displayName&order=asc', { token: admin });
    expect(r.body.items).toHaveLength(2);
    expect(r.body.totalPages).toBeGreaterThan(1);
    expect((await call('/v1/admin/users', { token: parent })).status).toBe(403);
  });
  it('approves friend requests only from the target family', async () => {
    const pedro = await login('papa.pedro@pandi.dev');
    const reqs = await call('/v1/parent/friend-requests', { token: pedro });
    const fr = reqs.body.items[0];
    expect(fr.direction).toBe('incoming');
    expect((await call(`/v1/parent/friend-requests/${fr.id}/approve`, { method: 'POST', token: parent })).status).toBe(403);
    expect((await call(`/v1/parent/friend-requests/${fr.id}/approve`, { method: 'POST', token: pedro })).body.status).toBe('approved');
  });
});
