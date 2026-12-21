import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { createApp } from '../src/create-app.js';
import { getDb } from '../src/db/client.js';
import { notifications, schoolLinks } from '../src/db/schema.js';
import { seed } from '../src/db/seed-data.js';
import { env } from '../src/env.js';
import { unseal } from '../src/lib/secret-box.js';
import { zonedParts } from '../src/lib/time.js';
import { __setBetelFetch } from '../src/services/betel.js';
import { addDaysIso, addSchoolDays, gateWindow, kindFromTitle, normalizeAgenda, pandiSubjectOf, subjectFromTitle, whenLabel } from '../src/services/school.js';

// ───────────── Fake Betel+ (no network). Invented data only. ─────────────
const today = zonedParts().date;
const d1 = addSchoolDays(today, 1);
const d2 = addSchoolDays(today, 2);
const far = addDaysIso(today, 12);
let validToken = 'tok-1';
const calls: string[] = [];
const bodies: string[] = [];

function agenda() {
  return {
    today,
    week: {
      from: today,
      to: addDaysIso(today, 7),
      evaluations: [
        { id: 'e1', kind: 'event', title: 'Prueba de Matemática', description: '', startsAt: `${d1}T08:00:00`, endsAt: null },
        { id: 'e2', kind: 'event', title: 'Entrega de trabajo de Ciencias Naturales', description: '', startsAt: `${d2}T09:45:00`, endsAt: null },
        { id: 'e3', kind: 'event', title: 'Control de Inglés', description: '', startsAt: `${far}T09:45:00`, endsAt: null },
      ],
      events: [{ id: 'e4', kind: 'event', title: 'Reunión de apoderados', description: '', startsAt: `${d1}T19:00:00`, endsAt: null }],
    },
    tasks: [{ id: 'm1', subjectName: 'Jefatura de curso', title: 'Autorización salida pedagógica', sentAt: null, task: { status: 'pending', label: 'Firmar autorización', dueOn: d1 } }],
    suggestions: [
      { messageId: 'm2', messageTitle: 'Temario', subjectName: 'Matemática', kind: 'study', label: 'Estudiar para la prueba', dueOn: d1, items: [] },
      { messageId: 'm3', messageTitle: 'Materiales', subjectName: 'Artes Visuales', kind: 'bring', label: 'Traer témperas', dueOn: d1, items: ['témperas'] },
      { messageId: 'm4', messageTitle: 'Cuota', subjectName: 'Centro de Padres', kind: 'pay', label: 'Pagar cuota', dueOn: d1, items: [] },
    ],
  };
}

const json = (status: number, data: unknown) => new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json' } });

async function fakeBetel(url: string, init?: RequestInit): Promise<Response> {
  const u = new URL(url);
  calls.push(`${init?.method ?? 'GET'} ${u.pathname}`);
  if (init?.body) bodies.push(String(init.body));
  const auth = (init?.headers as Record<string, string> | undefined)?.authorization;
  if (u.pathname === '/v1/config') return json(200, { schools: [{ host: 'demo', name: 'Colegio de demostración' }] });
  if (u.pathname === '/v1/auth/sign-in') {
    const b = JSON.parse(String(init!.body));
    if (b.username === '99999') return json(429, { error: { code: 'rate_limited', message: 'x' } });
    if (b.password !== b.username) return json(422, { error: { code: 'betel_login_failed', message: 'Usuario o clave incorrectos en el portal.' } });
    return json(200, { token: validToken, user: { id: 'u1' } });
  }
  if (auth !== `Bearer ${validToken}`) return json(401, { error: { code: 'unauthorized', message: 'Sesión vencida' } });
  if (u.pathname === '/v1/profiles')
    return json(200, { items: [{ id: 'p1', alias: 'Sofi', schoolHost: 'demo', username: '12345678', studentName: 'Alumna Demo', studentRun: '12.345.678-5', courseName: '4° Básico A', lastSyncAt: null, lastSyncStatus: 'ok' }] });
  if (u.pathname === '/v1/profiles/p1/agenda') return json(200, agenda());
  return json(404, { error: { code: 'not_found', message: 'no' } });
}

// ───────────── Pandi API ─────────────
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

let luis: string; // parent of Sofía + Emilia
let andrea: string; // another family
let sofia: string;
let sofiaId: string;
let luisId: string;
let linkId: string;

beforeAll(async () => {
  await seed(await getDb());
  luis = await login('papa.luis@pandi.dev');
  andrea = await login('mama.andrea@pandi.dev');
  sofia = await login('sofia');
  sofiaId = (await call('/v1/me', { token: sofia })).body.id;
  luisId = (await call('/v1/me', { token: luis })).body.id;
});

afterAll(() => {
  __setBetelFetch(null);
  env.betelApiUrl = '';
});

describe('normalization (pure)', () => {
  it('parses subjects, kinds and Pandi subjects', () => {
    expect(subjectFromTitle('Prueba de Matemática')).toBe('Matemática');
    expect(subjectFromTitle('Entrega de trabajo de Ciencias Naturales')).toBe('Ciencias Naturales');
    expect(kindFromTitle('Prueba de Historia')).toBe('test');
    expect(kindFromTitle('Disertación de Lenguaje')).toBe('assignment');
    expect(pandiSubjectOf('Biología')).toBe('ciencias');
    expect(pandiSubjectOf('Lengua y Literatura')).toBe('lenguaje');
    expect(pandiSubjectOf('Orientación')).toBeNull();
  });

  it('counts school days (Friday + 2 = Tuesday) and labels dates in Spanish', () => {
    expect(addSchoolDays('2026-03-13', 2)).toBe('2026-03-17'); // vie → mar
    expect(gateWindow('2026-03-14', 1)).toEqual({ from: '2026-03-15', to: '2026-03-16' }); // sáb → lun
    expect(whenLabel('2026-03-12', '2026-03-09')).toBe('jueves 12-03');
    expect(whenLabel('2026-03-10', '2026-03-09')).toBe('mañana');
  });

  it('builds duties from the agenda: dedupes study suggestions, skips parent-only actions', () => {
    const duties = normalizeAgenda(agenda() as never, today);
    const keys = duties.map((d) => d.dutyKey);
    expect(keys).toContain('ev:e1');
    expect(keys).toContain('ev:e2');
    expect(keys).toContain('ev:e3');
    expect(keys).toContain('msg:m1');
    expect(keys).toContain('act:m3:bring');
    expect(keys).not.toContain('act:m2:study'); // same subject/day as "Prueba de Matemática"
    expect(keys).not.toContain('act:m4:pay');
    expect(keys).not.toContain('ev:e4'); // meeting is for parents
    expect(duties.find((d) => d.dutyKey === 'msg:m1')?.kind).toBe('sign');
    expect(duties.find((d) => d.dutyKey === 'ev:e2')?.kind).toBe('assignment');
  });
});

describe('Colegio: not configured', () => {
  it('reports unavailable and never gates kids', async () => {
    env.betelApiUrl = '';
    const p = await call('/v1/parent/school', { token: luis });
    expect(p.status).toBe(200);
    expect(p.body.available).toBe(false);
    expect((await call('/v1/parent/school/links', { method: 'POST', token: luis, body: { schoolHost: 'demo', username: '12345678', password: '12345678' } })).status).toBe(503);
    const k = await call('/v1/school', { token: sofia });
    expect(k.body).toMatchObject({ linked: false, needsCheck: false });
  });
});

describe('Colegio: linking and the homework gate', () => {
  beforeAll(() => {
    env.betelApiUrl = 'http://betel.test';
    __setBetelFetch(fakeBetel);
  });

  it('rejects bad credentials with the portal message, validates the RUN format, maps 429', async () => {
    const bad = await call('/v1/parent/school/links', { method: 'POST', token: luis, body: { schoolHost: 'demo', username: '12345678', password: 'nope' } });
    expect(bad.status).toBe(422);
    expect(bad.body.error).toMatchObject({ code: 'school_login_failed', message: 'Usuario o clave incorrectos en el portal.' });
    const run = await call('/v1/parent/school/links', { method: 'POST', token: luis, body: { schoolHost: 'demo', username: '12.345.678-5', password: 'x' } });
    expect(run.status).toBe(400);
    const limited = await call('/v1/parent/school/links', { method: 'POST', token: luis, body: { schoolHost: 'demo', username: '99999', password: '99999' } });
    expect(limited.status).toBe(429);
    expect((await call('/v1/school/checks', { method: 'POST', token: luis, body: { answers: [] } })).status).toBe(403);
    expect((await call('/v1/parent/school', { token: sofia })).status).toBe(403);
  });

  it('links: stores only the encrypted token (no password, no RUN) and lists students without their RUN', async () => {
    const r = await call('/v1/parent/school/links', { method: 'POST', token: luis, body: { schoolHost: 'demo', username: '12345678', password: '12345678' } });
    expect(r.status).toBe(201);
    expect(r.body.link).toMatchObject({ schoolHost: 'demo', usernameHint: '•••• 678', status: 'active', mine: true });
    expect(r.body.profiles).toHaveLength(1);
    expect(r.body.profiles[0]).toMatchObject({ id: 'p1', studentName: 'Alumna Demo', courseName: '4° Básico A' });
    expect(JSON.stringify(r.body)).not.toContain('12.345.678');
    linkId = r.body.link.id;
    const [row] = await (await getDb()).select().from(schoolLinks).where(eq(schoolLinks.id, linkId));
    const raw = JSON.stringify(row);
    expect(raw).not.toContain('12345678');
    expect(raw).not.toContain('tok-1');
    expect(unseal(row!.tokenEnc)).toBe('tok-1');
    // re-link the same account → same link (200)
    const again = await call('/v1/parent/school/links', { method: 'POST', token: luis, body: { schoolHost: 'demo', username: '12345678', password: '12345678' } });
    expect(again.status).toBe(200);
    expect(again.body.link.id).toBe(linkId);
    const ov = await call('/v1/parent/school', { token: luis });
    expect(ov.body.available).toBe(true);
    expect(ov.body.schools).toEqual([{ host: 'demo', name: 'Colegio de demostración' }]);
    expect(ov.body.links).toHaveLength(1);
  });

  it('other families get 404 for the link and the child', async () => {
    expect((await call(`/v1/parent/school/links/${linkId}/profiles`, { token: andrea })).status).toBe(404);
    expect((await call(`/v1/parent/school/children/${sofiaId}`, { method: 'PUT', token: andrea, body: { linkId, betelProfileId: 'p1' } })).status).toBe(404);
    expect((await call(`/v1/parent/school/children/${sofiaId}/duties`, { token: andrea })).status).toBe(404);
    expect((await call(`/v1/parent/school/links/${linkId}`, { method: 'DELETE', token: andrea })).status).toBe(404);
  });

  it('assigns the student to the child and syncs the duties', async () => {
    expect((await call(`/v1/parent/school/children/${sofiaId}`, { method: 'PUT', token: luis, body: { linkId, betelProfileId: 'nope' } })).status).toBe(404);
    const r = await call(`/v1/parent/school/children/${sofiaId}`, { method: 'PUT', token: luis, body: { linkId, betelProfileId: 'p1' } });
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({ childId: sofiaId, link: { linkId, betelProfileId: 'p1', studentName: 'Alumna Demo' }, settings: { gateEnabled: true, mode: 'strict', daysAhead: 2 }, sync: { status: 'ok' } });
    const duties = await call(`/v1/parent/school/children/${sofiaId}/duties?pageSize=50`, { token: luis });
    expect(duties.body.total).toBeGreaterThanOrEqual(5);
    expect(duties.body.items[0]).toHaveProperty('pandiSubject');
    expect(calls.filter((c) => c.endsWith('/agenda'))).toHaveLength(1);
    // never asks Betel+ to sync the portal, never opens message details
    expect(calls.some((c) => /\/sync$|\/messages\//.test(c))).toBe(false);
  });

  it('kid sees the gate (tests + assignments within 2 school days) and "Mis deberes"', async () => {
    const k = await call('/v1/school', { token: sofia });
    expect(k.status).toBe(200);
    expect(k.body).toMatchObject({ linked: true, enabled: true, mode: 'strict', needsCheck: true });
    expect(k.body.gate.map((d: { key: string }) => d.key).sort()).toEqual(['ev:e1', 'ev:e2']);
    expect(k.body.gate.find((d: { key: string }) => d.key === 'ev:e1')).toMatchObject({ kind: 'test', subject: 'Matemática', pandiSubject: 'matematicas', answerToday: null });
    expect(k.body.upcoming.some((d: { key: string }) => d.key === 'msg:m1')).toBe(true);
    // cached: no second agenda call within 30 min
    expect(calls.filter((c) => c.endsWith('/agenda'))).toHaveLength(1);
  });

  it('"Todavía no" in strict mode blocks; asking for permission notifies parents; approval unlocks', async () => {
    const r = await call('/v1/school/checks', { method: 'POST', token: sofia, body: { game: 'Memorice', answers: [{ key: 'ev:e1', answer: 'done' }, { key: 'ev:e2', answer: 'not_yet' }] } });
    expect(r.status).toBe(201);
    expect(r.body).toMatchObject({ canPlay: false, check: { outcome: 'not_yet', requestStatus: null } });
    expect(r.body.status.needsCheck).toBe(true);
    const req = await call('/v1/school/checks', { method: 'POST', token: sofia, body: { game: 'Memorice', answers: [], request: true } });
    expect(req.body).toMatchObject({ canPlay: false, check: { outcome: 'request', requestStatus: 'pending' } });
    expect(req.body.status.pendingRequest.id).toBe(req.body.check.id);
    const dup = await call('/v1/school/checks', { method: 'POST', token: sofia, body: { answers: [], request: true } });
    expect(dup.status).toBe(409);
    const db = await getDb();
    const notes = await db.select().from(notifications).where(eq(notifications.userId, luisId));
    const ask = notes.find((n) => n.type === 'school_play_request');
    expect(ask?.title).toBe('🙋 Sofía pide permiso para jugar');
    expect(ask?.body).toContain('el trabajo de Ciencias Naturales');

    const pending = await call('/v1/parent/school/checks?pending=true', { token: luis });
    expect(pending.body.total).toBe(1);
    expect((await call(`/v1/parent/school/checks/${req.body.check.id}/resolve`, { method: 'POST', token: andrea, body: { approve: true } })).status).toBe(404);
    const ok = await call(`/v1/parent/school/checks/${req.body.check.id}/resolve`, { method: 'POST', token: luis, body: { approve: true } });
    expect(ok.body).toMatchObject({ requestStatus: 'approved' });
    expect((await call(`/v1/parent/school/checks/${req.body.check.id}/resolve`, { method: 'POST', token: luis, body: { approve: false } })).status).toBe(409);
    const k = await call('/v1/school', { token: sofia });
    expect(k.body).toMatchObject({ approvedToday: true, needsCheck: false });
  });

  it('confirming everything lets the kid play and tells the parents what was confirmed', async () => {
    const r = await call('/v1/school/checks', { method: 'POST', token: sofia, body: { game: 'Gato', answers: [{ key: 'ev:e2', answer: 'done' }, { key: 'unknown', answer: 'done' }] } });
    expect(r.body).toMatchObject({ canPlay: true, check: { outcome: 'play' } });
    expect(r.body.check.items.every((i: { answer: string }) => i.answer === 'done')).toBe(true);
    const db = await getDb();
    const notes = await db.select().from(notifications).where(eq(notifications.userId, luisId));
    const play = notes.find((n) => n.type === 'school_play');
    expect(play?.title).toBe('🎮 Sofía va a jugar Gato');
    expect(play?.body).toMatch(/^Confirmó: estudió para Matemática \(.+\) y terminó el trabajo de Ciencias Naturales \(.+\)\.$/);
    const log = await call(`/v1/parent/school/checks?childId=${sofiaId}`, { token: luis });
    expect(log.body.total).toBe(3);
    expect(log.body.items[0].child.displayName).toBe('Sofía');
  });

  it('settings: reminder-only mode never blocks; gate can be turned off; days 1..3', async () => {
    expect((await call(`/v1/parent/school/children/${sofiaId}/settings`, { method: 'PATCH', token: luis, body: { daysAhead: 5 } })).status).toBe(400);
    const s = await call(`/v1/parent/school/children/${sofiaId}/settings`, { method: 'PATCH', token: luis, body: { mode: 'remind', daysAhead: 3 } });
    expect(s.body.settings).toEqual({ gateEnabled: true, mode: 'remind', daysAhead: 3 });
    const off = await call(`/v1/parent/school/children/${sofiaId}/settings`, { method: 'PATCH', token: luis, body: { gateEnabled: false } });
    expect(off.body.settings.gateEnabled).toBe(false);
    expect((await call('/v1/school', { token: sofia })).body).toMatchObject({ enabled: false, needsCheck: false });
    await call(`/v1/parent/school/children/${sofiaId}/settings`, { method: 'PATCH', token: luis, body: { gateEnabled: true, mode: 'strict', daysAhead: 2 } });
  });

  it('manual refresh is limited; an expired token marks the link expired and notifies the parent', async () => {
    const tooSoon = await call(`/v1/parent/school/children/${sofiaId}/sync`, { method: 'POST', token: luis });
    expect(tooSoon.status).toBe(429);
    validToken = 'tok-2'; // Betel+ token rotated/expired → 401 for the stored one
    const prof = await call(`/v1/parent/school/links/${linkId}/profiles`, { token: luis });
    expect(prof.status).toBe(409);
    expect(prof.body.error.code).toBe('school_expired');
    const ov = await call('/v1/parent/school', { token: luis });
    expect(ov.body.links[0].status).toBe('expired');
    expect(ov.body.children.find((c: { childId: string }) => c.childId === sofiaId).sync.status).toBe('expired');
    const db = await getDb();
    expect((await db.select().from(notifications).where(eq(notifications.userId, luisId))).some((n) => n.type === 'school_link_expired')).toBe(true);
    // re-link with the new token
    const relink = await call('/v1/parent/school/links', { method: 'POST', token: luis, body: { schoolHost: 'demo', username: '12345678', password: '12345678' } });
    expect(relink.body.link).toMatchObject({ id: linkId, status: 'active' });
  });

  it('unlinking removes the child mapping and cached duties', async () => {
    expect((await call(`/v1/parent/school/links/${linkId}`, { method: 'DELETE', token: luis })).status).toBe(204);
    const k = await call('/v1/school', { token: sofia });
    expect(k.body).toMatchObject({ linked: false, gate: [], upcoming: [] });
    expect((await call(`/v1/parent/school/children/${sofiaId}/duties`, { token: luis })).body.total).toBe(0);
  });

  it('never logs or forwards the password anywhere but the sign-in call', () => {
    const signIns = bodies.filter((b) => b.includes('password'));
    expect(signIns.length).toBeGreaterThan(0);
    expect(calls.filter((c) => c === 'POST /v1/auth/sign-in').length).toBe(signIns.length);
  });
});
