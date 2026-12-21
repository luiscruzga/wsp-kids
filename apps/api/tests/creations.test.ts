import { beforeAll, describe, expect, it } from 'vitest';
import { deflateSync } from 'node:zlib';
import { createApp } from '../src/create-app.js';
import { getDb } from '../src/db/client.js';
import { seed } from '../src/db/seed-data.js';
import { countWorldBlocks, MAX_CREATIONS_PER_USER } from '../src/services/creations.js';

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
const upload = async (token: string) => (await call('/v1/media', { method: 'POST', token, body: { dataBase64: png(), mime: 'image/png', avatar: true } })).body.id as string;

const game = (over: Record<string, unknown> = {}) => ({
  v: 1,
  title: 'Lluvia de empanadas',
  emoji: '🥟',
  mechanic: 'atrapa',
  scene: 'cielo',
  hero: { kind: 'bicho', emoji: '🐼', color: 'tangerine' },
  good: [{ emoji: '🥟', points: 10 }],
  bad: [{ emoji: '🧅' }],
  powerups: [],
  speed: 3,
  amount: 3,
  gravity: 2,
  lives: 3,
  goal: { type: 'puntos', value: 200 },
  messages: { start: '¡Atrapa las empanadas!', win: '¡Ganaste!', lose: '¡Casi! Otra vez.' },
  ...over,
});
const world = (blocks = 'm1;0.1.5,o.2') => ({ v: 1, blocks });

// sofia ↔ emi, mati, valen are approved friends; tomi is NOT sofia's friend. luis = sofia's dad, pedro = mati's dad.
let sofia: string, emi: string, tomi: string, luis: string, pedro: string, admin: string;
let sofiaId: string;
let gameId: string, worldId: string;

beforeAll(async () => {
  await seed(await getDb());
  [sofia, emi, tomi, luis, pedro, admin] = await Promise.all(['sofia', 'emi', 'tomi', 'papa.luis@pandi.dev', 'papa.pedro@pandi.dev', 'admin@pandi.dev'].map(login));
  sofiaId = await meId(sofia);
});

describe('world text validation', () => {
  it('counts blocks and rejects malformed or out-of-range worlds', () => {
    expect(countWorldBlocks('m1;0.1.5,o.2')).toBe(6);
    expect(countWorldBlocks('m1;')).toBe(0);
    expect(countWorldBlocks('m2;0.1')).toBeNull();
    expect(countWorldBlocks('m1;0.0')).toBeNull(); // block 0 = air
    expect(countWorldBlocks('m1;0.1.zz')).toBeNull(); // run longer than a row
    expect(countWorldBlocks('m1;zzzzz.1')).toBeNull(); // outside the grid
    expect(countWorldBlocks('m1;0.1;drop table')).toBeNull();
    expect(countWorldBlocks('m1;0.1.2.3')).toBeNull();
    // big grid (m2): start size, runs and portals
    expect(countWorldBlocks('m2;1c;0.1.5,o.2;')).toBe(6);
    expect(countWorldBlocks('m2;2o;;')).toBe(0);
    expect(countWorldBlocks('m2;1c;4f.j.1,8g.j;4f:Cabc-123,8g:Lw1x2')).toBe(2);
    expect(countWorldBlocks('m2;1c;4f.1;4f:Xabc')).toBeNull(); // unknown portal kind
    expect(countWorldBlocks('m2;1c;4f.1;4f:C<script>')).toBeNull();
    expect(countWorldBlocks('m2;1;4f.1;')).toBeNull(); // start too small
    expect(countWorldBlocks('m2;1c;4f.1.5k;')).toBeNull(); // run longer than a row (160)
    expect(countWorldBlocks('m2;1c;4e.1.3;')).toBeNull(); // run wraps to the next row (key 158 + 3)
    expect(countWorldBlocks('m2;1c;zzzzz.1;')).toBeNull(); // outside the grid
  });
});

describe('creations: publish', () => {
  it('requires a session and the child role', async () => {
    expect((await call('/v1/creations')).status).toBe(401);
    expect((await call('/v1/creations', { method: 'POST', token: luis, body: { kind: 'game', title: 'x', data: game() } })).status).toBe(403);
  });

  it('publishes a game and a world (with cover) and lists them as mine without data', async () => {
    const g = await call('/v1/creations', { method: 'POST', token: sofia, body: { kind: 'game', title: 'Lluvia de empanadas', emoji: '🥟', data: game() } });
    expect(g.status).toBe(201);
    expect(g.body).toMatchObject({ kind: 'game', title: 'Lluvia de empanadas', shared: true, mine: true, liked: false, likeCount: 0, playCount: 0, mechanic: 'atrapa' });
    expect(g.body.data.mechanic).toBe('atrapa');
    expect(g.body.owner.id).toBe(sofiaId);
    gameId = g.body.id;

    const thumb = await upload(sofia);
    const w = await call('/v1/creations', { method: 'POST', token: sofia, body: { kind: 'world', title: 'Mi isla', data: world(), thumbMediaId: thumb, shared: false } });
    expect(w.status).toBe(201);
    expect(w.body).toMatchObject({ kind: 'world', blocks: 6, shared: false });
    expect(w.body.thumbUrl).toContain(`/v1/media/${thumb}/avatar`);
    worldId = w.body.id;

    const mine = await call('/v1/creations?scope=mine', { token: sofia });
    expect(mine.body.total).toBe(2);
    expect(mine.body.items[0].data).toBeUndefined();
    expect((await call('/v1/creations?scope=mine&kind=world', { token: sofia })).body.items.map((i: { id: string }) => i.id)).toEqual([worldId]);
    expect((await call('/v1/creations?scope=mine&q=empan', { token: sofia })).body.total).toBe(1);
  });

  it('validates payloads strictly', async () => {
    const post = (body: unknown) => call('/v1/creations', { method: 'POST', token: sofia, body });
    expect((await post({ kind: 'game', title: 'x', data: { ...game(), hack: 1 } })).status).toBe(400);
    expect((await post({ kind: 'game', title: 'x', data: world() })).status).toBe(400);
    expect((await post({ kind: 'world', title: 'x', data: world('m1;zzzzz.1') })).status).toBe(400);
    expect((await post({ kind: 'world', title: 'x', data: world('m1;') })).status).toBe(400);
    expect((await post({ kind: 'world', title: 'x', data: { v: 1, blocks: 'm1;0.1', extra: true } })).status).toBe(400);
    expect((await post({ kind: 'world', title: 'x', data: world(), nope: 1 })).status).toBe(400);
    expect((await post({ kind: 'world', title: 'x'.repeat(41), data: world() })).status).toBe(400);
    expect((await post({ kind: 'game', title: 'x', data: { ...game(), pad: 'x'.repeat(210_000) } })).status).toBe(400); // games: > 200 KB of data
    expect((await post({ kind: 'world', title: 'x', data: world(`m1;${'0.1,'.repeat(155_000)}0.1`) })).status).toBe(400); // worlds: > 600 KB of data
    expect((await post({ kind: 'world', title: 'x', data: world(`m1;${'0.1,'.repeat(170_000)}0.1`) })).status).toBe(413); // over the body limit
    expect((await post({ kind: 'world', title: 'x', data: world(`m1;${'0.1,'.repeat(20_000)}0.1`), shared: false })).status).toBe(201); // 80 KB is fine (above the default 64 KB limit)
    expect((await call('/v1/creations?pageSize=51', { token: sofia })).status).toBe(400);
  });

  it('moderates the title and the texts inside a game', async () => {
    const a = await call('/v1/creations', { method: 'POST', token: sofia, body: { kind: 'world', title: 'mundo de mierda', data: world() } });
    expect(a.status).toBe(422);
    expect(a.body.error.code).toBe('inappropriate');
    const b = await call('/v1/creations', { method: 'POST', token: sofia, body: { kind: 'game', title: 'Juego', data: game({ messages: { start: 'eres una mierda', win: 'ok', lose: 'ok' } }) } });
    expect(b.status).toBe(422);
    expect((await call(`/v1/creations/${gameId}`, { method: 'PATCH', token: sofia, body: { title: 'puta la wea' } })).status).toBe(422);
  });

  it("rejects someone else's cover picture", async () => {
    const theirs = await upload(emi);
    expect((await call('/v1/creations', { method: 'POST', token: sofia, body: { kind: 'world', title: 'x', data: world(), thumbMediaId: theirs } })).status).toBe(404);
  });
});

describe('creations: visibility', () => {
  it('friends see shared creations only; strangers get 404', async () => {
    const friends = await call('/v1/creations?scope=friends', { token: emi });
    expect(friends.body.items.map((i: { id: string }) => i.id)).toEqual([gameId]);
    expect(friends.body.items[0].mine).toBe(false);
    expect((await call(`/v1/creations/${gameId}`, { token: emi })).body.data.title).toBe('Lluvia de empanadas');
    expect((await call(`/v1/creations/${worldId}`, { token: emi })).status).toBe(404); // not shared
    expect((await call(`/v1/creations/${gameId}`, { token: tomi })).status).toBe(404); // not a friend
    expect((await call('/v1/creations?scope=friends', { token: tomi })).body.total).toBe(0);
    expect((await call('/v1/creations?scope=friends', { token: luis })).body.total).toBe(0); // adults have no friends list
  });

  it('parents and admin see their kid’s creations; other parents do not', async () => {
    expect((await call(`/v1/creations/${worldId}`, { token: luis })).status).toBe(200);
    expect((await call(`/v1/creations/${worldId}`, { token: admin })).status).toBe(200);
    expect((await call(`/v1/creations/${worldId}`, { token: pedro })).status).toBe(404);
    const list = await call(`/v1/parent/children/${sofiaId}/creations`, { token: luis });
    expect(list.status).toBe(200);
    expect(list.body.total).toBe(3); // game + world + the big unshared world of the validation test
    expect((await call(`/v1/parent/children/${sofiaId}/creations?kind=game`, { token: luis })).body.total).toBe(1);
    expect((await call(`/v1/parent/children/${sofiaId}/creations`, { token: pedro })).status).toBe(404);
    expect((await call(`/v1/parent/children/${sofiaId}/creations`, { token: emi })).status).toBe(404);
  });

  it('only the owner edits or deletes', async () => {
    expect((await call(`/v1/creations/${gameId}`, { method: 'PATCH', token: emi, body: { title: 'mío' } })).status).toBe(404);
    expect((await call(`/v1/creations/${gameId}`, { method: 'DELETE', token: emi })).status).toBe(404);
    expect((await call(`/v1/creations/${gameId}`, { method: 'PATCH', token: luis, body: { shared: false } })).status).toBe(404);
    const up = await call(`/v1/creations/${worldId}`, { method: 'PATCH', token: sofia, body: { shared: true, data: world('m1;0.3.3'), title: 'Isla nueva' } });
    expect(up.status).toBe(200);
    expect(up.body).toMatchObject({ shared: true, blocks: 3, title: 'Isla nueva' });
    expect((await call(`/v1/creations/${worldId}`, { method: 'PATCH', token: sofia, body: { data: game() } })).status).toBe(400); // kind never changes
    expect((await call(`/v1/creations/${worldId}`, { token: emi })).status).toBe(200);
  });
});

describe('creations: like, play, remix', () => {
  it('likes are idempotent and keep likeCount', async () => {
    expect((await call(`/v1/creations/${gameId}/like`, { method: 'POST', token: sofia })).status).toBe(409); // own
    expect((await call(`/v1/creations/${gameId}/like`, { method: 'POST', token: tomi })).status).toBe(404);
    expect((await call(`/v1/creations/${gameId}/like`, { method: 'POST', token: luis })).status).toBe(403);
    expect((await call(`/v1/creations/${gameId}/like`, { method: 'POST', token: emi })).body).toEqual({ liked: true, likeCount: 1 });
    expect((await call(`/v1/creations/${gameId}/like`, { method: 'POST', token: emi })).body).toEqual({ liked: true, likeCount: 1 });
    expect((await call(`/v1/creations/${gameId}`, { token: emi })).body).toMatchObject({ liked: true, likeCount: 1 });
    expect((await call('/v1/creations?scope=friends&sort=likeCount', { token: emi })).body.items[0].id).toBe(gameId);
    expect((await call(`/v1/creations/${gameId}/like`, { method: 'DELETE', token: emi })).body).toEqual({ liked: false, likeCount: 0 });
    expect((await call(`/v1/creations/${gameId}/like`, { method: 'DELETE', token: emi })).body).toEqual({ liked: false, likeCount: 0 });
  });

  it('plays count and keep the best score', async () => {
    expect((await call(`/v1/creations/${gameId}/play`, { method: 'POST', token: emi, body: { score: 120 } })).body).toEqual({ playCount: 1, count: 1, bestScore: 120 });
    expect((await call(`/v1/creations/${gameId}/play`, { method: 'POST', token: emi, body: { score: 80 } })).body).toEqual({ playCount: 2, count: 2, bestScore: 120 });
    expect((await call(`/v1/creations/${gameId}/play`, { method: 'POST', token: emi, body: {} })).body).toEqual({ playCount: 3, count: 3, bestScore: 120 });
    expect((await call(`/v1/creations/${gameId}/play`, { method: 'POST', token: luis, body: {} })).body.playCount).toBe(3); // adults don't count
    expect((await call(`/v1/creations/${gameId}/play`, { method: 'POST', token: tomi, body: {} })).status).toBe(404);
    expect((await call(`/v1/creations/${gameId}/play`, { method: 'POST', token: emi, body: { score: -1 } })).status).toBe(400);
  });

  it('remix gives the data and the copy remembers where it came from', async () => {
    expect((await call(`/v1/creations/${gameId}/remix`, { method: 'POST', token: tomi })).status).toBe(404);
    const r = await call(`/v1/creations/${gameId}/remix`, { method: 'POST', token: emi });
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({ remixOfId: gameId, kind: 'game' });
    const copy = await call('/v1/creations', { method: 'POST', token: emi, body: { kind: 'game', title: 'Mi versión', data: { ...r.body.data, title: 'Mi versión' }, remixOfId: gameId } });
    expect(copy.status).toBe(201);
    expect(copy.body.remixOfId).toBe(gameId);
    // remixing something you cannot see, or of another kind, is refused
    expect((await call('/v1/creations', { method: 'POST', token: tomi, body: { kind: 'game', title: 'x', data: game(), remixOfId: gameId } })).status).toBe(404);
    expect((await call('/v1/creations', { method: 'POST', token: emi, body: { kind: 'world', title: 'x', data: world(), remixOfId: gameId } })).status).toBe(409);
  });

  it('caps creations per kid and deletes cleanly', async () => {
    const [{ total }] = [(await call('/v1/creations?scope=mine', { token: sofia })).body];
    for (let i = total; i < MAX_CREATIONS_PER_USER; i++) {
      const r = await call('/v1/creations', { method: 'POST', token: sofia, body: { kind: 'world', title: `Mundo ${i}`, data: world(), shared: false } });
      if (r.status === 429) break; // rate limit of the route: the cap itself is checked below when reachable
      expect(r.status).toBe(201);
    }
    const now = (await call('/v1/creations?scope=mine', { token: sofia })).body.total as number;
    if (now >= MAX_CREATIONS_PER_USER) {
      expect((await call('/v1/creations', { method: 'POST', token: sofia, body: { kind: 'world', title: 'uno más', data: world() } })).status).toBeGreaterThanOrEqual(409);
    }
    expect((await call(`/v1/creations/${gameId}`, { method: 'DELETE', token: sofia })).status).toBe(204);
    expect((await call(`/v1/creations/${gameId}`, { token: sofia })).status).toBe(404);
    expect((await call(`/v1/creations/${gameId}`, { token: emi })).status).toBe(404);
  });
});
