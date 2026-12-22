import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/create-app.js';
import { getDb } from '../src/db/client.js';
import { calls } from '../src/db/schema.js';
import { seed } from '../src/db/seed-data.js';
import { env } from '../src/env.js';
import { setCallPresenceLister } from '../src/services/call-presence.js';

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

const saved = { url: env.livekitUrl, key: env.livekitKey, secret: env.livekitSecret };
/** What the fake LiveKit says is connected, by LiveKit room name (missing = cannot ask). */
const connected = new Map<string, string[]>();

let parent: string;
let kid: string;
let parentId: string;
let kidId: string;
let roomId: string;

const syncCall = async (token: string) => ((await call('/v1/sync', { token })).body.rooms as { id: string; call: { id: string; kind: string; participantCount: number } | null }[]).find((r) => r.id === roomId)?.call;
const roomCall = async (token: string) => (await call(`/v1/rooms/${roomId}`, { token })).body.activeCall;

beforeAll(async () => {
  Object.assign(env, { livekitUrl: 'wss://fake.livekit.test', livekitKey: 'devkey', livekitSecret: 'devsecret-devsecret-devsecret-123' });
  setCallPresenceLister(async (room) => connected.get(room) ?? null);
  await seed(await getDb());
  parent = await login('mama.andrea@pandi.dev');
  kid = await login('tomi');
  kidId = (await call('/v1/me', { token: kid })).body.id;
  parentId = (await call('/v1/me', { token: parent })).body.id;
  await call(`/v1/parent/children/${kidId}/settings`, { method: 'PUT', token: parent, body: { quietHoursEnabled: false, dailyLimitMinutes: 0 } });
  roomId = (await call('/v1/rooms', { method: 'POST', token: kid, body: { memberIds: [parentId] } })).body.id;
});

afterAll(() => {
  Object.assign(env, { livekitUrl: saved.url, livekitKey: saved.key, livekitSecret: saved.secret });
});

describe('calls in progress: shown to the room and joinable later', () => {
  it('shows the call, lets others join it and ends it when LiveKit says nobody is left', async () => {
    const started = await call(`/v1/rooms/${roomId}/calls`, { method: 'POST', token: kid, body: { kind: 'video' } });
    expect(started.status).toBe(200);
    const callId = started.body.call.id as string;

    // everyone in the room sees it (list, chat header and the light sync)
    expect(await syncCall(parent)).toEqual({ id: callId, kind: 'video', participantCount: 1 });
    expect((await roomCall(parent)).id).toBe(callId);

    // joining later: same call, not a new one
    const joined = await call(`/v1/calls/${callId}/join`, { method: 'POST', token: parent });
    expect(joined.status).toBe(200);
    expect(joined.body.call.id).toBe(callId);
    const again = await call(`/v1/rooms/${roomId}/calls`, { method: 'POST', token: parent, body: { kind: 'voice' } });
    expect(again.body.call.id).toBe(callId);
    expect((await syncCall(kid))?.participantCount).toBe(2);

    // the kid's app closed without "Colgar": LiveKit only has the adult → the kid is out, the call goes on
    const db = await getDb();
    const [row] = await db.update(calls).set({ startedAt: new Date(Date.now() - 120_000) }).where(eq(calls.id, callId)).returning();
    connected.set(row!.livekitRoom, [parentId, `observer-${parentId}`]);
    setCallPresenceLister(async (room) => connected.get(room) ?? null);
    expect(await syncCall(parent)).toEqual({ id: callId, kind: 'video', participantCount: 1 });

    // LiveKit errors change nothing
    connected.delete(row!.livekitRoom);
    setCallPresenceLister(async (room) => connected.get(room) ?? null);
    expect((await syncCall(parent))?.participantCount).toBe(1);

    // nobody left → the call is over for everyone
    connected.set(row!.livekitRoom, []);
    setCallPresenceLister(async (room) => connected.get(room) ?? null);
    expect(await syncCall(kid)).toBeNull();
    expect(await roomCall(parent)).toBeNull();
    expect((await call(`/v1/calls/${callId}/join`, { method: 'POST', token: kid })).status).toBe(400);
  });

  it('gives a fresh call time to connect before trusting an empty LiveKit room', async () => {
    const started = await call(`/v1/rooms/${roomId}/calls`, { method: 'POST', token: parent, body: { kind: 'voice' } });
    connected.clear();
    setCallPresenceLister(async () => []);
    expect(await syncCall(kid)).toEqual({ id: started.body.call.id, kind: 'voice', participantCount: 1 });
    await call(`/v1/calls/${started.body.call.id}/end`, { method: 'POST', token: parent });
    expect(await syncCall(kid)).toBeNull();
  });
});
