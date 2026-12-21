import { beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/create-app.js';
import { getDb } from '../src/db/client.js';
import { seed } from '../src/db/seed-data.js';
import { ANTISPAM } from '../src/services/antispam.js';

// Antispam is off in tests by default (like the rate limiter); this file exercises it.
process.env.ANTISPAM_IN_TESTS = '1';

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

let luis: string; // parent of Sofía and Emilia
let pedro: string; // parent of Matías and Josefa
let sofia: string;
let emi: string;
let mati: string;
let jose: string;
let sofiaId: string;
let roomId: string; // Los Robloxeros (Sofía, Emilia, Matías, Valentina, Tomás)
let directId: string; // Matías ↔ Tomás

const say = (token: string, body: string, room = roomId) => call(`/v1/rooms/${room}/messages`, { method: 'POST', token, body: { kind: 'text', body } });

beforeAll(async () => {
  await seed(await getDb());
  luis = await login('papa.luis@pandi.dev');
  pedro = await login('papa.pedro@pandi.dev');
  sofia = await login('sofia');
  emi = await login('emi');
  mati = await login('mati');
  jose = await login('jose');
  sofiaId = (await call('/v1/me', { token: sofia })).body.id;
  const kids = [
    [luis, sofiaId],
    [luis, (await call('/v1/me', { token: emi })).body.id],
    [pedro, (await call('/v1/me', { token: mati })).body.id],
  ] as const;
  for (const [p, id] of kids) await call(`/v1/parent/children/${id}/settings`, { method: 'PUT', token: p, body: { quietHoursEnabled: false, dailyLimitMinutes: 0 } });
  const rooms = (await call('/v1/rooms', { token: mati })).body.items as { id: string; name: string; kind: string }[];
  roomId = rooms.find((r) => r.name === 'Los Robloxeros')!.id;
  directId = rooms.find((r) => r.kind === 'direct')!.id;
});

describe('edit & delete', () => {
  it('edits own text, moderates the new text and keeps the history for parents only', async () => {
    const sent = await say(sofia, 'hola a todos');
    expect(sent.status).toBe(201);
    const id = sent.body.message.id;
    const alertsBefore = (await call('/v1/parent/alerts', { token: luis })).body.total;

    const ed = await call(`/v1/rooms/${roomId}/messages/${id}`, { method: 'PATCH', token: sofia, body: { body: 'qué weón jaja' } });
    expect(ed.status).toBe(200);
    expect(ed.body.message.editedAt).toBeTruthy();
    expect(ed.body.message.body).not.toContain('weón');
    expect(ed.body.moderation.flagged).toBe(true);
    expect((await call('/v1/parent/alerts', { token: luis })).body.total).toBeGreaterThan(alertsBefore);

    // kids never see history or originals
    const kidView = await call(`/v1/rooms/${roomId}/messages?limit=5`, { token: emi });
    const k = kidView.body.items.find((m: { id: string }) => m.id === id);
    expect(k.editedAt).toBeTruthy();
    expect(k.edits).toBeUndefined();
    expect(k.bodyOriginal).toBeUndefined();

    // the sender's parent sees every version + the unmasked text
    const pv = await call(`/v1/parent/rooms/${roomId}/messages?limit=5`, { token: luis });
    const p = pv.body.items.find((m: { id: string }) => m.id === id);
    expect(p.bodyOriginal).toBe('qué weón jaja');
    expect(p.edits).toHaveLength(1);
    expect(p.edits[0].body).toBe('hola a todos');
  });

  it("can't edit someone else's message, non-text, or foreign rooms", async () => {
    const sent = await say(sofia, 'mensaje de Sofía');
    const id = sent.body.message.id;
    expect((await call(`/v1/rooms/${roomId}/messages/${id}`, { method: 'PATCH', token: emi, body: { body: 'x' } })).status).toBe(403);
    expect((await call(`/v1/rooms/${roomId}/messages/${id}`, { method: 'PATCH', token: jose, body: { body: 'x' } })).status).toBe(404);
    expect((await call(`/v1/rooms/${roomId}/messages/${id}`, { method: 'PATCH', token: sofia, body: { body: 'x', extra: 1 } })).status).toBe(400);
    const st = await call(`/v1/rooms/${roomId}/messages`, { method: 'POST', token: sofia, body: { kind: 'sticker', sticker: 'wave' } });
    expect((await call(`/v1/rooms/${roomId}/messages/${st.body.message.id}`, { method: 'PATCH', token: sofia, body: { body: 'x' } })).status).toBe(400);
  });

  it('deletes for everyone (parents still see the content) and only for me', async () => {
    const sent = await say(sofia, 'me equivoqué de sala');
    const id = sent.body.message.id;
    const since = new Date(Date.now() - 1000).toISOString();
    expect((await call(`/v1/rooms/${roomId}/messages/${id}?scope=all`, { method: 'DELETE', token: emi })).status).toBe(403);
    const del = await call(`/v1/rooms/${roomId}/messages/${id}?scope=all`, { method: 'DELETE', token: sofia });
    expect(del.status).toBe(200);
    expect(del.body.message.deletedAt).toBeTruthy();
    expect(del.body.message.body).toBe('');

    // other clients pick it up through `changedSince`
    const last = (await call(`/v1/rooms/${roomId}/messages?limit=1`, { token: emi })).body.items[0];
    const poll = await call(`/v1/rooms/${roomId}/messages?after=${encodeURIComponent(last.createdAt)}&changedSince=${encodeURIComponent(since)}`, { token: emi });
    expect(poll.body.serverTime).toBeTruthy();
    const ch = poll.body.changes.find((m: { id: string }) => m.id === id);
    expect(ch.deletedAt).toBeTruthy();
    expect(ch.body).toBe('');

    const pv = await call(`/v1/parent/rooms/${roomId}/messages?limit=10`, { token: luis });
    const p = pv.body.items.find((m: { id: string }) => m.id === id);
    expect(p.deletedAt).toBeTruthy();
    expect(p.body).toBe('me equivoqué de sala');

    // "solo para mí": works on others' messages too, hides it only for the caller
    const other = await say(emi, 'hola sofi');
    expect((await call(`/v1/rooms/${roomId}/messages/${other.body.message.id}?scope=me`, { method: 'DELETE', token: sofia })).status).toBe(200);
    const sv = await call(`/v1/rooms/${roomId}/messages?limit=10`, { token: sofia });
    expect(sv.body.items.some((m: { id: string }) => m.id === other.body.message.id)).toBe(false);
    const ev = await call(`/v1/rooms/${roomId}/messages?limit=10`, { token: emi });
    expect(ev.body.items.some((m: { id: string }) => m.id === other.body.message.id)).toBe(true);
  });
});

describe('polls', () => {
  it('creates, votes, shows voters unless anonymous and closes', async () => {
    const r = await call(`/v1/rooms/${roomId}/polls`, { method: 'POST', token: sofia, body: { question: '¿A qué jugamos?', options: ['Adopt Me', 'Minecraft', 'Piggy'] } });
    expect(r.status).toBe(201);
    const poll = r.body.message;
    expect(poll.kind).toBe('poll');
    expect(poll.meta.poll.options).toHaveLength(3);
    const [o1, o2] = poll.meta.poll.options.map((o: { id: string }) => o.id);

    expect((await call(`/v1/rooms/${roomId}/polls/${poll.id}/vote`, { method: 'POST', token: emi, body: { optionIds: [o1, o2] } })).status).toBe(400); // single choice
    const v = await call(`/v1/rooms/${roomId}/polls/${poll.id}/vote`, { method: 'POST', token: emi, body: { optionIds: [o1] } });
    expect(v.status).toBe(200);
    expect(v.body.meta.poll.myVotes).toEqual([o1]);
    expect(v.body.meta.poll.options[0].votes).toBe(1);
    expect(v.body.meta.poll.options[0].voters[0].displayName).toBe('Emilia');
    await call(`/v1/rooms/${roomId}/polls/${poll.id}/vote`, { method: 'POST', token: mati, body: { optionIds: [o2] } });
    // unvote
    const un = await call(`/v1/rooms/${roomId}/polls/${poll.id}/vote`, { method: 'POST', token: mati, body: { optionIds: [] } });
    expect(un.body.meta.poll.totalVoters).toBe(1);

    expect((await call(`/v1/rooms/${roomId}/polls/${poll.id}/vote`, { method: 'POST', token: jose, body: { optionIds: [o1] } })).status).toBe(404);
    expect((await call(`/v1/rooms/${roomId}/polls/${poll.id}/close`, { method: 'POST', token: emi })).status).toBe(403);
    const closed = await call(`/v1/rooms/${roomId}/polls/${poll.id}/close`, { method: 'POST', token: sofia });
    expect(closed.body.meta.poll.closed).toBe(true);
    expect((await call(`/v1/rooms/${roomId}/polls/${poll.id}/vote`, { method: 'POST', token: emi, body: { optionIds: [o2] } })).status).toBe(409);
  });

  it('hides voters from kids in anonymous polls (parents always see them)', async () => {
    const r = await call(`/v1/rooms/${roomId}/polls`, { method: 'POST', token: sofia, body: { question: '¿Pizza o completos?', options: ['Pizza', 'Completos'], anonymous: true, multiple: true } });
    const id = r.body.message.id;
    const v = await call(`/v1/rooms/${roomId}/polls/${id}/vote`, { method: 'POST', token: emi, body: { optionIds: ['o1', 'o2'] } });
    expect(v.body.meta.poll.options[0].votes).toBe(1);
    expect(v.body.meta.poll.options[0].voters).toBeUndefined();
    const pv = await call(`/v1/parent/rooms/${roomId}/messages?limit=5`, { token: luis });
    const p = pv.body.items.find((m: { id: string }) => m.id === id);
    expect(p.meta.poll.options[0].voters[0].displayName).toBe('Emilia');
  });

  it('validates and moderates poll texts', async () => {
    expect((await call(`/v1/rooms/${roomId}/polls`, { method: 'POST', token: sofia, body: { question: 'x', options: ['solo una'] } })).status).toBe(400);
    expect((await call(`/v1/rooms/${roomId}/polls`, { method: 'POST', token: sofia, body: { question: 'x', options: ['a', 'A'] } })).status).toBe(400);
    expect((await call(`/v1/rooms/${roomId}/polls`, { method: 'POST', token: sofia, body: { question: 'x', options: ['a', 'b'], closesAt: new Date(Date.now() - 60_000).toISOString() } })).status).toBe(400);
    expect((await call(`/v1/rooms/${roomId}/polls`, { method: 'POST', token: jose, body: { question: 'x', options: ['a', 'b'] } })).status).toBe(404);
    const r = await call(`/v1/rooms/${roomId}/polls`, { method: 'POST', token: mati, body: { question: '¿Quién es más weón?', options: ['Tomi', 'Sofi'] } });
    expect(r.status).toBe(201);
    expect(r.body.moderation.flagged).toBe(true);
    expect(r.body.message.meta.poll.question).not.toContain('weón');
    const pv = await call(`/v1/parent/rooms/${roomId}/messages?limit=3`, { token: pedro });
    expect(pv.body.items.find((m: { id: string }) => m.id === r.body.message.id).bodyOriginal).toContain('weón');
    // other families' parents don't get the original
    const lv = await call(`/v1/parent/rooms/${roomId}/messages?limit=3`, { token: luis });
    expect(lv.body.items.find((m: { id: string }) => m.id === r.body.message.id).bodyOriginal).toBeUndefined();
  });
});

describe('buzz', () => {
  it('sends a buzz, then rate-limits for 30 s; parents can disable it', async () => {
    const b = await call(`/v1/rooms/${roomId}/buzz`, { method: 'POST', token: emi, body: {} });
    expect(b.status).toBe(201);
    expect(b.body.message.kind).toBe('buzz');
    const again = await call(`/v1/rooms/${roomId}/buzz`, { method: 'POST', token: emi, body: {} });
    expect(again.status).toBe(429);
    expect(again.body.error.details.retryAfterSec).toBeGreaterThan(0);
    expect((await call(`/v1/rooms/${roomId}/buzz`, { method: 'POST', token: jose, body: {} })).status).toBe(404);

    await call(`/v1/parent/children/${sofiaId}/settings`, { method: 'PUT', token: luis, body: { canBuzz: false } });
    const off = await call(`/v1/rooms/${roomId}/buzz`, { method: 'POST', token: sofia, body: {} });
    expect(off.status).toBe(403);
    expect(off.body.error.code).toBe('disabled');
    await call(`/v1/parent/children/${sofiaId}/settings`, { method: 'PUT', token: luis, body: { canBuzz: true } });
  });
});

describe('antispam', () => {
  it('slows down bursts and repeated text, then mutes and tells the parents', async () => {
    // same text 3 times in a row → the 3rd is blocked
    expect((await say(mati, 'holaaa', directId)).status).toBe(201);
    expect((await say(mati, 'Holaaa', directId)).status).toBe(201);
    const rep = await say(mati, 'holaaa ', directId);
    expect(rep.status).toBe(429);
    expect(rep.body.error.code).toBe('slow_down');
    expect(rep.body.error.details.rule).toBe('repeat');
    expect(rep.body.error.details.retryAfterSec).toBeGreaterThan(0);

    // burst: > burstMax messages in 10 s
    let blocked = null as null | { status: number; body: any };
    for (let i = 0; i < ANTISPAM.burstMax + 1; i++) {
      const r = await say(mati, `mensaje ${i}`, directId);
      if (r.status === 429) {
        blocked = r;
        break;
      }
    }
    expect(blocked?.body.error.details.rule).toBe('burst');

    // a third offence within 2 min → muted for 60 s + parent notification
    const third = await say(mati, 'otro más', directId);
    expect(third.status).toBe(429);
    expect(third.body.error.details.muted).toBe(true);
    expect(third.body.error.details.retryAfterSec).toBe(60);
    const stillMuted = await say(mati, 'perdón', directId);
    expect(stillMuted.body.error.details.rule).toBe('muted');
    const notes = await call('/v1/notifications?pageSize=10', { token: pedro });
    expect(notes.body.items.some((n: { type: string }) => n.type === 'antispam')).toBe(true);
  });

  it('limits stickers/images to 3 in 10 s', async () => {
    const st = () => call(`/v1/rooms/${roomId}/messages`, { method: 'POST', token: emi, body: { kind: 'sticker', sticker: 'heart' } });
    for (let i = 0; i < ANTISPAM.mediaMax; i++) expect((await st()).status).toBe(201);
    const r = await st();
    expect(r.status).toBe(429);
    expect(r.body.error.details.rule).toBe('media');
  });
});
