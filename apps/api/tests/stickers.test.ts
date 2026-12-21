import { beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/create-app.js';
import { getDb } from '../src/db/client.js';
import { seed } from '../src/db/seed-data.js';
import { sniffAudio } from '../src/routes/media.js';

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

const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=';
const JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 16, 74, 70, 73, 70, 0, 1, 1, 0, 0, 1, 0, 1, 0, 0]).toString('base64');

function wav(ms = 500) {
  const rate = 8000;
  const n = Math.round((rate * ms) / 1000);
  const b = Buffer.alloc(44 + n);
  b.write('RIFF', 0);
  b.writeUInt32LE(36 + n, 4);
  b.write('WAVE', 8);
  b.write('fmt ', 12);
  b.writeUInt32LE(16, 16);
  b.writeUInt16LE(1, 20);
  b.writeUInt16LE(1, 22);
  b.writeUInt32LE(rate, 24);
  b.writeUInt32LE(rate, 28);
  b.writeUInt16LE(1, 32);
  b.writeUInt16LE(8, 34);
  b.write('data', 36);
  b.writeUInt32LE(n, 40);
  for (let i = 0; i < n; i++) b[44 + i] = 128 + Math.round(60 * Math.sin(i / 4));
  return b.toString('base64');
}

let sofia: string;
let mati: string;
let jose: string;
let luis: string;
let pedro: string;
let sofiaId: string;
let roomId: string;

beforeAll(async () => {
  await seed(await getDb());
  [sofia, mati, jose] = await Promise.all([login('sofia'), login('mati'), login('jose')]);
  [luis, pedro] = await Promise.all([login('papa.luis@pandi.dev'), login('papa.pedro@pandi.dev')]);
  sofiaId = (await call('/v1/me', { token: sofia })).body.id;
  const matiId = (await call('/v1/me', { token: mati })).body.id;
  for (const [tok, id] of [
    [luis, sofiaId],
    [pedro, matiId],
  ] as const) {
    await call(`/v1/parent/children/${id}/settings`, { method: 'PUT', token: tok, body: { quietHoursEnabled: false, dailyLimitMinutes: 0, canImages: true, canVoice: true } });
  }
  roomId = (await call('/v1/rooms', { token: sofia })).body.items.find((r: { name: string }) => r.name === 'Los Robloxeros').id;
});

describe('audio sniffing', () => {
  it('detects common containers', () => {
    expect(sniffAudio(Buffer.from(wav(), 'base64'))).toBe('audio/wav');
    expect(sniffAudio(Buffer.from([0x1a, 0x45, 0xdf, 0xa3, 0, 0, 0, 0, 0, 0, 0, 0]))).toBe('audio/webm');
    expect(sniffAudio(Buffer.from('\0\0\0\x18ftypM4A \0\0\0\0', 'binary'))).toBe('audio/mp4');
    expect(sniffAudio(Buffer.from('OggS\0\0\0\0\0\0\0\0', 'binary'))).toBe('audio/ogg');
    expect(sniffAudio(Buffer.from('hello world!!', 'utf8'))).toBeNull();
  });
});

describe('built-in stickers and sounds', () => {
  it('sends a built-in sticker (legacy and pack:slug) with a built-in sound', async () => {
    const legacy = await call(`/v1/rooms/${roomId}/messages`, { method: 'POST', token: sofia, body: { kind: 'sticker', sticker: 'wave' } });
    expect(legacy.status).toBe(201);
    const r = await call(`/v1/rooms/${roomId}/messages`, { method: 'POST', token: sofia, body: { kind: 'sticker', sticker: 'chile:bacan', soundId: 'boing', voiceEffect: 'ardilla' } });
    expect(r.status).toBe(201);
    expect(r.body.message.meta).toMatchObject({ sticker: 'chile:bacan', soundId: 'boing', voiceEffect: 'ardilla' });
  });
  it('rejects invalid stickers and sounds', async () => {
    expect((await call(`/v1/rooms/${roomId}/messages`, { method: 'POST', token: sofia, body: { kind: 'sticker', sticker: 'NOPE!' } })).status).toBe(400);
    expect((await call(`/v1/rooms/${roomId}/messages`, { method: 'POST', token: sofia, body: { kind: 'sticker', sticker: 'pandi:feliz', soundId: 'nope' } })).status).toBe(400);
    expect((await call(`/v1/rooms/${roomId}/messages`, { method: 'POST', token: sofia, body: { kind: 'sticker' } })).status).toBe(400);
  });
});

describe('sticker audio', () => {
  it('uploads a short clip and sends it; parents can play it', async () => {
    const up = await call('/v1/media', { method: 'POST', token: sofia, body: { dataBase64: wav(800), mime: 'audio/wav', purpose: 'audio', durationMs: 800 } });
    expect(up.status).toBe(201);
    const r = await call(`/v1/rooms/${roomId}/messages`, { method: 'POST', token: sofia, body: { kind: 'sticker', sticker: 'pandi:risa', audioMediaId: up.body.id, voiceEffect: 'robot' } });
    expect(r.status).toBe(201);
    expect(r.body.message.meta.audioUrl).toContain(`/v1/media/${up.body.id}?`);
    expect(r.body.message.meta.audioDurationMs).toBe(800);
    const pv = await call(`/v1/parent/rooms/${roomId}/messages?limit=1`, { token: luis });
    const url = new URL(pv.body.items.at(-1).meta.audioUrl);
    const bytes = await app.request(url.pathname + url.search);
    expect(bytes.status).toBe(200);
    expect(bytes.headers.get('content-type')).toBe('audio/wav');
  });
  it('enforces duration, format and ownership', async () => {
    expect((await call('/v1/media', { method: 'POST', token: sofia, body: { dataBase64: wav(), mime: 'audio/wav', purpose: 'audio' } })).status).toBe(400);
    expect((await call('/v1/media', { method: 'POST', token: sofia, body: { dataBase64: wav(), mime: 'audio/wav', purpose: 'audio', durationMs: 9000 } })).status).toBe(400);
    expect((await call('/v1/media', { method: 'POST', token: sofia, body: { dataBase64: PNG, mime: 'audio/wav', purpose: 'audio', durationMs: 500 } })).status).toBe(400);
    const up = await call('/v1/media', { method: 'POST', token: mati, body: { dataBase64: wav(), mime: 'audio/wav', purpose: 'audio', durationMs: 500 } });
    const r = await call(`/v1/rooms/${roomId}/messages`, { method: 'POST', token: sofia, body: { kind: 'sticker', sticker: 'pandi:feliz', audioMediaId: up.body.id } });
    expect(r.status).toBe(404);
  });
  it('respects canVoice for recorded clips', async () => {
    await call(`/v1/parent/children/${sofiaId}/settings`, { method: 'PUT', token: luis, body: { canVoice: false } });
    expect((await call('/v1/media', { method: 'POST', token: sofia, body: { dataBase64: wav(), mime: 'audio/wav', purpose: 'audio', durationMs: 500 } })).status).toBe(403);
    // built-in sounds are still fine
    expect((await call(`/v1/rooms/${roomId}/messages`, { method: 'POST', token: sofia, body: { kind: 'sticker', sticker: 'pandi:feliz', soundId: 'pop' } })).status).toBe(201);
    await call(`/v1/parent/children/${sofiaId}/settings`, { method: 'PUT', token: luis, body: { canVoice: true } });
  });
});

describe('custom stickers and packs', () => {
  let stickerId: string;
  let packId: string;

  it('creates a sticker into "Mis stickers" and sends it', async () => {
    expect((await call('/v1/media', { method: 'POST', token: sofia, body: { dataBase64: JPEG, mime: 'image/jpeg', purpose: 'sticker' } })).status).toBe(400);
    const up = await call('/v1/media', { method: 'POST', token: sofia, body: { dataBase64: PNG, mime: 'image/png', purpose: 'sticker', width: 512, height: 512 } });
    expect(up.status).toBe(201);
    const s = await call('/v1/stickers', { method: 'POST', token: sofia, body: { mediaId: up.body.id, text: '¡Bacán!' } });
    expect(s.status).toBe(201);
    stickerId = s.body.id;
    packId = s.body.packId;
    const lib = await call('/v1/stickers/packs', { token: sofia });
    expect(lib.body.items[0]).toMatchObject({ isDefault: true, name: 'Mis stickers', mine: true, stickerCount: 1 });
    const m = await call(`/v1/rooms/${roomId}/messages`, { method: 'POST', token: sofia, body: { kind: 'sticker', stickerId, soundId: 'tada' } });
    expect(m.status).toBe(201);
    expect(m.body.message.meta).toMatchObject({ stickerId, soundId: 'tada' });
    expect(m.body.message.meta.mediaUrl).toBeTruthy();
  });

  it('moderates sticker text', async () => {
    const up = await call('/v1/media', { method: 'POST', token: sofia, body: { dataBase64: PNG, mime: 'image/png', purpose: 'sticker' } });
    const r = await call('/v1/stickers', { method: 'POST', token: sofia, body: { mediaId: up.body.id, text: 'eres un weón' } });
    expect(r.status).toBe(422);
    expect(r.body.error.code).toBe('inappropriate');
  });

  it('does not let others send, delete or see my stickers/packs', async () => {
    expect((await call(`/v1/rooms/${roomId}/messages`, { method: 'POST', token: mati, body: { kind: 'sticker', stickerId } })).status).toBe(404);
    expect((await call(`/v1/stickers/${stickerId}`, { method: 'DELETE', token: mati })).status).toBe(404);
    expect((await call(`/v1/stickers/packs/${packId}`, { token: jose })).status).toBe(404);
    expect((await call(`/v1/stickers/packs/${packId}`, { method: 'PATCH', token: mati, body: { name: 'mío' } })).status).toBe(404);
    expect((await call(`/v1/parent/children/${sofiaId}/stickers`, { token: pedro })).status).toBe(404);
  });

  it('saves a received sticker (long-press → Guardar sticker)', async () => {
    const pv = await call(`/v1/rooms/${roomId}/messages?limit=5`, { token: mati });
    const msg = pv.body.items.reverse().find((x: { meta?: { stickerId?: string } }) => x.meta?.stickerId === stickerId);
    const saved = await call('/v1/stickers/save', { method: 'POST', token: mati, body: { messageId: msg.id } });
    expect(saved.status).toBe(201);
    const again = await call('/v1/stickers/save', { method: 'POST', token: mati, body: { messageId: msg.id } });
    expect(again.status).toBe(200);
    expect(again.body.id).toBe(saved.body.id);
    expect((await call('/v1/stickers/save', { method: 'POST', token: jose, body: { messageId: msg.id } })).status).toBe(404);
    // mati can now send his copy
    expect((await call(`/v1/rooms/${roomId}/messages`, { method: 'POST', token: mati, body: { kind: 'sticker', stickerId: saved.body.id } })).status).toBe(201);
  });

  it('shares a pack in a chat and a friend adds it', async () => {
    const share = await call(`/v1/rooms/${roomId}/messages`, { method: 'POST', token: sofia, body: { kind: 'sticker', stickerPackId: packId } });
    expect(share.status).toBe(201);
    expect(share.body.message.meta.stickerPackId).toBe(packId);
    const seen = await call(`/v1/stickers/packs/${packId}`, { token: mati });
    expect(seen.status).toBe(200);
    expect(seen.body).toMatchObject({ mine: false, saved: false, stickerCount: 1 });
    const save = await call(`/v1/stickers/packs/${packId}/save`, { method: 'POST', token: mati });
    expect(save.body.saved).toBe(true);
    const lib = await call('/v1/stickers/packs', { token: mati });
    expect(lib.body.items.some((p: { id: string }) => p.id === packId)).toBe(true);
    expect((await call(`/v1/rooms/${roomId}/messages`, { method: 'POST', token: mati, body: { kind: 'sticker', stickerId } })).status).toBe(201);
    // jose isn't in that room → cannot save it
    expect((await call(`/v1/stickers/packs/${packId}/save`, { method: 'POST', token: jose })).status).toBe(404);
    // removing from library
    expect((await call(`/v1/stickers/packs/${packId}`, { method: 'DELETE', token: mati })).status).toBe(200);
  });

  it('favorites built-in and custom stickers', async () => {
    expect((await call('/v1/stickers/favorites', { method: 'PUT', token: sofia, body: { ref: 'pandi:feliz', favorite: true } })).status).toBe(200);
    expect((await call('/v1/stickers/favorites', { method: 'PUT', token: sofia, body: { ref: stickerId, favorite: true } })).status).toBe(200);
    expect((await call('/v1/stickers/favorites', { method: 'PUT', token: jose, body: { ref: stickerId, favorite: true } })).status).toBe(404);
    expect((await call('/v1/stickers/favorites', { method: 'PUT', token: sofia, body: { ref: 'x y', favorite: true } })).status).toBe(400);
    const favs = await call('/v1/stickers/favorites?pageSize=10', { token: sofia });
    expect(favs.body.total).toBe(2);
    expect(favs.body.items.find((f: { ref: string }) => f.ref === stickerId).sticker.imageUrl).toBeTruthy();
    await call('/v1/stickers/favorites', { method: 'PUT', token: sofia, body: { ref: 'pandi:feliz', favorite: false } });
    expect((await call('/v1/stickers/favorites', { token: sofia })).body.total).toBe(1);
  });

  it('parents see their child stickers', async () => {
    const r = await call(`/v1/parent/children/${sofiaId}/stickers?pageSize=10`, { token: luis });
    expect(r.status).toBe(200);
    expect(r.body.total).toBeGreaterThanOrEqual(1);
    expect(r.body.items[0].imageUrl).toBeTruthy();
  });

  it('respects canImages for custom stickers', async () => {
    await call(`/v1/parent/children/${sofiaId}/settings`, { method: 'PUT', token: luis, body: { canImages: false } });
    expect((await call('/v1/media', { method: 'POST', token: sofia, body: { dataBase64: PNG, mime: 'image/png', purpose: 'sticker' } })).status).toBe(403);
    expect((await call(`/v1/rooms/${roomId}/messages`, { method: 'POST', token: sofia, body: { kind: 'sticker', stickerId } })).status).toBe(403);
    // built-in stickers still work
    expect((await call(`/v1/rooms/${roomId}/messages`, { method: 'POST', token: sofia, body: { kind: 'sticker', sticker: 'animales:gato' } })).status).toBe(201);
    await call(`/v1/parent/children/${sofiaId}/settings`, { method: 'PUT', token: luis, body: { canImages: true } });
  });

  it('owner deletes a pack', async () => {
    const p = await call('/v1/stickers/packs', { method: 'POST', token: sofia, body: { name: 'Mis gatos', emoji: '🐱' } });
    expect(p.status).toBe(201);
    expect((await call(`/v1/stickers/packs/${p.body.id}`, { method: 'DELETE', token: sofia })).status).toBe(200);
    expect((await call(`/v1/stickers/packs/${p.body.id}`, { token: sofia })).status).toBe(404);
  });
});
