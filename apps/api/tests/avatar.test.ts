import { beforeAll, describe, expect, it } from 'vitest';
import { deflateSync } from 'node:zlib';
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
const login = async (identifier: string) => (await call('/v1/auth/mock/login', { method: 'POST', body: { identifier, password: 'pandi1234', quick: true } })).body.token as string;
const meId = async (token: string) => (await call('/v1/me', { token })).body.id as string;

/** Minimal valid RGBA PNG (w×h, solid color). */
function png(w = 4, h = 4) {
  const crcTable = Array.from({ length: 256 }, (_, n) => {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    return c >>> 0;
  });
  const crc = (b: Buffer) => {
    let c = 0xffffffff;
    for (const x of b) c = crcTable[(c ^ x) & 0xff]! ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  };
  const chunk = (type: string, data: Buffer) => {
    const len = Buffer.alloc(4);
    len.writeUInt32BE(data.length);
    const td = Buffer.concat([Buffer.from(type), data]);
    const c = Buffer.alloc(4);
    c.writeUInt32BE(crc(td));
    return Buffer.concat([len, td, c]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  const raw = Buffer.alloc((w * 4 + 1) * h, 0x80);
  for (let y = 0; y < h; y++) raw[y * (w * 4 + 1)] = 0;
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]).toString('base64');
}
const JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 0x10, 0x4a, 0x46, 0x49, 0x46, 0, 1, 1, 0, 0, 1, 0, 1, 0, 0]).toString('base64');

const upload = async (token: string, mime = 'image/png', data = png()) =>
  (await call('/v1/media', { method: 'POST', token, body: { dataBase64: data, mime, avatar: true } })).body.id as string;

const CONFIG = {
  v: 1,
  body: 'clasico',
  skinTone: '#F2C29B',
  eyes: 'happy',
  mouth: 'smile',
  cheeks: true,
  hair: { style: 'short', color: '#3B2A20' },
  top: { style: 'tee', color: '#FF6B3D', color2: '#FFC83D' },
  bottom: { style: 'pants', color: '#4DA8FF' },
  shoes: { style: 'sneakers', color: '#1E1B2E' },
  hat: { style: 'none', color: '#FFC83D' },
  glasses: { style: 'none', color: '#1E1B2E' },
  back: { style: 'wings', color: '#FF7AA8' },
};

let sofia: string, emi: string, tomi: string, jose: string, luis: string, andrea: string;
let sofiaId: string, emiId: string, joseId: string;
let robloxerosId: string;

beforeAll(async () => {
  await seed(await getDb());
  [sofia, emi, tomi, jose, luis, andrea] = await Promise.all(['sofia', 'emi', 'tomi', 'jose', 'papa.luis@pandi.dev', 'mama.andrea@pandi.dev'].map(login));
  [sofiaId, emiId, joseId] = await Promise.all([sofia, emi, jose].map(meId));
  const rooms = (await call('/v1/rooms', { token: sofia })).body.items as { id: string; name: string }[];
  robloxerosId = rooms.find((r) => r.name === 'Los Robloxeros')!.id;
  await call(`/v1/parent/children/${sofiaId}/settings`, { method: 'PUT', token: luis, body: { quietHoursEnabled: false, dailyLimitMinutes: 0 } });
});

describe('avatar 3D config', () => {
  it('starts empty, saves config + snapshot and updates avatarUrl', async () => {
    const empty = await call('/v1/avatar', { token: sofia });
    expect(empty.status).toBe(200);
    expect(empty.body.config).toBeNull();

    const snap = await upload(sofia);
    const r = await call('/v1/avatar', { method: 'PUT', token: sofia, body: { config: CONFIG, snapshotMediaId: snap } });
    expect(r.status).toBe(200);
    expect(r.body.config).toMatchObject({ body: 'clasico', back: { style: 'wings' } });
    expect(r.body.avatarUrl).toContain(`/v1/media/${snap}/avatar`);
    expect((await call('/v1/me', { token: sofia })).body.avatarUrl).toBe(r.body.avatarUrl);
  });

  it('validates the config strictly', async () => {
    expect((await call('/v1/avatar', { method: 'PUT', token: sofia, body: { config: { ...CONFIG, extra: 1 } } })).status).toBe(400);
    expect((await call('/v1/avatar', { method: 'PUT', token: sofia, body: { config: { ...CONFIG, skinTone: 'red' } } })).status).toBe(400);
    expect((await call('/v1/avatar', { method: 'PUT', token: sofia, body: { config: { ...CONFIG, eyes: '<script>' } } })).status).toBe(400);
  });

  it("rejects someone else's snapshot or an invisible skin (404)", async () => {
    const emiSnap = await upload(emi);
    expect((await call('/v1/avatar', { method: 'PUT', token: sofia, body: { config: CONFIG, snapshotMediaId: emiSnap } })).status).toBe(404);
    expect((await call('/v1/avatar', { method: 'PUT', token: sofia, body: { config: { ...CONFIG, skinId: '00000000-0000-4000-8000-000000000000' } } })).status).toBe(404);
  });

  it('friends, parents and self can see the avatar; strangers get 404', async () => {
    expect((await call(`/v1/users/${sofiaId}/avatar`, { token: emi })).body.config.body).toBe('clasico');
    expect((await call(`/v1/users/${sofiaId}/avatar`, { token: luis })).status).toBe(200);
    expect((await call(`/v1/users/${sofiaId}/avatar`, { token: jose })).status).toBe(404); // pending friendship
    expect((await call(`/v1/users/${sofiaId}/avatar`, { token: andrea })).status).toBe(404); // other family
  });
});

describe('skins', () => {
  let skinId: string;
  let privateSkinId: string;

  it('creates skins (PNG, own media, moderated name)', async () => {
    const r = await call('/v1/skins', { method: 'POST', token: sofia, body: { name: 'Dino verde', mediaId: await upload(sofia), source: 'paint', shared: true } });
    expect(r.status).toBe(201);
    expect(r.body).toMatchObject({ name: 'Dino verde', shared: true, mine: true, source: 'paint' });
    expect(r.body.textureUrl).toContain('/avatar');
    skinId = r.body.id;
    privateSkinId = (await call('/v1/skins', { method: 'POST', token: sofia, body: { name: 'Secreta', mediaId: await upload(sofia) } })).body.id;

    expect((await call('/v1/skins', { method: 'POST', token: sofia, body: { name: 'eres un weon', mediaId: await upload(sofia) } })).status).toBe(422);
    expect((await call('/v1/skins', { method: 'POST', token: sofia, body: { name: 'Ajena', mediaId: await upload(emi) } })).status).toBe(404);
    expect((await call('/v1/skins', { method: 'POST', token: sofia, body: { name: 'Jpg', mediaId: await upload(sofia, 'image/jpeg', JPEG) } })).status).toBe(400);
    expect((await call('/v1/skins', { method: 'POST', token: sofia, body: { name: 'X', mediaId: await upload(sofia), hack: true } })).status).toBe(400);
  });

  it('lists paginated by scope', async () => {
    const mine = await call('/v1/skins?scope=mine&pageSize=1', { token: sofia });
    expect(mine.body).toMatchObject({ page: 1, pageSize: 1, total: 2, totalPages: 2 });
    const friends = await call('/v1/skins?scope=friends', { token: emi });
    expect(friends.body.items.map((s: { id: string }) => s.id)).toEqual([skinId]); // only shared ones
    expect((await call('/v1/skins?scope=friends', { token: jose })).body.total).toBe(0);
    expect((await call('/v1/skins?pageSize=500', { token: emi })).status).toBe(400);
  });

  it('authorizes reads: friends see shared, strangers get 404', async () => {
    expect((await call(`/v1/skins/${skinId}`, { token: emi })).status).toBe(200);
    expect((await call(`/v1/skins/${privateSkinId}`, { token: emi })).status).toBe(404);
    expect((await call(`/v1/skins/${skinId}`, { token: jose })).status).toBe(404);
    expect((await call(`/v1/skins/${skinId}`, { token: tomi })).status).toBe(404); // in a room with Sofía but not a friend
    expect((await call(`/v1/skins/${skinId}`, { token: luis })).status).toBe(200); // parent
    expect((await call(`/v1/skins/${skinId}`, { token: andrea })).status).toBe(404);
  });

  it('only the owner edits or deletes', async () => {
    expect((await call(`/v1/skins/${skinId}`, { method: 'PATCH', token: emi, body: { name: 'Mía' } })).status).toBe(404);
    const r = await call(`/v1/skins/${skinId}`, { method: 'PATCH', token: sofia, body: { name: 'Dino feliz' } });
    expect(r.body.name).toBe('Dino feliz');
    expect((await call(`/v1/skins/${skinId}`, { method: 'PATCH', token: sofia, body: { name: 'weon' } })).status).toBe(422);
    expect((await call(`/v1/skins/${privateSkinId}`, { method: 'DELETE', token: emi })).status).toBe(404);
  });

  it('friends can save a shared skin and wear it', async () => {
    const r = await call(`/v1/skins/${skinId}/save`, { method: 'POST', token: emi });
    expect(r.body.saved).toBe(true);
    expect((await call('/v1/skins?scope=saved', { token: emi })).body.items[0].id).toBe(skinId);
    const put = await call('/v1/avatar', { method: 'PUT', token: emi, body: { config: { ...CONFIG, skinId } } });
    expect(put.status).toBe(200);
    expect(put.body.skin.id).toBe(skinId);
    expect((await call(`/v1/skins/${privateSkinId}/save`, { method: 'POST', token: emi })).status).toBe(404);
    expect((await call(`/v1/skins/${skinId}/save`, { method: 'POST', token: sofia })).status).toBe(409);
  });

  it('sends a skin card to a room; members (even non-friends) can then open it', async () => {
    const r = await call(`/v1/skins/${privateSkinId}/send`, { method: 'POST', token: sofia, body: { roomId: robloxerosId, clientId: 'c1' } });
    expect(r.status).toBe(201);
    expect(r.body.message).toMatchObject({ kind: 'skin', body: 'Secreta', meta: { skinId: privateSkinId, skinName: 'Secreta', clientId: 'c1' } });
    expect(r.body.message.meta.skinTextureUrl).toContain('/avatar');
    expect((await call(`/v1/skins/${privateSkinId}`, { token: tomi })).status).toBe(200);
    const msgs = await call(`/v1/rooms/${robloxerosId}/messages?limit=5`, { token: tomi });
    expect(msgs.body.items.some((m: { kind: string }) => m.kind === 'skin')).toBe(true);
    // not a member of that room → 404
    const joseRooms = (await call('/v1/rooms', { token: jose })).body.items as { id: string }[];
    expect(joseRooms.some((x) => x.id === robloxerosId)).toBe(false);
    expect((await call(`/v1/skins/${skinId}/send`, { method: 'POST', token: jose, body: { roomId: robloxerosId } })).status).toBe(404);
  });

  it('skin cards follow quiet hours like messages (423)', async () => {
    await call(`/v1/parent/children/${sofiaId}/settings`, { method: 'PUT', token: luis, body: { quietHoursEnabled: true, quietStart: '00:00', quietEnd: '23:59' } });
    const r = await call(`/v1/skins/${privateSkinId}/send`, { method: 'POST', token: sofia, body: { roomId: robloxerosId } });
    expect(r.status).toBe(423);
    await call(`/v1/parent/children/${sofiaId}/settings`, { method: 'PUT', token: luis, body: { quietHoursEnabled: false } });
  });

  it('image-based skins follow the image permission', async () => {
    const childSettings = await call(`/v1/parent/children/${sofiaId}/settings`, { method: 'PUT', token: luis, body: { canImages: false } });
    expect(childSettings.status).toBe(200);
    const r = await call('/v1/skins', { method: 'POST', token: sofia, body: { name: 'Mi dibujo', mediaId: await upload(sofia), source: 'image' } });
    expect(r.status).toBe(403);
    expect(r.body.error.code).toBe('disabled');
    await call(`/v1/parent/children/${sofiaId}/settings`, { method: 'PUT', token: luis, body: { canImages: true } });
    expect((await call('/v1/skins', { method: 'POST', token: sofia, body: { name: 'Mi dibujo', mediaId: await upload(sofia), source: 'image' } })).status).toBe(201);
  });

  it('parents see every skin of their child; other parents 404', async () => {
    const r = await call(`/v1/parent/children/${sofiaId}/skins?source=image`, { token: luis });
    expect(r.status).toBe(200);
    expect(r.body.items).toHaveLength(1);
    expect(r.body.items[0].name).toBe('Mi dibujo');
    expect((await call(`/v1/parent/children/${sofiaId}/skins`, { token: andrea })).status).toBe(404);
    expect((await call(`/v1/parent/children/${emiId}/skins`, { token: luis })).body.total).toBe(0);
  });

  it('deleting a skin removes it from saves and from the wearer config', async () => {
    expect((await call(`/v1/skins/${skinId}`, { method: 'DELETE', token: sofia })).status).toBe(204);
    expect((await call(`/v1/skins/${skinId}`, { token: emi })).status).toBe(404);
    expect((await call('/v1/skins?scope=saved', { token: emi })).body.total).toBe(0);
    // emi's config still references it, but the skin resolves to null
    expect((await call('/v1/avatar', { token: emi })).body.skin).toBeNull();
    expect(joseId).toBeTruthy();
  });
});
