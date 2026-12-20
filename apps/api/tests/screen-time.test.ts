import { beforeAll, describe, expect, it } from 'vitest';
import { and, eq } from 'drizzle-orm';
import { createApp } from '../src/create-app.js';
import { getDb } from '../src/db/client.js';
import { usageDays } from '../src/db/schema.js';
import { seed } from '../src/db/seed-data.js';
import { zonedParts } from '../src/lib/time.js';
import { tickUsage, usageToday } from '../src/services/screen-time.js';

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
let kid: string; // Tomás
let kidId: string;
let roomId: string;

async function setUsed(seconds: number) {
  const db = await getDb();
  const day = zonedParts().date;
  await db.insert(usageDays).values({ childId: kidId, day, seconds, lastPingAt: new Date(0) }).onConflictDoUpdate({ target: [usageDays.childId, usageDays.day], set: { seconds, bonusMinutes: 0, lastPingAt: new Date(0) } });
}

beforeAll(async () => {
  await seed(await getDb());
  parent = await login('mama.andrea@pandi.dev');
  kid = await login('tomi');
  kidId = (await call('/v1/me', { token: kid })).body.id;
  await call(`/v1/parent/children/${kidId}/settings`, { method: 'PUT', token: parent, body: { quietHoursEnabled: false, dailyLimitMinutes: 30 } });
  roomId = (await call('/v1/rooms', { token: kid })).body.items.find((r: { name: string }) => r.name === 'Adopt Me Squad').id;
});

describe('usage accounting', () => {
  it('caps each tick at 75 s and ignores gaps ≥ 2 min', async () => {
    const db = await getDb();
    const otherId = (await call('/v1/me', { token: await login('jose') })).body.id;
    const base = new Date();
    base.setMilliseconds(0);
    const at = (s: number) => new Date(base.getTime() + s * 1000);
    await tickUsage(db, otherId, at(0)); // first tick creates the row (0 s)
    await tickUsage(db, otherId, at(30)); // +30
    await tickUsage(db, otherId, at(130)); // gap 100 s → capped at 75
    await tickUsage(db, otherId, at(400)); // gap 270 s → app was closed: +0
    const row = await tickUsage(db, otherId, at(410)); // +10
    if (zonedParts(at(0)).date === zonedParts(at(410)).date) expect(row.seconds).toBe(30 + 75 + 0 + 10);
  });
});

describe('daily limit, requests and chores', () => {
  it('blocks sending with 423 time_up but keeps screen-time endpoints open', async () => {
    await setUsed(31 * 60);
    const st = await call('/v1/screen-time', { token: kid });
    expect(st.body).toMatchObject({ limitMinutes: 30, bonusMinutes: 0, blocked: true, remainingSeconds: 0 });
    const send = await call(`/v1/rooms/${roomId}/messages`, { method: 'POST', token: kid, body: { kind: 'text', body: 'hola' } });
    expect(send.status).toBe(423);
    expect(send.body.error.code).toBe('time_up');
    expect((await call(`/v1/rooms/${roomId}/calls`, { method: 'POST', token: kid, body: { kind: 'video' } })).body.error.code).toBe('time_up');
    const sync = await call('/v1/sync', { token: kid });
    expect(sync.status).toBe(200);
    expect(sync.body.limits).toMatchObject({ limitMinutes: 30, bonusMinutes: 0, remainingSeconds: 0, pendingRequest: false });
    expect((await call('/v1/screen-time/heartbeat', { method: 'POST', token: kid })).status).toBe(200);
  });

  it('request → approve adds bonus; only one pending at a time', async () => {
    const r = await call('/v1/screen-time/requests', { method: 'POST', token: kid, body: { minutes: 15, reason: 'Quiero terminar mi carrera' } });
    expect(r.status).toBe(201);
    expect(r.body).toMatchObject({ minutes: 15, status: 'pending', childId: kidId });
    const dup = await call('/v1/screen-time/requests', { method: 'POST', token: kid, body: { minutes: 10 } });
    expect(dup.status).toBe(409);
    expect(dup.body.error.code).toBe('already_pending');
    expect((await call('/v1/screen-time/requests', { method: 'POST', token: kid, body: { minutes: 20 } })).status).toBe(400);
    expect((await call('/v1/sync', { token: kid })).body.limits.pendingRequest).toBe(true);

    const list = await call(`/v1/parent/screen-time/requests?childId=${kidId}`, { token: parent });
    expect(list.body.items[0]).toMatchObject({ id: r.body.id, child: { id: kidId } });
    const ok = await call(`/v1/parent/screen-time/requests/${r.body.id}/resolve`, { method: 'POST', token: parent, body: { action: 'approve' } });
    expect(ok.body).toMatchObject({ status: 'approved', grantedMinutes: 15 });
    expect((await call(`/v1/parent/screen-time/requests/${r.body.id}/resolve`, { method: 'POST', token: parent, body: { action: 'deny' } })).status).toBe(409);

    const st = (await call('/v1/screen-time', { token: kid })).body;
    expect(st.bonusMinutes).toBe(15);
    expect(st.blocked).toBe(false);
    // a couple of seconds may have been credited by the sync/heartbeat ticks above
    expect(st.remainingSeconds).toBeGreaterThan((30 + 15) * 60 - 31 * 60 - 5);
    expect(st.remainingSeconds).toBeLessThanOrEqual((30 + 15) * 60 - 31 * 60);
    expect((await call(`/v1/rooms/${roomId}/messages`, { method: 'POST', token: kid, body: { kind: 'text', body: 'volví!' } })).status).toBe(201);
    const notes = (await call('/v1/notifications', { token: kid })).body.items;
    expect(notes.some((n: { type: string }) => n.type === 'time_granted')).toBe(true);
  });

  it('request → task; submit → approve adds the reward', async () => {
    const r = await call('/v1/screen-time/requests', { method: 'POST', token: kid, body: { minutes: 30 } });
    const res = await call(`/v1/parent/screen-time/requests/${r.body.id}/resolve`, {
      method: 'POST',
      token: parent,
      body: { action: 'task', task: { title: 'Barrer el patio', emoji: '🧹', rewardMinutes: 30 } },
    });
    expect(res.body.status).toBe('task');
    const taskId = res.body.taskId;
    const st = (await call('/v1/screen-time', { token: kid })).body;
    expect(st.tasks.find((t: { id: string }) => t.id === taskId)).toMatchObject({ status: 'open', rewardMinutes: 30, requestId: r.body.id });

    // review before submit → 409
    expect((await call(`/v1/parent/tasks/${taskId}/review`, { method: 'POST', token: parent, body: { approve: true } })).status).toBe(409);
    expect((await call(`/v1/screen-time/tasks/${taskId}/done`, { method: 'POST', token: kid, body: { note: 'qué mierda' } })).status).toBe(422);
    const done = await call(`/v1/screen-time/tasks/${taskId}/done`, { method: 'POST', token: kid, body: { note: '¡Listo, quedó brillante!' } });
    expect(done.body).toMatchObject({ status: 'submitted', note: '¡Listo, quedó brillante!' });

    const before = (await usageToday(await getDb(), kidId)).bonusMinutes;
    const rev = await call(`/v1/parent/tasks/${taskId}/review`, { method: 'POST', token: parent, body: { approve: true } });
    expect(rev.body.status).toBe('approved');
    expect((await usageToday(await getDb(), kidId)).bonusMinutes).toBe(before + 30);
    const tasks = await call(`/v1/parent/tasks?childId=${kidId}&status=approved`, { token: parent });
    expect(tasks.body.items[0]).toMatchObject({ id: taskId, child: { id: kidId } });
  });

  it('parent tasks CRUD, direct bonus and history', async () => {
    const t = await call(`/v1/parent/children/${kidId}/tasks`, { method: 'POST', token: parent, body: { title: 'Leer un capítulo', emoji: '📖', rewardMinutes: 20 } });
    expect(t.status).toBe(201);
    expect((await call(`/v1/parent/children/${kidId}/tasks`, { method: 'POST', token: parent, body: { title: 'x', emoji: '📖', rewardMinutes: 1 } })).status).toBe(400);
    expect((await call(`/v1/parent/tasks/${t.body.id}`, { method: 'DELETE', token: parent })).body.ok).toBe(true);

    const b = await call(`/v1/parent/children/${kidId}/screen-time/bonus`, { method: 'POST', token: parent, body: { minutes: -10 } });
    expect(b.status).toBe(200);
    const h = await call(`/v1/parent/children/${kidId}/screen-time?days=7`, { token: parent });
    expect(h.body.history).toHaveLength(7);
    expect(h.body.history[6].date).toBe(h.body.today.date);
    expect(h.body.today.bonusMinutes).toBe(b.body.bonusMinutes);
  });

  it('parents of another family get 404', async () => {
    const pedro = await login('papa.pedro@pandi.dev');
    const r = await call('/v1/screen-time/requests', { method: 'POST', token: kid, body: { minutes: 10 } });
    expect((await call(`/v1/parent/screen-time/requests/${r.body.id}/resolve`, { method: 'POST', token: pedro, body: { action: 'approve' } })).status).toBe(404);
    expect((await call(`/v1/parent/children/${kidId}/screen-time`, { token: pedro })).status).toBe(404);
    expect((await call(`/v1/parent/children/${kidId}/screen-time/bonus`, { method: 'POST', token: pedro, body: { minutes: 30 } })).status).toBe(404);
    expect((await call(`/v1/parent/tasks?childId=${kidId}`, { token: pedro })).status).toBe(404);
    expect((await call(`/v1/parent/screen-time/requests?childId=${kidId}`, { token: pedro })).status).toBe(404);
    // kids can't use parent routes
    expect((await call('/v1/parent/tasks', { token: kid })).status).toBe(403);
  });

  it('seed demo: Valentina has a 60-min limit, chores and a pending request', async () => {
    const valen = await login('valen');
    const st = (await call('/v1/screen-time', { token: valen })).body;
    expect(st.limitMinutes).toBe(60);
    expect(st.pendingRequest).toMatchObject({ minutes: 15, status: 'pending' });
    expect(st.tasks.map((t: { status: string }) => t.status).sort()).toEqual(['open', 'submitted']);
  });
});

it('usage row helper sanity', async () => {
  const db = await getDb();
  const [row] = await db.select().from(usageDays).where(and(eq(usageDays.childId, kidId), eq(usageDays.day, zonedParts().date)));
  expect(row).toBeTruthy();
});
