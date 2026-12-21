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

async function login(identifier: string, password = 'pandi1234') {
  const r = await call('/v1/auth/mock/login', { method: 'POST', body: { identifier, password, quick: true } });
  expect(r.body.status).toBe('complete');
  return r.body.token as string;
}

async function newParent(email: string) {
  const s = await call('/v1/auth/mock/signup', { method: 'POST', body: { email, password: 'superclave1', displayName: 'Adulto Prueba' } });
  const v = await call('/v1/auth/mock/verify', { method: 'POST', body: { attemptId: s.body.attemptId, code: s.body.devCode } });
  return v.body.token as string;
}

async function newKid(parent: string, username: string) {
  const r = await call('/v1/parent/children', { method: 'POST', token: parent, body: { displayName: 'Peque Prueba', username, password: 'clavepeque1' } });
  expect(r.status).toBe(201);
  return r.body.id as string;
}

beforeAll(async () => {
  await seed(await getDb());
});

describe('account deletion', () => {
  it('kids cannot delete themselves and a confirmation is required', async () => {
    const parent = await newParent('borrar1@example.com');
    await newKid(parent, 'pequeborrar1');
    const kid = await login('pequeborrar1', 'clavepeque1');
    expect((await call('/v1/me', { method: 'DELETE', token: kid, body: { confirm: 'ELIMINAR' } })).status).toBe(403);
    expect((await call('/v1/me', { method: 'DELETE', token: parent, body: { confirm: 'si' } })).status).toBe(400);
  });

  it('a parent deletes a child; a foreign child is 404', async () => {
    const parent = await newParent('borrar2@example.com');
    const kidId = await newKid(parent, 'pequeborrar2');
    const other = await login('mama.andrea@pandi.dev');
    expect((await call(`/v1/parent/children/${kidId}`, { method: 'DELETE', token: other, body: { confirm: 'ELIMINAR' } })).status).toBe(404);
    expect((await call(`/v1/parent/children/${kidId}`, { method: 'DELETE', token: parent, body: { confirm: 'ELIMINAR' } })).status).toBe(200);
    expect((await call('/v1/parent/children', { token: parent })).body.items).toHaveLength(0);
    expect((await call('/v1/auth/mock/login', { method: 'POST', body: { identifier: 'pequeborrar2', password: 'clavepeque1', quick: true } })).status).toBe(401);
  });

  it('deleting an adult removes the account and the kids left without a tutor', async () => {
    const parent = await newParent('borrar3@example.com');
    await newKid(parent, 'pequeborrar3');
    const r = await call('/v1/me', { method: 'DELETE', token: parent, body: { confirm: 'ELIMINAR' } });
    expect(r.status).toBe(200);
    expect(r.body.deletedChildren).toBe(1);
    expect((await call('/v1/me', { token: parent })).status).toBe(401);
    expect((await call('/v1/auth/mock/login', { method: 'POST', body: { identifier: 'pequeborrar3', password: 'clavepeque1', quick: true } })).status).toBe(401);
  });
});
