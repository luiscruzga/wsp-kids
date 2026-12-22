import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/create-app.js';
import { getDb } from '../src/db/client.js';
import { seed } from '../src/db/seed-data.js';
import { env } from '../src/env.js';
import { setGifFetch } from '../src/routes/gifs.js';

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

/** A tiny "m4a": enough for the server's format sniffing. */
const fakeM4a = () => {
  const b = Buffer.alloc(2048);
  b.write('ftypM4A ', 4, 'ascii');
  return b.toString('base64');
};

let parent: string;
let otherParent: string;
let kid: string;
let roomId: string;
let msgId: string;
const savedKey = env.giphyApiKey;

beforeAll(async () => {
  env.giphyApiKey = 'test-key';
  setGifFetch(async (url) => {
    const id = new URL(url).pathname.split('/').pop();
    if (id === 'okGif123') return new Response(JSON.stringify({ data: { id, rating: 'g' } }), { status: 200 });
    if (id === 'badGif123') return new Response(JSON.stringify({ data: { id, rating: 'r' } }), { status: 200 });
    return new Response('{}', { status: 404 });
  });
  await seed(await getDb());
  parent = await login('mama.andrea@pandi.dev');
  otherParent = await login('papa.pedro@pandi.dev');
  kid = await login('tomi');
  const kidId = (await call('/v1/me', { token: kid })).body.id;
  await call(`/v1/parent/children/${kidId}/settings`, { method: 'PUT', token: parent, body: { quietHoursEnabled: false, dailyLimitMinutes: 0, canVoice: true } });
  const parentId = (await call('/v1/me', { token: parent })).body.id;
  roomId = (await call('/v1/rooms', { method: 'POST', token: kid, body: { memberIds: [parentId] } })).body.id;
  msgId = (await call(`/v1/rooms/${roomId}/messages`, { method: 'POST', token: kid, body: { kind: 'text', body: '¿Vamos al parque?' } })).body.message.id;
});

afterAll(() => {
  env.giphyApiKey = savedKey;
  setGifFetch(null);
});

const react = (token: string, body: unknown, id = msgId) => call(`/v1/rooms/${roomId}/messages/${id}/reaction`, { method: 'PUT', token, body });

describe('reactions', () => {
  it('one per person, grouped and counted by type', async () => {
    expect((await react(kid, { kind: 'emoji', value: '😂' })).status).toBe(200);
    const r = await react(parent, { kind: 'emoji', value: '😂' });
    expect(r.body.message.reactions).toEqual([expect.objectContaining({ kind: 'emoji', value: '😂', count: 2, mine: true })]);
    // changing replaces mine
    const r2 = await react(parent, { kind: 'sticker', value: 'heart' });
    expect(r2.body.message.reactions).toHaveLength(2);
    expect(r2.body.message.reactions.find((g: { value: string }) => g.value === '😂').count).toBe(1);
    // GIFs: only rating G ones that exist
    const g = await react(kid, { kind: 'gif', value: 'okGif123' });
    expect(g.body.message.reactions.find((x: { kind: string }) => x.kind === 'gif')).toMatchObject({ count: 1, url: 'https://media.giphy.com/media/okGif123/200w.webp' });
    expect((await react(kid, { kind: 'gif', value: 'badGif123' })).status).toBe(400);
    // remove
    const d = await call(`/v1/rooms/${roomId}/messages/${msgId}/reaction`, { method: 'DELETE', token: parent });
    expect(d.body.message.reactions.map((x: { kind: string }) => x.kind)).toEqual(['gif']);
  });

  it('rejects text, unknown stickers and people outside the chat', async () => {
    expect((await react(kid, { kind: 'emoji', value: 'hola' })).status).toBe(400);
    expect((await react(kid, { kind: 'sticker', value: 'nope' })).status).toBe(400);
    expect((await react(otherParent, { kind: 'emoji', value: '👍' })).status).toBe(404);
  });

  it('changes reach the others through changedSince', async () => {
    const since = new Date(Date.now() - 60_000).toISOString();
    const res = await call(`/v1/rooms/${roomId}/messages?changedSince=${encodeURIComponent(since)}`, { token: parent });
    expect(res.body.changes.find((m: { id: string }) => m.id === msgId).reactions[0]).toMatchObject({ kind: 'gif', mine: false });
  });
});

describe('replies', () => {
  it('quotes a message of the same room', async () => {
    const r = await call(`/v1/rooms/${roomId}/messages`, { method: 'POST', token: parent, body: { kind: 'text', body: '¡Sí, vamos!', replyToId: msgId } });
    expect(r.status).toBe(201);
    expect(r.body.message.replyTo).toMatchObject({ id: msgId, deleted: false, kind: 'text', preview: '¿Vamos al parque?', senderName: expect.any(String) });
    const list = await call(`/v1/rooms/${roomId}/messages`, { token: kid });
    expect(list.body.items.at(-1).replyTo.preview).toBe('¿Vamos al parque?');
  });

  it('hides the quote once the original is deleted for everyone', async () => {
    const m = (await call(`/v1/rooms/${roomId}/messages`, { method: 'POST', token: kid, body: { kind: 'text', body: 'ups' } })).body.message.id;
    await call(`/v1/rooms/${roomId}/messages`, { method: 'POST', token: parent, body: { kind: 'text', body: '¿qué?', replyToId: m } });
    await call(`/v1/rooms/${roomId}/messages/${m}?scope=all`, { method: 'DELETE', token: kid });
    const list = await call(`/v1/rooms/${roomId}/messages`, { token: kid });
    expect(list.body.items.at(-1).replyTo).toMatchObject({ deleted: true, preview: '🚫 Mensaje eliminado' });
    expect((await call(`/v1/rooms/${roomId}/messages`, { method: 'POST', token: parent, body: { kind: 'text', body: 'x', replyToId: m } })).status).toBe(404);
  });
});

describe('voice notes', () => {
  it('uploads up to 2 minutes and sends them', async () => {
    const up = await call('/v1/media', { method: 'POST', token: kid, body: { dataBase64: fakeM4a(), mime: 'audio/mp4', purpose: 'voice', roomId, durationMs: 65_000 } });
    expect(up.status).toBe(201);
    const r = await call(`/v1/rooms/${roomId}/messages`, { method: 'POST', token: kid, body: { kind: 'voice', mediaId: up.body.id } });
    expect(r.status).toBe(201);
    expect(r.body.message).toMatchObject({ kind: 'voice', body: '', meta: { audioDurationMs: 65_000, mediaUrl: expect.stringContaining(up.body.id) } });
    expect((await call('/v1/media', { method: 'POST', token: kid, body: { dataBase64: fakeM4a(), mime: 'audio/mp4', purpose: 'voice', roomId, durationMs: 200_000 } })).status).toBe(400);
    expect((await call('/v1/media', { method: 'POST', token: kid, body: { dataBase64: fakeM4a(), mime: 'audio/mp4', purpose: 'audio', durationMs: 60_000 } })).status).toBe(400);
  });

  it('respects the parents switch and the owner of the audio', async () => {
    const up = await call('/v1/media', { method: 'POST', token: kid, body: { dataBase64: fakeM4a(), mime: 'audio/mp4', purpose: 'voice', roomId, durationMs: 3000 } });
    expect((await call(`/v1/rooms/${roomId}/messages`, { method: 'POST', token: parent, body: { kind: 'voice', mediaId: up.body.id } })).status).toBe(404);
    const kidId = (await call('/v1/me', { token: kid })).body.id;
    await call(`/v1/parent/children/${kidId}/settings`, { method: 'PUT', token: parent, body: { canVoice: false } });
    expect((await call(`/v1/rooms/${roomId}/messages`, { method: 'POST', token: kid, body: { kind: 'voice', mediaId: up.body.id } })).status).toBe(403);
  });
});

describe('grouped chat notifications', () => {
  it('one notification per chat: "N mensajes nuevos" with the last lines and the chat tag', async () => {
    const { capturePush } = await import('../src/services/push.js');
    const sent: { ids: string[]; title: string; body: string; tag?: string }[] = [];
    capturePush((ids, p) => sent.push({ ids, title: p.title, body: p.body, tag: p.tag }));
    const kidId = (await call('/v1/me', { token: kid })).body.id;
    await call(`/v1/parent/children/${kidId}/settings`, { method: 'PUT', token: parent, body: { canVoice: true } });
    await call(`/v1/rooms/${roomId}/read`, { method: 'POST', token: parent });
    await new Promise((r) => setTimeout(r, 5));
    for (const t of ['uno', 'dos', 'tres']) await call(`/v1/rooms/${roomId}/messages`, { method: 'POST', token: kid, body: { kind: 'text', body: t } });
    capturePush(null);
    const toParent = sent.filter((s) => s.tag === `room-${roomId}`);
    expect(toParent[0]!.body).toBe('uno');
    expect(toParent[2]!.title).toContain('3 mensajes nuevos');
    expect(toParent[2]!.body).toBe('uno\ndos\ntres');
  });
});

describe('search and unread marker', () => {
  it('finds visible messages, paginated, and only for members', async () => {
    const r = await call(`/v1/rooms/${roomId}/messages/search?q=PARQUE`, { token: parent });
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({ total: 1, page: 1 });
    expect(r.body.items[0].body).toBe('¿Vamos al parque?');
    expect((await call(`/v1/rooms/${roomId}/messages/search?q=ups`, { token: kid })).body.total).toBe(0); // deleted
    expect((await call(`/v1/rooms/${roomId}/messages/search?q=%25%25`, { token: kid })).body.total).toBe(0); // % is literal
    expect((await call(`/v1/rooms/${roomId}/messages/search?q=parque`, { token: otherParent })).status).toBe(404);
    expect((await call(`/v1/rooms/${roomId}/messages/search?q=a`, { token: kid })).status).toBe(400);
  });

  it('rooms say where the unread messages start', async () => {
    const room = await call(`/v1/rooms/${roomId}`, { token: parent });
    expect(typeof room.body.myLastReadAt).toBe('string');
  });
});

describe('voice notes: serving', () => {
  it('fresh link for members, byte ranges for players', async () => {
    const kidId = (await call('/v1/me', { token: kid })).body.id;
    await call(`/v1/parent/children/${kidId}/settings`, { method: 'PUT', token: parent, body: { canVoice: true } });
    const up = await call('/v1/media', { method: 'POST', token: kid, body: { dataBase64: fakeM4a(), mime: 'audio/mp4', purpose: 'voice', roomId, durationMs: 3000 } });
    const fresh = await call(`/v1/rooms/${roomId}/media/${up.body.id}`, { token: parent });
    expect(fresh.body.url).toContain(`/v1/media/${up.body.id}?exp=`);
    expect((await call(`/v1/rooms/${roomId}/media/${up.body.id}`, { token: otherParent })).status).toBe(404);
    const path = new URL(fresh.body.url).pathname + new URL(fresh.body.url).search;
    const full = await app.request(path);
    expect(full.status).toBe(200);
    expect(full.headers.get('content-length')).toBe('2048');
    expect(full.headers.get('accept-ranges')).toBe('bytes');
    const part = await app.request(path, { headers: { range: 'bytes=1000-' } });
    expect(part.status).toBe(206);
    expect(part.headers.get('content-range')).toBe('bytes 1000-2047/2048');
    expect((await part.arrayBuffer()).byteLength).toBe(1048);
    expect((await app.request(path, { headers: { range: 'bytes=5000-' } })).status).toBe(416);
  });
});
