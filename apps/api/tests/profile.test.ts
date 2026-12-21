import { beforeAll, describe, expect, it } from 'vitest';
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

async function login(identifier: string) {
  const r = await call('/v1/auth/mock/login', { method: 'POST', body: { identifier, password: 'pandi1234', quick: true } });
  expect(r.body.status).toBe('complete');
  return r.body.token as string;
}

let luis: string; // parent of sofia + emi
let andrea: string; // parent of tomi
let sofia: string;
let emi: string;
let tomi: string;
let sofiaId: string;
let emiId: string;
let tomiId: string;

beforeAll(async () => {
  await seed(await getDb());
  luis = await login('papa.luis@pandi.dev');
  andrea = await login('mama.andrea@pandi.dev');
  sofia = await login('sofia');
  emi = await login('emi');
  tomi = await login('tomi');
  sofiaId = (await call('/v1/me', { token: sofia })).body.id;
  emiId = (await call('/v1/me', { token: emi })).body.id;
  tomiId = (await call('/v1/me', { token: tomi })).body.id;
  for (const id of [sofiaId, emiId]) await call(`/v1/parent/children/${id}/settings`, { method: 'PUT', token: luis, body: { quietHoursEnabled: false, dailyLimitMinutes: 0 } });
});

describe('profile', () => {
  it('kid updates name, status (with expiry) and bio; friends see them', async () => {
    const r = await call('/v1/me/profile', {
      method: 'PATCH',
      token: sofia,
      body: { displayName: 'Sofi ✨', status: { emoji: '🎮', text: 'Jugando', expiresIn: '1h' }, bio: 'Me gustan los gatos y el Minecraft' },
    });
    expect(r.status).toBe(200);
    expect(r.body.me.displayName).toBe('Sofi ✨');
    expect(r.body.me.statusMessage.emoji).toBe('🎮');
    expect(new Date(r.body.me.statusMessage.expiresAt).getTime()).toBeGreaterThan(Date.now() + 50 * 60_000);
    expect(r.body.me.bio).toContain('gatos');
    expect(r.body.nameRequest).toBeNull();

    const friends = await call('/v1/friends', { token: emi });
    const f = friends.body.items.find((x: { user: { id: string } }) => x.user.id === sofiaId);
    expect(f.user.displayName).toBe('Sofi ✨');
    expect(f.user.statusMessage.text).toBe('Jugando');
    expect(f.user.bio).toContain('Minecraft');
    expect(f.user.showActivity).toBeUndefined(); // private field only for self/parents
  });

  it('validates lengths and the emoji (strict)', async () => {
    expect((await call('/v1/me/profile', { method: 'PATCH', token: sofia, body: { displayName: 'x'.repeat(25) } })).status).toBe(400);
    expect((await call('/v1/me/profile', { method: 'PATCH', token: sofia, body: { bio: 'a'.repeat(161) } })).status).toBe(400);
    expect((await call('/v1/me/profile', { method: 'PATCH', token: sofia, body: { status: { emoji: 'ab', text: 'hola' } } })).status).toBe(400);
    expect((await call('/v1/me/profile', { method: 'PATCH', token: sofia, body: { username: 'nuevo' } })).status).toBe(400);
  });

  it('blocks bad words with a kind message and alerts the parents', async () => {
    const before = (await call(`/v1/parent/alerts?childId=${sofiaId}`, { token: luis })).body.total;
    const r = await call('/v1/me/profile', { method: 'PATCH', token: sofia, body: { bio: 'soy la mas weona' } });
    expect(r.status).toBe(422);
    expect(r.body.error.code).toBe('inappropriate');
    expect(r.body.error.message).toMatch(/Pandi|palabra/);
    const me = await call('/v1/me', { token: sofia });
    expect(me.body.bio).toContain('gatos'); // not saved
    const after = await call(`/v1/parent/alerts?childId=${sofiaId}`, { token: luis });
    expect(after.body.total).toBe(before + 1);
    expect(after.body.items[0].meta.note).toMatch(/perfil/);
    const hist = await call(`/v1/parent/children/${sofiaId}/profile-changes?status=blocked`, { token: luis });
    expect(hist.body.items[0].field).toBe('bio');
  });

  it('PATCH /me cannot bypass moderation for kids', async () => {
    const r = await call('/v1/me', { method: 'PATCH', token: sofia, body: { displayName: 'weon' } });
    expect(r.status).toBe(422);
  });

  it('name change becomes a request when canChangeName is off; parent approves', async () => {
    await call(`/v1/parent/children/${emiId}/settings`, { method: 'PUT', token: luis, body: { canChangeName: false } });
    const r = await call('/v1/me/profile', { method: 'PATCH', token: emi, body: { displayName: 'Emi Star' } });
    expect(r.status).toBe(200);
    expect(r.body.me.displayName).toBe('Emilia');
    expect(r.body.nameRequest.status).toBe('pending');
    expect(r.body.me.pendingNameChange.newValue).toBe('Emi Star');

    // other families cannot see or resolve it
    expect((await call(`/v1/parent/children/${emiId}/profile-changes`, { token: andrea })).status).toBe(404);
    expect((await call(`/v1/parent/profile-changes/${r.body.nameRequest.id}/resolve`, { method: 'POST', token: andrea, body: { approve: true } })).status).toBe(404);
    expect((await call(`/v1/parent/profile-changes/${r.body.nameRequest.id}/resolve`, { method: 'POST', token: emi, body: { approve: true } })).status).toBe(403);

    const pending = await call('/v1/parent/profile-changes/pending', { token: luis });
    expect(pending.body.items.some((p: { id: string }) => p.id === r.body.nameRequest.id)).toBe(true);
    const ok = await call(`/v1/parent/profile-changes/${r.body.nameRequest.id}/resolve`, { method: 'POST', token: luis, body: { approve: true } });
    expect(ok.status).toBe(200);
    expect(ok.body.status).toBe('approved');
    expect((await call('/v1/me', { token: emi })).body.displayName).toBe('Emi Star');
    expect((await call(`/v1/parent/profile-changes/${r.body.nameRequest.id}/resolve`, { method: 'POST', token: luis, body: { approve: false } })).status).toBe(409);
    await call(`/v1/parent/children/${emiId}/settings`, { method: 'PUT', token: luis, body: { canChangeName: true } });
  });

  it('parents see a paginated history', async () => {
    const r = await call(`/v1/parent/children/${sofiaId}/profile-changes?page=1&pageSize=2`, { token: luis });
    expect(r.status).toBe(200);
    expect(r.body.items.length).toBe(2);
    expect(r.body.total).toBeGreaterThanOrEqual(4);
    expect((await call(`/v1/parent/children/${sofiaId}/profile-changes?pageSize=51`, { token: luis })).status).toBe(400);
  });

  it('clearing the status removes it', async () => {
    const r = await call('/v1/me/profile', { method: 'PATCH', token: sofia, body: { status: null } });
    expect(r.body.me.statusMessage).toBeNull();
  });
});

describe('presence', () => {
  it('kids see friends online + activity; strangers are left out', async () => {
    await call('/v1/me', { token: sofia });
    expect((await call('/v1/presence', { method: 'PUT', token: sofia, body: { activity: { kind: 'playing', label: 'Gato' } } })).status).toBe(200);
    const r = await call('/v1/presence', { token: emi });
    const p = r.body.items.find((x: { userId: string }) => x.userId === sofiaId);
    expect(p.online).toBe(true);
    expect(p.activity).toMatchObject({ kind: 'playing', label: 'Gato' });
    // tomi is not sofia's friend
    const t = await call(`/v1/presence?ids=${sofiaId}`, { token: tomi });
    expect(t.body.items).toEqual([]);
  });

  it('flagged labels are dropped and the kind is validated', async () => {
    await call('/v1/presence', { method: 'PUT', token: sofia, body: { activity: { kind: 'playing', label: 'weon' } } });
    const p = (await call(`/v1/presence?ids=${sofiaId}`, { token: emi })).body.items[0];
    expect(p.activity.label).toBeNull();
    expect((await call('/v1/presence', { method: 'PUT', token: sofia, body: { activity: { kind: 'hacking' } } })).status).toBe(400);
  });

  it('privacy: kid toggle and parent enforcement hide activity from friends, not from parents', async () => {
    await call('/v1/presence', { method: 'PUT', token: sofia, body: { activity: { kind: 'learning', label: null, ttlMinutes: 5 } } });
    await call('/v1/me/profile', { method: 'PATCH', token: sofia, body: { showActivity: false } });
    let p = (await call(`/v1/presence?ids=${sofiaId}`, { token: emi })).body.items[0];
    expect(p.activity).toBeNull();
    expect(p.online).toBe(true);
    const parentView = (await call('/v1/presence', { token: luis })).body.items.find((x: { userId: string }) => x.userId === sofiaId);
    expect(parentView.activity.kind).toBe('learning');

    await call('/v1/me/profile', { method: 'PATCH', token: sofia, body: { showActivity: true } });
    await call(`/v1/parent/children/${sofiaId}/settings`, { method: 'PUT', token: luis, body: { shareActivity: false } });
    p = (await call(`/v1/presence?ids=${sofiaId}`, { token: emi })).body.items[0];
    expect(p.activity).toBeNull();
    await call(`/v1/parent/children/${sofiaId}/settings`, { method: 'PUT', token: luis, body: { shareActivity: true } });
  });

  it('clearing activity works and parents only see their own kids', async () => {
    await call('/v1/presence', { method: 'PUT', token: sofia, body: { activity: null } });
    const p = (await call(`/v1/presence?ids=${sofiaId}`, { token: emi })).body.items[0];
    expect(p.activity).toBeNull();
    const other = await call(`/v1/presence?ids=${sofiaId}`, { token: andrea });
    expect(other.body.items).toEqual([]);
    const own = await call('/v1/presence', { token: andrea });
    const ownIds = own.body.items.map((x: { userId: string }) => x.userId);
    expect(ownIds).toContain(tomiId);
    expect(ownIds).not.toContain(sofiaId);
  });
});
