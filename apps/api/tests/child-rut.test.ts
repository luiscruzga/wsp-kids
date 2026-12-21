import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/create-app.js';
import { getDb } from '../src/db/client.js';
import { schoolChildLinks, users } from '../src/db/schema.js';
import { seed } from '../src/db/seed-data.js';
import { env } from '../src/env.js';
import { formatRut, normalizeRut, sameRun } from '../src/lib/rut.js';
import { __setBetelFetch } from '../src/services/betel.js';

// Fake Betel+ with two students (invented RUNs). The portal accepts password === username.
const json = (status: number, data: unknown) => new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json' } });
async function fakeBetel(url: string, init?: RequestInit): Promise<Response> {
  const u = new URL(url);
  if (u.pathname === '/v1/config') return json(200, { schools: [{ host: 'demo', name: 'Colegio de demostración' }] });
  if (u.pathname === '/v1/auth/sign-in') {
    const b = JSON.parse(String(init!.body));
    return b.password === b.username ? json(200, { token: 'tok-rut', user: { id: 'u1' } }) : json(422, { error: { code: 'betel_login_failed', message: 'no' } });
  }
  if (u.pathname === '/v1/profiles')
    return json(200, {
      items: [
        { id: 'pa', alias: 'A', schoolHost: 'demo', studentName: 'Alumna Uno', studentRun: '11.111.111-1', courseName: '3° Básico', lastSyncAt: null, lastSyncStatus: 'ok' },
        { id: 'pb', alias: 'B', schoolHost: 'demo', studentName: 'Alumno Dos', studentRun: '22222222', courseName: '5° Básico', lastSyncAt: null, lastSyncStatus: 'ok' },
      ],
    });
  if (u.pathname.endsWith('/agenda')) return json(200, { today: '2026-12-21', week: { from: '2026-12-21', to: '2026-12-28', evaluations: [], events: [] }, tasks: [], suggestions: [] });
  return json(404, { error: { code: 'not_found', message: 'no' } });
}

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
  __setBetelFetch(fakeBetel);
  env.betelApiUrl = 'http://betel.test';
});
afterAll(() => {
  __setBetelFetch(null);
  env.betelApiUrl = '';
});

describe('rut helpers', () => {
  it('validates the check digit and normalizes', () => {
    expect(normalizeRut('11.111.111-1')).toBe('11111111-1');
    expect(normalizeRut(' 22222222-2 ')).toBe('22222222-2');
    expect(normalizeRut('12.345.678-6')).toBeNull();
    expect(normalizeRut('abc')).toBeNull();
    expect(formatRut('12345678-5')).toBe('12.345.678-5');
    expect(sameRun('22222222-2', '22.222.222')).toBe(true);
    expect(sameRun('22222222-2', '22222222-2')).toBe(true);
    expect(sameRun('22222222-2', '11111111-1')).toBe(false);
  });
});

describe('child RUT', () => {
  it('is optional, validated, stored sealed and shown only to the kid’s adults', async () => {
    const p = await newParent('rut.a@pandi.test');
    const bad = await call('/v1/parent/children', { method: 'POST', token: p, body: { displayName: 'Uno', username: 'rut_uno', password: 'clavepeque1', rut: '11.111.111-2' } });
    expect(bad.status).toBe(400);
    const ok = await call('/v1/parent/children', { method: 'POST', token: p, body: { displayName: 'Uno', username: 'rut_uno', password: 'clavepeque1', rut: '11111111-1' } });
    expect(ok.status).toBe(201);
    expect(ok.body.rut).toBe('11.111.111-1');
    const [row] = await (await getDb()).select().from(users).where(eq(users.id, ok.body.id));
    expect(row!.rutEnc).toMatch(/^v1\./);
    expect(row!.rutEnc).not.toContain('11111111');
    const none = await call('/v1/parent/children', { method: 'POST', token: p, body: { displayName: 'Sin Rut', username: 'rut_sin', password: 'clavepeque1', birthday: null } });
    expect(none.status).toBe(201);
    expect(none.body.rut).toBeNull();

    const list = await call('/v1/parent/children', { token: p });
    expect(list.body.items.find((k: { id: string }) => k.id === ok.body.id).rut).toBe('11.111.111-1');
    // the kid never sees it
    const patched = await call(`/v1/parent/children/${none.body.id}`, { method: 'PATCH', token: p, body: { rut: '22.222.222-2' } });
    expect(patched.body.rut).toBe('22.222.222-2');
    const cleared = await call(`/v1/parent/children/${none.body.id}`, { method: 'PATCH', token: p, body: { rut: null } });
    expect(cleared.body.rut).toBeNull();
  });

  it('prefills the portal user and associates the matching student by itself', async () => {
    const p = await newParent('rut.b@pandi.test');
    const kid = await call('/v1/parent/children', { method: 'POST', token: p, body: { displayName: 'Dos', username: 'rut_dos', password: 'clavepeque1', rut: '22.222.222-2' } });
    const other = await call('/v1/parent/children', { method: 'POST', token: p, body: { displayName: 'Tres', username: 'rut_tres', password: 'clavepeque1' } });

    const overview = await call('/v1/parent/school', { token: p });
    const mine = overview.body.children.find((c: { childId: string }) => c.childId === kid.body.id);
    expect(mine.portalUser).toBe('22222222');
    expect(overview.body.children.find((c: { childId: string }) => c.childId === other.body.id).portalUser).toBeNull();

    const link = await call('/v1/parent/school/links', { method: 'POST', token: p, body: { schoolHost: 'demo', username: '22222222', password: '22222222' } });
    expect(link.status).toBe(201);
    expect(link.body.autoAssigned).toEqual([kid.body.id]);
    const pb = link.body.profiles.find((x: { id: string }) => x.id === 'pb');
    expect(pb).toMatchObject({ suggestedChildId: kid.body.id, assignedChildId: kid.body.id });
    // the student's RUN never reaches the app
    expect(JSON.stringify(link.body)).not.toContain('studentRun');
    expect(JSON.stringify(link.body)).not.toContain('11.111.111');
    expect(link.body.profiles.find((x: { id: string }) => x.id === 'pa').assignedChildId).toBeNull();

    const [cl] = await (await getDb()).select().from(schoolChildLinks).where(eq(schoolChildLinks.childId, kid.body.id));
    expect(cl?.betelProfileId).toBe('pb');

    const profiles = await call(`/v1/parent/school/links/${link.body.link.id}/profiles`, { token: p });
    expect(profiles.body.items.find((x: { id: string }) => x.id === 'pb').assignedChildId).toBe(kid.body.id);
    expect(JSON.stringify(profiles.body)).not.toContain('studentRun');
  });
});
