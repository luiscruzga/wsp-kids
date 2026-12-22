import { beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/create-app.js';
import { getDb } from '../src/db/client.js';
import { seed } from '../src/db/seed-data.js';
import { usernameCandidates } from '../src/routes/parent.js';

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

async function newParent(email: string) {
  const s = await call('/v1/auth/mock/signup', { method: 'POST', body: { email, password: 'superclave1', displayName: 'Adulto Prueba' } });
  const v = await call('/v1/auth/mock/verify', { method: 'POST', body: { attemptId: s.body.attemptId, code: s.body.devCode } });
  return v.body.token as string;
}

beforeAll(async () => {
  await seed(await getDb());
});

describe('username suggestion', () => {
  it('builds clean candidates from the name', () => {
    const c = usernameCandidates('Ánä María', () => 0.5);
    expect(c[0]).toBe('ana1');
    expect(c).toContain('ana.maria');
    expect(c.every((u) => /^[a-z0-9_.]{4,20}$/.test(u))).toBe(true);
    expect(usernameCandidates('Sofía')[0]).toBe('sofia');
  });

  it('skips usernames that already exist', async () => {
    const p = await newParent('sugerencia@pandi.test');
    const free = await call('/v1/parent/username-suggestion?name=Bartolomeo', { token: p });
    expect(free.body.username).toBe('bartolomeo');
    const created = await call('/v1/parent/children', { method: 'POST', token: p, body: { displayName: 'Bartolomeo', username: 'bartolomeo', password: 'clavepeque1' } });
    expect(created.status).toBe(201);
    const next = await call('/v1/parent/username-suggestion?name=Bartolomeo', { token: p });
    expect(next.body.username).not.toBe('bartolomeo');
    expect(next.body.username).toMatch(/^bartolomeo\d+$/);
    const dup = await call('/v1/parent/children', { method: 'POST', token: p, body: { displayName: 'Otro', username: 'Bartolomeo', password: 'clavepeque1' } });
    expect(dup.status).toBe(409);
  });
});

describe('sharing a child between adults', () => {
  it('links a second adult with a code, lists guardians and lets them leave', async () => {
    const a = await newParent('tutor.a@pandi.test');
    const b = await newParent('tutor.b@pandi.test');
    const stranger = await newParent('tutor.c@pandi.test');
    const kid = await call('/v1/parent/children', { method: 'POST', token: a, body: { displayName: 'Compartida', username: 'compartida', password: 'clavepeque1' } });
    const kidId = kid.body.id as string;

    const inv = await call(`/v1/parent/children/${kidId}/coparent-invite`, { method: 'POST', token: a });
    expect(inv.status).toBe(201);
    expect((await call('/v1/parent/coparent/accept', { method: 'POST', token: b, body: { code: inv.body.code } })).status).toBe(200);

    const list = await call('/v1/parent/children', { token: b });
    expect(list.body.items.find((k: { id: string }) => k.id === kidId)?.guardianCount).toBe(2);
    const g = await call(`/v1/parent/children/${kidId}/guardians`, { token: b });
    expect(g.body.items).toHaveLength(2);
    expect(g.body.items.filter((x: { isMe: boolean }) => x.isMe)).toHaveLength(1);
    expect((await call(`/v1/parent/children/${kidId}/guardians`, { token: stranger })).status).toBe(404);

    // a second code for someone already linked is refused and stays usable
    const inv2 = await call(`/v1/parent/children/${kidId}/coparent-invite`, { method: 'POST', token: a });
    expect((await call('/v1/parent/coparent/accept', { method: 'POST', token: b, body: { code: inv2.body.code } })).status).toBe(409);
    expect((await call('/v1/parent/coparent/accept', { method: 'POST', token: stranger, body: { code: inv2.body.code } })).status).toBe(200);

    expect((await call(`/v1/parent/children/${kidId}/guardians/me`, { method: 'DELETE', token: b })).status).toBe(200);
    expect((await call(`/v1/parent/children/${kidId}/guardians/me`, { method: 'DELETE', token: stranger })).status).toBe(200);
    // the last adult cannot leave
    expect((await call(`/v1/parent/children/${kidId}/guardians/me`, { method: 'DELETE', token: a })).status).toBe(409);
    expect((await call(`/v1/parent/children/${kidId}/guardians`, { token: b })).status).toBe(404);
  });
});

describe('child settings', () => {
  it('accepts the whole settings object as the API returns it (childId included)', async () => {
    const p = await newParent('ajustes@pandi.test');
    const kid = await call('/v1/parent/children', { method: 'POST', token: p, body: { displayName: 'Horarios', username: 'horarios', password: 'clavepeque1' } });
    const current = await call(`/v1/parent/children/${kid.body.id}/settings`, { token: p });
    const r = await call(`/v1/parent/children/${kid.body.id}/settings`, { method: 'PUT', token: p, body: { ...current.body, quietHoursEnabled: true, quietStart: '21:30', quietEnd: '07:00' } });
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({ childId: kid.body.id, quietHoursEnabled: true, quietStart: '21:30', quietEnd: '07:00' });
    expect((await call(`/v1/parent/children/${kid.body.id}/settings`, { method: 'PUT', token: p, body: { child: 'x' } })).status).toBe(400);
  });
});
