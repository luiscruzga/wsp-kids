import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/create-app.js';
import { getDb } from '../src/db/client.js';
import { seed } from '../src/db/seed-data.js';
import { env } from '../src/env.js';
import { resetPopularGifSearches, setGifFetch } from '../src/routes/gifs.js';
import { capturePush, type PushPayload } from '../src/services/push.js';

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
const fakeM4a = () => {
  const b = Buffer.alloc(2048);
  b.write('ftypM4A ', 4, 'ascii');
  return b.toString('base64');
};

let parent: string; // Andrea → Valentina, Tomás
let kid: string; // Tomás
let kidId: string;
let parentId: string;
let familyRoom: string;
let friendsRoom: string;
const savedKey = env.giphyApiKey;

const giphyGif = (id: string, rating = 'g') => ({ id, title: `GIF ${id}`, rating, images: { fixed_width: { url: `https://media.giphy.com/media/${id}/200w.gif`, width: '200', height: '150' } } });

beforeAll(async () => {
  env.giphyApiKey = 'test-key';
  setGifFetch(async (url) => {
    const u = new URL(url);
    const last = u.pathname.split('/').pop()!;
    if (last === 'trending' || last === 'search') return new Response(JSON.stringify({ data: [giphyGif('trend00001'), giphyGif('trend00002')] }), { status: 200 });
    if (last.startsWith('ok')) return new Response(JSON.stringify({ data: giphyGif(last) }), { status: 200 });
    if (last.startsWith('bad')) return new Response(JSON.stringify({ data: giphyGif(last, 'r') }), { status: 200 });
    return new Response('{}', { status: 404 });
  });
  await seed(await getDb());
  parent = await login('mama.andrea@pandi.dev');
  kid = await login('tomi');
  kidId = (await call('/v1/me', { token: kid })).body.id;
  parentId = (await call('/v1/me', { token: parent })).body.id;
  await call(`/v1/parent/children/${kidId}/settings`, { method: 'PUT', token: parent, body: { quietHoursEnabled: false, dailyLimitMinutes: 0, canImages: true, canVoice: true } });
  familyRoom = (await call('/v1/rooms', { method: 'POST', token: kid, body: { memberIds: [parentId] } })).body.id;
  const friends = (await call('/v1/friends', { token: kid })).body.items as { user: { id: string }; family?: boolean }[];
  const friendId = friends.find((f) => !f.family)!.user.id;
  friendsRoom = (await call('/v1/rooms', { method: 'POST', token: kid, body: { memberIds: [friendId] } })).body.id;
});

afterAll(() => {
  env.giphyApiKey = savedKey;
  setGifFetch(null);
  capturePush(null);
});

const sendGif = (token: string, roomId: string, gifId: string, gifQuery?: string) => call(`/v1/rooms/${roomId}/messages`, { method: 'POST', token, body: { kind: 'gif', gifId, gifQuery } });

describe('GIF messages', () => {
  it('sends a rating-G GIF from Giphy and keeps its size and search', async () => {
    const r = await sendGif(kid, friendsRoom, 'okCat00001', 'Gatito ');
    expect(r.status).toBe(201);
    expect(r.body.message).toMatchObject({ kind: 'gif', body: '', meta: { gif: { id: 'okCat00001', width: 200, height: 150, url: 'https://media.giphy.com/media/okCat00001/200w.webp' } } });
    expect(r.body.message.meta.gifQuery).toBeUndefined();
  });

  it('rejects GIFs that are not rating G, unknown ids and kids with images off', async () => {
    expect((await sendGif(kid, friendsRoom, 'badGif0001')).status).toBe(400);
    expect((await sendGif(kid, friendsRoom, 'nope000001')).status).toBe(400);
    expect((await call(`/v1/rooms/${friendsRoom}/messages`, { method: 'POST', token: kid, body: { kind: 'gif', gifId: 'no spaces!' } })).status).toBe(400);
    await call(`/v1/parent/children/${kidId}/settings`, { method: 'PUT', token: parent, body: { canImages: false } });
    expect((await sendGif(kid, friendsRoom, 'okCat00001')).status).toBe(403);
    await call(`/v1/parent/children/${kidId}/settings`, { method: 'PUT', token: parent, body: { canImages: true } });
  });

  it('home: my frequent GIFs first, popular searches and trending', async () => {
    await sendGif(kid, friendsRoom, 'okDog00001', 'perrito');
    await sendGif(kid, friendsRoom, 'okDog00001', 'perrito');
    await sendGif(kid, friendsRoom, 'okDog00001', 'Perrito');
    await sendGif(kid, friendsRoom, 'okCat00001', 'gatito');
    resetPopularGifSearches();
    const h = await call('/v1/gifs/home', { token: kid });
    expect(h.status).toBe(200);
    expect(h.body.enabled).toBe(true);
    expect(h.body.frequent.map((g: { id: string }) => g.id)).toEqual(['okDog00001', 'okCat00001']);
    expect(h.body.frequent[0]).toMatchObject({ previewUrl: 'https://media.giphy.com/media/okDog00001/200w.webp', width: 200, height: 150 });
    expect(h.body.popularSearches.slice(0, 2)).toEqual(['perrito', 'gatito']);
    expect(h.body.popularSearches).toContain('jaja'); // defaults fill the rest
    expect(h.body.popularSearches.length).toBeLessThanOrEqual(12);
    expect(h.body.trending.map((g: { id: string }) => g.id)).toEqual(['trend00001', 'trend00002']);
    // someone else's frequent list is their own
    expect((await call('/v1/gifs/home', { token: parent })).body.frequent).toEqual([]);
  });

  it('home is off without a Giphy key', async () => {
    env.giphyApiKey = '';
    expect((await call('/v1/gifs/home', { token: kid })).body).toEqual({ enabled: false, frequent: [], popularSearches: [], trending: [] });
    env.giphyApiKey = 'test-key';
  });
});

describe('announcements (drop in)', () => {
  it('an adult sends one in a family chat: visible push + data-only push to everyone else', async () => {
    const sent: { ids: string[]; p: PushPayload }[] = [];
    capturePush((ids, p) => sent.push({ ids, p }));
    const r = await call(`/v1/rooms/${familyRoom}/announcements`, { method: 'POST', token: parent, body: { body: '¡A  comer!', clientId: 'c1' } });
    capturePush(null);
    expect(r.status).toBe(201);
    expect(r.body.message).toMatchObject({ kind: 'announcement', body: '¡A comer!', meta: { heardBy: [] } });
    expect(sent).toHaveLength(2);
    expect(sent[0]).toMatchObject({ ids: [kidId], p: { title: '📢 Comunicado de Andrea (mamá)', body: '¡A comer!', channelId: 'announcements' } });
    expect(sent[1]!.p.dataOnly).toBe(true);
    expect(sent[1]!.p.data).toMatchObject({ type: 'announcement', dropIn: { id: r.body.message.id, body: '¡A comer!', audioUrl: null, sender: { id: parentId } } });
  });

  it('shows up in the kid’s sync until heard, and the sender sees who heard it', async () => {
    const sync = await call('/v1/sync', { token: kid });
    expect(sync.body.announcements).toHaveLength(1);
    const a = sync.body.announcements[0];
    expect(a).toMatchObject({ roomId: familyRoom, body: '¡A comer!', sender: { id: parentId } });
    // never to the sender
    expect((await call('/v1/sync', { token: parent })).body.announcements).toEqual([]);
    expect((await call(`/v1/rooms/${familyRoom}/announcements/${a.id}/heard`, { method: 'POST', token: kid })).status).toBe(200);
    expect((await call(`/v1/rooms/${familyRoom}/announcements/${a.id}/heard`, { method: 'POST', token: kid })).status).toBe(200); // idempotent
    expect((await call('/v1/sync', { token: kid })).body.announcements).toEqual([]);
    const msgs = await call(`/v1/rooms/${familyRoom}/messages`, { token: parent });
    expect(msgs.body.items.find((m: { id: string }) => m.id === a.id).meta.heardBy).toEqual([kidId]);
  });

  it('a voice announcement carries its audio (≤ 30 s)', async () => {
    const up = await call('/v1/media', { method: 'POST', token: parent, body: { dataBase64: fakeM4a(), mime: 'audio/mp4', purpose: 'voice', roomId: familyRoom, durationMs: 4000 } });
    expect(up.status).toBe(201);
    const r = await call(`/v1/rooms/${familyRoom}/announcements`, { method: 'POST', token: parent, body: { mediaId: up.body.id } });
    expect(r.status).toBe(201);
    expect(r.body.message.meta).toMatchObject({ audioDurationMs: 4000, mediaUrl: expect.stringContaining(up.body.id) });
    const live = (await call('/v1/sync', { token: kid })).body.announcements;
    expect(live.at(-1)).toMatchObject({ id: r.body.message.id, durationMs: 4000, audioUrl: expect.stringContaining(up.body.id) });
    const long = await call('/v1/media', { method: 'POST', token: parent, body: { dataBase64: fakeM4a(), mime: 'audio/mp4', purpose: 'voice', roomId: familyRoom, durationMs: 45_000 } });
    expect((await call(`/v1/rooms/${familyRoom}/announcements`, { method: 'POST', token: parent, body: { mediaId: long.body.id } })).status).toBe(400);
  });

  it('only adults, only family chats, never empty', async () => {
    expect((await call(`/v1/rooms/${familyRoom}/announcements`, { method: 'POST', token: kid, body: { body: 'Hola' } })).status).toBe(403);
    expect((await call(`/v1/rooms/${familyRoom}/announcements`, { method: 'POST', token: parent, body: {} })).status).toBe(400);
    expect((await call(`/v1/rooms/${familyRoom}/announcements`, { method: 'POST', token: parent, body: { body: 'x'.repeat(201) } })).status).toBe(400);
    // a kids' chat the adult isn't in → 404; not a family chat → 400 (kid can't send anyway)
    expect((await call(`/v1/rooms/${friendsRoom}/announcements`, { method: 'POST', token: parent, body: { body: 'Hola' } })).status).toBe(404);
    expect((await call(`/v1/rooms/${friendsRoom}/announcements`, { method: 'POST', token: kid, body: { body: 'Hola' } })).status).toBe(403);
    // the normal message endpoint can't fake one
    expect((await call(`/v1/rooms/${familyRoom}/messages`, { method: 'POST', token: parent, body: { kind: 'announcement', body: 'x' } })).status).toBe(400);
  });
});
