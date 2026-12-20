import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { createApp } from '../src/create-app.js';
import { getDb } from '../src/db/client.js';
import { media, messages } from '../src/db/schema.js';
import { seed } from '../src/db/seed-data.js';
import { isAllowedImageUrl } from '../src/lib/image-url.js';
import {
  cleanRobloxName,
  isAppStoreKidSafe,
  isRobloxKidSafe,
  isSteamKidSafe,
  setGameSourceFetch,
  steamRating,
} from '../src/services/game-sources.js';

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

// ───────── fixtures (no network) ─────────
const STEAM: Record<string, unknown> = {
  '111': { type: 'game', name: 'Kitty Farm', required_age: 0, content_descriptors: { ids: [] }, ratings: { pegi: { rating: '7' } }, header_image: 'https://shared.akamai.steamstatic.com/111/header.jpg', short_description: 'Granja de gatitos.', genres: [{ description: 'Casual' }] },
  '666': { type: 'game', name: 'Blood Night', required_age: '18', content_descriptors: { ids: [2, 5] }, ratings: { pegi: { rating: '18' } }, header_image: 'https://shared.akamai.steamstatic.com/666/header.jpg' },
};
function fakeFetch(url: string, init?: RequestInit): Promise<Response> {
  const json = (v: unknown) => Promise.resolve(new Response(JSON.stringify(v), { status: 200 }));
  const u = new URL(url);
  if (u.hostname === 'store.steampowered.com' && u.pathname === '/api/storesearch/') return json({ items: [{ id: 111, type: 'app', name: 'Kitty Farm' }, { id: 666, type: 'app', name: 'Blood Night' }] });
  if (u.hostname === 'store.steampowered.com' && u.pathname === '/api/appdetails') {
    const id = u.searchParams.get('appids')!;
    return json({ [id]: STEAM[id] ? { success: true, data: STEAM[id] } : { success: false } });
  }
  if (u.pathname.includes('omni-search'))
    return json({
      searchResults: [
        { contentGroupType: 'Game', contents: [{ universeId: 1, rootPlaceId: 10, name: '[NEW] Kitty Obby 🐱', contentMaturity: 'minimal', minimumAge: 0, playerCount: 50 }] },
        { contentGroupType: 'Game', contents: [{ universeId: 2, rootPlaceId: 20, name: 'Kitty Shooter', contentMaturity: 'moderate', minimumAge: 13 }] },
      ],
    });
  if (u.hostname === 'thumbnails.roblox.com') return json({ data: [{ targetId: 1, state: 'Completed', imageUrl: 'https://tr.rbxcdn.com/1/512/512/Image/Png' }] });
  if (u.hostname === 'games.roblox.com') {
    const id = Number(u.searchParams.get('universeIds'));
    return json({ data: [{ id, rootPlaceId: id * 10, name: id === 2 ? 'Kitty Shooter' : 'Kitty Obby', genre_l1: 'Obby & Platformer' }] });
  }
  if (u.pathname.includes('get-age-recommendation')) {
    const id = JSON.parse(String(init?.body)).universeId;
    return json({ ageRecommendationDetails: { summary: { ageRecommendation: { contentMaturity: id === '2' ? 'moderate' : 'minimal', minimumAge: id === '2' ? 13 : 0 } } } });
  }
  if (u.hostname === 'itunes.apple.com')
    return json({
      results: [
        { trackId: 5, trackName: 'Kitty Run', genres: ['Juegos', 'Acción'], primaryGenreName: 'Games', trackContentRating: '4+', artworkUrl512: 'https://is1-ssl.mzstatic.com/5.png', trackViewUrl: 'https://apps.apple.com/cl/app/kitty/id5?uo=4' },
        { trackId: 6, trackName: 'Kitty Casino', genres: ['Juegos'], primaryGenreName: 'Games', trackContentRating: '17+' },
      ],
    });
  return Promise.resolve(new Response('not found', { status: 404 }));
}

let kid: string;
let parent: string;
beforeAll(async () => {
  await seed(await getDb());
  setGameSourceFetch(fakeFetch);
  kid = await login('sofia');
  parent = await login('papa.luis@pandi.dev');
  const kidId = (await call('/v1/me', { token: kid })).body.id;
  await call(`/v1/parent/children/${kidId}/settings`, { method: 'PUT', token: parent, body: { quietHoursEnabled: false, dailyLimitMinutes: 0, canImages: true } });
});
afterAll(() => setGameSourceFetch(null));

describe('kid-safety filters (pure)', () => {
  it('roblox: minimal/mild/unknown only, minimumAge ≤ 13', () => {
    expect(isRobloxKidSafe({ contentMaturity: 'minimal', minimumAge: 0 })).toBe(true);
    expect(isRobloxKidSafe({ contentMaturity: 'mild', minimumAge: 9 })).toBe(true);
    expect(isRobloxKidSafe({})).toBe(true);
    expect(isRobloxKidSafe({ contentMaturity: 'moderate' })).toBe(false);
    expect(isRobloxKidSafe({ contentMaturity: 'restricted' })).toBe(false);
    expect(isRobloxKidSafe({ contentMaturity: 'minimal', minimumAge: 17 })).toBe(false);
    expect(cleanRobloxName('[DAY 20 🎁] Adopt Me!')).toBe('Adopt Me!');
  });
  it('steam: type, required_age, descriptors and ratings', () => {
    const ok = { type: 'game', required_age: 0, content_descriptors: { ids: [] }, ratings: { pegi: { rating: '7' } } };
    expect(isSteamKidSafe(ok)).toBe(true);
    expect(isSteamKidSafe({ ...ok, type: 'dlc' })).toBe(false);
    expect(isSteamKidSafe({ ...ok, required_age: '18' })).toBe(false);
    expect(isSteamKidSafe({ ...ok, content_descriptors: { ids: [2] } })).toBe(false);
    expect(isSteamKidSafe({ ...ok, ratings: { esrb: { rating: 'm' } } })).toBe(false);
    expect(isSteamKidSafe({ ...ok, ratings: { pegi: { rating: '16' } } })).toBe(false);
    expect(isSteamKidSafe({ ...ok, ratings: { usk: { rating: '16' } } })).toBe(false);
    // Steam's auto-generated German rating only counts without official boards
    expect(isSteamKidSafe({ ...ok, ratings: { pegi: { rating: '3' }, steam_germany: { rating: '16' } } })).toBe(true);
    expect(isSteamKidSafe({ ...ok, ratings: { steam_germany: { rating: '16' } } })).toBe(false);
    expect(steamRating({ ratings: { esrb: { rating: 'e10' } } })).toEqual({ contentRating: 'ESRB E10+', minAge: 10 });
  });
  it('app store: games with 4+/9+/12+', () => {
    const a = { trackId: 1, trackName: 'x', genres: ['Juegos'], trackContentRating: '9+' };
    expect(isAppStoreKidSafe(a)).toBe(true);
    expect(isAppStoreKidSafe({ ...a, trackContentRating: '17+' })).toBe(false);
    expect(isAppStoreKidSafe({ ...a, genres: ['Educación'], primaryGenreName: 'Education' })).toBe(false);
  });
});

describe('image URL allowlist', () => {
  it('accepts store CDNs, giphy, noto and dicebear; rejects the rest', () => {
    for (const u of [
      'https://tr.rbxcdn.com/abc/512/512/Image/Png',
      'https://shared.akamai.steamstatic.com/x/header.jpg',
      'https://is1-ssl.mzstatic.com/image/x.png',
      'https://fonts.gstatic.com/s/e/notoemoji/latest/1f602/512.gif',
      'https://media2.giphy.com/media/x/200w.gif',
      'https://i.giphy.com/x.gif',
      'https://api.dicebear.com/9.x/adventurer/png?seed=a',
    ])
      expect(isAllowedImageUrl(u), u).toBe(true);
    for (const u of ['http://tr.rbxcdn.com/x.png', 'https://evil.com/x.png', 'https://rbxcdn.com.evil.com/x.png', 'javascript:alert(1)', 'https://user:pw@tr.rbxcdn.com/x'])
      expect(isAllowedImageUrl(u), u).toBe(false);
    expect(isAllowedImageUrl('http://localhost:4000/v1/media/abc/avatar', 'http://localhost:4000')).toBe(true);
  });
});

describe('games API', () => {
  it('search merges catalog + kid-safe external results, per-source status', async () => {
    const r = await call('/v1/games/search?q=kitty&limit=12', { token: kid });
    expect(r.status).toBe(200);
    expect(r.body.sources).toEqual({ pandi: 'ok', roblox: 'ok', steam: 'ok', appstore: 'ok' });
    const names = r.body.items.map((i: { name: string }) => i.name);
    expect(names).toEqual(['Kitty Obby', 'Kitty Farm', 'Kitty Run']); // interleaved roblox, steam, appstore; unsafe dropped
    expect(r.body.items[0]).toMatchObject({ id: 'ext:roblox:1', inCatalog: false, source: 'roblox', externalId: '1', thumbnailUrl: 'https://tr.rbxcdn.com/1/512/512/Image/Png', playerCount: 50 });
    const cat = await call('/v1/games/search?q=adopt&source=pandi', { token: kid });
    expect(cat.body.items[0]).toMatchObject({ inCatalog: true, name: 'Adopt Me!' });
    expect(cat.body.sources.roblox).toBe('skipped');
  });
  it('search with a bad word returns nothing', async () => {
    const r = await call(`/v1/games/search?q=${encodeURIComponent('juegos de mierda')}`, { token: kid });
    expect(r.body.items).toEqual([]);
  });
  it('trending (pandi) returns GameResult items', async () => {
    const r = await call('/v1/games/trending?source=pandi&limit=5', { token: kid });
    expect(r.body.items).toHaveLength(5);
    expect(r.body.items[0]).toHaveProperty('inCatalog', true);
  });
  it('import re-fetches, rejects unsafe games and is idempotent', async () => {
    const bad = await call('/v1/games/import', { method: 'POST', token: kid, body: { source: 'steam', externalId: '666' } });
    expect(bad.status).toBe(422);
    expect(bad.body.error.code).toBe('not_kid_safe');
    expect((await call('/v1/games/import', { method: 'POST', token: kid, body: { source: 'roblox', externalId: '2' } })).body.error.code).toBe('not_kid_safe');
    const ok = await call('/v1/games/import', { method: 'POST', token: kid, body: { source: 'steam', externalId: '111' } });
    expect(ok.status).toBe(201);
    expect(ok.body).toMatchObject({ name: 'Kitty Farm', source: 'steam', externalId: '111', platform: 'pc', contentRating: 'PEGI 7', url: 'https://store.steampowered.com/app/111' });
    const again = await call('/v1/games/import', { method: 'POST', token: kid, body: { source: 'steam', externalId: '111' } });
    expect(again.status).toBe(200);
    expect(again.body.id).toBe(ok.body.id);
    expect((await call('/v1/games/import', { method: 'POST', token: kid, body: { source: 'steam', externalId: '999' } })).status).toBe(404);
  });
  it('manual add: moderation, image allowlist and own media only', async () => {
    const bad = await call('/v1/games', { method: 'POST', token: kid, body: { name: 'Mierda world', platform: 'pc' } });
    expect(bad.status).toBe(422);
    expect(bad.body.error.code).toBe('inappropriate');
    expect((await call('/v1/games', { method: 'POST', token: kid, body: { name: 'Mi juego', platform: 'pc', thumbnailUrl: 'https://evil.com/x.png' } })).status).toBe(400);
    const ok = await call('/v1/games', { method: 'POST', token: kid, body: { name: 'Juego del cole', platform: 'other', thumbnailUrl: 'https://media1.giphy.com/media/x/200w.gif' } });
    expect(ok.status).toBe(201);
    expect(ok.body.source).toBe('manual');
    expect((await call('/v1/games', { method: 'POST', token: kid, body: { name: 'Otro juego', platform: 'pc', mediaId: '00000000-0000-4000-8000-000000000000' } })).status).toBe(404);
  });
  it('lists by source', async () => {
    const r = await call('/v1/games?source=steam&pageSize=50', { token: kid });
    expect(r.status).toBe(200);
    expect(r.body.items.length).toBeGreaterThan(0);
    expect(r.body.items.every((g: { source: string }) => g.source === 'steam')).toBe(true);
  });
  it('gifs: disabled without GIPHY_API_KEY', async () => {
    expect((await call('/v1/gifs?q=gato', { token: kid })).body).toEqual({ enabled: false, items: [] });
  });
});

describe('rooms: icon + wallpaper', () => {
  let roomId: string;
  let directId: string;
  beforeAll(async () => {
    const rooms = (await call('/v1/rooms', { token: kid })).body.items;
    roomId = rooms.find((r: { name: string }) => r.name === 'Los Robloxeros').id;
    directId = rooms.find((r: { kind: string }) => r.kind === 'direct').id;
  });
  it('room icon must be on the allowlist', async () => {
    expect((await call(`/v1/rooms/${roomId}`, { method: 'PATCH', token: kid, body: { iconUrl: 'https://evil.com/x.gif' } })).status).toBe(400);
    const ok = await call(`/v1/rooms/${roomId}`, { method: 'PATCH', token: kid, body: { iconUrl: 'https://fonts.gstatic.com/s/e/notoemoji/latest/1f602/512.gif' } });
    expect(ok.body.iconUrl).toBe('https://fonts.gstatic.com/s/e/notoemoji/latest/1f602/512.gif');
    expect((await call(`/v1/rooms/${roomId}`, { method: 'PATCH', token: kid, body: { iconUrl: null } })).body.iconUrl).toBeNull();
  });
  it('room wallpaper: members only, system message, per-user override', async () => {
    const r = await call(`/v1/rooms/${roomId}/wallpaper`, { method: 'PUT', token: kid, body: { scope: 'room', wallpaper: { kind: 'animated', value: 'stars-night' } } });
    expect(r.status).toBe(200);
    expect(r.body.wallpaper).toEqual({ kind: 'animated', value: 'stars-night' });
    expect(r.body.myWallpaper).toBeNull();
    const db = await getDb();
    const sys = await db.select().from(messages).where(eq(messages.roomId, roomId));
    expect(sys.some((m) => m.kind === 'system' && m.body.includes('cambió el fondo de la sala'))).toBe(true);

    const me = await call(`/v1/rooms/${roomId}/wallpaper`, { method: 'PUT', token: kid, body: { scope: 'me', wallpaper: { kind: 'preset', value: 'pastel-1' } } });
    expect(me.body.myWallpaper).toEqual({ kind: 'preset', value: 'pastel-1' });
    expect(me.body.wallpaper).toEqual({ kind: 'animated', value: 'stars-night' });

    expect((await call(`/v1/rooms/${roomId}/wallpaper`, { method: 'PUT', token: kid, body: { scope: 'me', wallpaper: { kind: 'preset', value: 'Bad Id!' } } })).status).toBe(400);
    // jose is not a member
    const jose = await login('jose');
    expect((await call(`/v1/rooms/${roomId}/wallpaper`, { method: 'PUT', token: jose, body: { scope: 'me', wallpaper: null } })).status).toBe(404);
    // parents are not members either
    expect((await call(`/v1/rooms/${roomId}/wallpaper`, { method: 'PUT', token: parent, body: { scope: 'room', wallpaper: null } })).status).toBe(404);
  });
  it('photo wallpaper: canImages=false → 403, foreign media → 404', async () => {
    const db = await getDb();
    const me = (await call('/v1/me', { token: kid })).body;
    const jose = await login('jose');
    const joseId = (await call('/v1/me', { token: jose })).body.id;
    await db.insert(media).values([
      { id: 'mine-avatar', ownerId: me.id, kind: 'avatar', mime: 'image/png', size: 1, storage: 'db', data: Buffer.from([1]) },
      { id: 'jose-avatar', ownerId: joseId, kind: 'avatar', mime: 'image/png', size: 1, storage: 'db', data: Buffer.from([1]) },
    ]);
    const url = (id: string) => `http://localhost/v1/media/${id}/avatar`;
    const ok = await call(`/v1/rooms/${directId}/wallpaper`, { method: 'PUT', token: kid, body: { scope: 'me', wallpaper: { kind: 'photo', value: url('mine-avatar') } } });
    expect(ok.status).toBe(200);
    expect((await call(`/v1/rooms/${directId}/wallpaper`, { method: 'PUT', token: kid, body: { scope: 'room', wallpaper: { kind: 'photo', value: url('jose-avatar') } } })).status).toBe(404);
    expect((await call(`/v1/rooms/${directId}/wallpaper`, { method: 'PUT', token: kid, body: { scope: 'room', wallpaper: { kind: 'photo', value: 'https://evil.com/a.png' } } })).status).toBe(400);

    await call(`/v1/parent/children/${me.id}/settings`, { method: 'PUT', token: parent, body: { canImages: false } });
    const blocked = await call(`/v1/rooms/${directId}/wallpaper`, { method: 'PUT', token: kid, body: { scope: 'room', wallpaper: { kind: 'photo', value: url('mine-avatar') } } });
    expect(blocked.status).toBe(403);
    expect((await call(`/v1/rooms/${directId}/wallpaper`, { method: 'PUT', token: kid, body: { scope: 'room', wallpaper: { kind: 'preset', value: 'sky' } } })).status).toBe(200);
    await call(`/v1/parent/children/${me.id}/settings`, { method: 'PUT', token: parent, body: { canImages: true } });
  });
});

import { isTrendingSafe } from '../src/services/game-sources.js';
describe('trending is stricter than search', () => {
  it('drops 12+ and unrated store games', () => {
    const g = { name: 'Juego', genre: 'Aventura' };
    expect(isTrendingSafe({ ...g, source: 'appstore', minAge: 12, contentRating: '12+' })).toBe(false);
    expect(isTrendingSafe({ ...g, source: 'appstore', minAge: 9, contentRating: '9+' })).toBe(true);
    expect(isTrendingSafe({ ...g, source: 'steam', minAge: null, contentRating: null })).toBe(false);
    expect(isTrendingSafe({ ...g, source: 'steam', minAge: 0, contentRating: 'USK 0' })).toBe(false);
    expect(isTrendingSafe({ ...g, source: 'steam', minAge: 7, contentRating: 'PEGI 7' })).toBe(true);
    expect(isTrendingSafe({ name: 'Crypto Market Rivals', genre: 'Indie', source: 'steam', minAge: 3, contentRating: 'PEGI 3' })).toBe(false);
    expect(isTrendingSafe({ name: 'Siren: INVASION', genre: 'Survival', source: 'roblox', minAge: null, contentRating: 'Madurez mínima' })).toBe(false);
    expect(isTrendingSafe({ name: 'Grow a Garden', genre: 'Simulation', source: 'roblox', minAge: null, contentRating: 'Madurez leve' })).toBe(false);
    expect(isTrendingSafe({ name: 'Grow a Garden', genre: 'Simulation', source: 'roblox', minAge: null, contentRating: 'Madurez mínima' })).toBe(true);
    expect(isTrendingSafe({ name: 'WinDock', genre: 'Utilidades', source: 'steam', minAge: 3, contentRating: 'PEGI 3' })).toBe(false);
  });
});
