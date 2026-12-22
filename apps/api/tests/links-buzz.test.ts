import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/create-app.js';
import { getDb } from '../src/db/client.js';
import { seed } from '../src/db/seed-data.js';
import { describe as describeLink, findUrl, setLinkFetcher, unfurl } from '../src/services/links.js';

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

/** Fake network: every URL the server asks for, and what it answers. */
const asked: string[] = [];
const json = (o: unknown) => new Response(JSON.stringify(o), { status: 200, headers: { 'content-type': 'application/json' } });

let parent: string;
let kid: string;
let kidId: string;
let roomId: string;

beforeAll(async () => {
  setLinkFetcher(async (url) => {
    asked.push(url);
    const u = new URL(url);
    if (u.hostname === 'vm.tiktok.com') return new Response(null, { status: 301, headers: { location: 'https://www.tiktok.com/@pandi/video/7300000000000000001?is_from_webapp=1' } });
    if (u.hostname === 'www.tiktok.com' && u.pathname === '/oembed') return json({ title: 'Baile del panda 🐼', author_name: 'pandi', thumbnail_url: 'https://p16.tiktokcdn.com/thumb.jpg' });
    if (u.hostname === 'www.youtube.com' && u.pathname === '/oembed') return json({ title: 'Cómo dibujar un gato', author_name: 'Dibujitos', thumbnail_url: 'https://i.ytimg.com/vi/abcDEF12345/hqdefault.jpg' });
    if (u.hostname === 'www.instagram.com') return new Response('<html><meta property="og:title" content="Reel de perritos"><meta property="og:image" content="https://scontent.cdninstagram.com/x.jpg"></html>', { status: 200, headers: { 'content-type': 'text/html' } });
    return new Response('nope', { status: 404 });
  });
  await seed(await getDb());
  parent = await login('mama.andrea@pandi.dev');
  kid = await login('tomi');
  kidId = (await call('/v1/me', { token: kid })).body.id;
  await call(`/v1/parent/children/${kidId}/settings`, { method: 'PUT', token: parent, body: { quietHoursEnabled: false, dailyLimitMinutes: 0 } });
  const parentId = (await call('/v1/me', { token: parent })).body.id;
  roomId = (await call('/v1/rooms', { method: 'POST', token: kid, body: { memberIds: [parentId] } })).body.id;
});

afterAll(() => setLinkFetcher(null));

describe('links: platforms, players and previews', () => {
  it('knows the allowed platforms and their players', () => {
    expect(describeLink('https://youtu.be/abcDEF12345')?.embedUrl).toContain('youtube-nocookie.com/embed/abcDEF12345');
    expect(describeLink('https://www.youtube.com/shorts/abcDEF12345')?.shape).toBe('vertical');
    expect(describeLink('https://www.instagram.com/reel/Cx1_ab-9/?igsh=1')?.embedUrl).toBe('https://www.instagram.com/reel/Cx1_ab-9/embed/');
    expect(describeLink('https://open.spotify.com/intl-es/track/4uLU6hMCjMI75M1A2tKUQC')?.embedUrl).toBe('https://open.spotify.com/embed/track/4uLU6hMCjMI75M1A2tKUQC');
    expect(describeLink('https://www.roblox.com/games/920587237/Adopt-Me')?.embedUrl).toBeNull();
    expect(describeLink('https://evil.example.com/tiktok.com/video/1')).toBeNull();
    expect(describeLink('https://tiktok.com.evil.io/@a/video/7300000000000000001')).toBeNull();
    expect(describeLink('javascript:alert(1)')).toBeNull();
    expect(findUrl('mira esto https://vm.tiktok.com/ZMabc123/ jaja')).toBe('https://vm.tiktok.com/ZMabc123/');
  });

  it('follows short links only inside the allowlist and asks oEmbed', async () => {
    asked.length = 0;
    const p = await unfurl('https://vm.tiktok.com/ZMabc123/');
    expect(p).toMatchObject({ platform: 'tiktok', shape: 'vertical', title: 'Baile del panda 🐼', author: 'pandi', embedUrl: 'https://www.tiktok.com/player/v1/7300000000000000001?rel=0&description=1&music_info=1' });
    expect(asked.every((u) => /^https:\/\/(vm|www)\.tiktok\.com\//.test(u))).toBe(true);
  });

  it('never follows a redirect out of the allowlist', async () => {
    setLinkFetcher(async (url) => {
      asked.push(url);
      return new Response(null, { status: 302, headers: { location: 'http://169.254.169.254/latest/meta-data' } });
    });
    asked.length = 0;
    const p = await unfurl('https://vm.tiktok.com/ZMevil/');
    expect(p?.platform).toBe('tiktok');
    expect(asked.some((u) => u.includes('169.254'))).toBe(false);
    setLinkFetcher(null);
  });
});

describe('link messages', () => {
  it('needs the adult to turn it on for the kid', async () => {
    const off = await call(`/v1/rooms/${roomId}/messages`, { method: 'POST', token: kid, body: { kind: 'link', url: 'https://youtu.be/abcDEF12345' } });
    expect(off.status).toBe(403);
    const s = await call(`/v1/parent/children/${kidId}/settings`, { token: parent });
    expect(s.body.canLinks).toBe(false);
    expect((await call(`/v1/parent/children/${kidId}/settings`, { method: 'PUT', token: parent, body: { canLinks: true } })).status).toBe(200);
  });

  it('sends a preview card that plays inside the chat', async () => {
    setLinkFetcher(async (url) => {
      const u = new URL(url);
      if (u.pathname === '/oembed') return json({ title: 'Cómo dibujar un gato', author_name: 'Dibujitos', thumbnail_url: 'https://i.ytimg.com/vi/abcDEF12345/hqdefault.jpg' });
      return new Response('nope', { status: 404 });
    });
    const res = await call(`/v1/rooms/${roomId}/messages`, { method: 'POST', token: kid, body: { kind: 'link', url: 'https://youtu.be/abcDEF12345', body: '¡mira este! https://youtu.be/abcDEF12345' } });
    expect(res.status).toBe(201);
    const m = res.body.message;
    expect(m.kind).toBe('link');
    expect(m.body).toBe('¡mira este!');
    expect(m.flagged).toBe(false);
    expect(m.meta.link).toMatchObject({ platform: 'youtube', title: 'Cómo dibujar un gato', shape: 'wide', thumbnailUrl: 'https://i.ytimg.com/vi/abcDEF12345/hqdefault.jpg' });
    expect(m.meta.link.embedUrl).toContain('youtube-nocookie.com/embed/abcDEF12345');
    // adults can always share
    expect((await call(`/v1/rooms/${roomId}/messages`, { method: 'POST', token: parent, body: { kind: 'link', url: 'https://www.instagram.com/reel/Cx1_ab-9/' } })).status).toBe(201);
  });

  it('refuses other sites and checks the title with moderation', async () => {
    expect((await call(`/v1/rooms/${roomId}/messages`, { method: 'POST', token: kid, body: { kind: 'link', url: 'https://example.com/video' } })).status).toBe(400);
    setLinkFetcher(async () => json({ title: 'pásame tu número 912345678', author_name: 'x' }));
    const res = await call(`/v1/rooms/${roomId}/messages`, { method: 'POST', token: kid, body: { kind: 'link', url: 'https://www.tiktok.com/@x/video/7300000000000000002' } });
    expect(res.status).toBe(201);
    expect(res.body.message.flagged).toBe(true);
    setLinkFetcher(null);
  });
});

describe('link preview endpoint', () => {
  it('previews allowed links only', async () => {
    setLinkFetcher(async () => json({ title: 'Cómo dibujar un gato', author_name: 'Dibujitos' }));
    const ok = await call(`/v1/links/preview?url=${encodeURIComponent('https://youtu.be/abcDEF12345')}`, { token: kid });
    expect(ok.status).toBe(200);
    expect(ok.body).toMatchObject({ platform: 'youtube', title: 'Cómo dibujar un gato' });
    expect((await call(`/v1/links/preview?url=${encodeURIComponent('https://example.com/x')}`, { token: kid })).status).toBe(400);
    expect((await call(`/v1/links/preview?url=${encodeURIComponent('https://youtu.be/abcDEF12345')}`)).status).toBe(401);
    setLinkFetcher(null);
  });
});

describe('buzz styles', () => {
  it('sends a water balloon and refuses unknown styles', async () => {
    const res = await call(`/v1/rooms/${roomId}/buzz`, { method: 'POST', token: kid, body: { style: 'globo' } });
    expect(res.status).toBe(201);
    expect(res.body.message.kind).toBe('buzz');
    expect(res.body.message.meta.buzzStyle).toBe('globo');
    expect(res.body.message.body).toContain('globo de agua');
    expect((await call(`/v1/rooms/${roomId}/buzz`, { method: 'POST', token: kid, body: { style: 'bomba' } })).status).toBe(400);
  });
});
