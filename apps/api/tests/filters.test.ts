import { beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/create-app.js';
import { getDb } from '../src/db/client.js';
import { seed } from '../src/db/seed-data.js';
import { MAX_FILTERS_PER_USER } from '../src/services/filters.js';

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

const recipe = {
  v: 1,
  warp: 'ojos-grandes',
  amount: 0.8,
  color: 'neon',
  stickers: [{ e: '👑', at: 'cabeza', dx: 0, dy: -0.28, s: 0.6, r: 0, anim: 'baila' }],
  particles: { e: ['✨', '⭐'], kind: 'lluvia' },
};

let emi: string, tomi: string, jose: string;
beforeAll(async () => {
  await seed(await getDb());
  [emi, tomi, jose] = await Promise.all([login('emi'), login('tomi'), login('jose')]);
});

describe('call filters', () => {
  it('validates recipes strictly (emoji only, known pieces, not empty)', async () => {
    const bad = [
      { ...recipe, warp: 'derretido' },
      { ...recipe, stickers: [{ ...recipe.stickers[0], e: 'hola' }] },
      { ...recipe, stickers: [{ ...recipe.stickers[0], s: 9 }] },
      { ...recipe, extra: true },
      { v: 1, warp: 'none', amount: 0.5, color: 'none', stickers: [], particles: null },
      { ...recipe, stickers: Array.from({ length: 11 }, () => recipe.stickers[0]) },
    ];
    for (const r of bad) expect((await call('/v1/filters', { method: 'POST', token: emi, body: { cover: '👑', recipe: r } })).status).toBe(400);
    expect((await call('/v1/filters', { method: 'POST', token: emi, body: { cover: 'A', recipe } })).status).toBe(400);
  });

  it('creates, lists, edits, shares with friends only and deletes', async () => {
    const created = await call('/v1/filters', { method: 'POST', token: emi, body: { cover: '👑', recipe } });
    expect(created.status).toBe(201);
    const id = created.body.id as string;
    expect(created.body).toMatchObject({ mine: true, cover: '👑', recipe });

    // nobody else can see or touch it
    expect((await call('/v1/filters?scope=all', { token: tomi })).body.items.some((f: { id: string }) => f.id === id)).toBe(false);
    expect((await call(`/v1/filters/${id}`, { method: 'PUT', token: tomi, body: { cover: '🔥', recipe } })).status).toBe(404);
    expect((await call(`/v1/filters/${id}/share`, { method: 'POST', token: tomi, body: { userIds: [await meId(emi)] } })).status).toBe(404);

    // edit
    const edited = await call(`/v1/filters/${id}`, { method: 'PUT', token: emi, body: { cover: '🔥', recipe: { ...recipe, color: 'none' } } });
    expect(edited.status).toBe(200);
    expect(edited.body.cover).toBe('🔥');

    // share: approved friend yes, a non-friend no
    expect((await call(`/v1/filters/${id}/share`, { method: 'POST', token: emi, body: { userIds: [await meId(jose)] } })).status).toBe(404);
    const shared = await call(`/v1/filters/${id}/share`, { method: 'POST', token: emi, body: { userIds: [await meId(tomi)] } });
    expect(shared.body).toEqual({ shared: 1, sharedCount: 1 });
    expect((await call(`/v1/filters/${id}/share`, { method: 'POST', token: emi, body: { userIds: [await meId(tomi)] } })).body.shared).toBe(0);

    const tomiList = await call('/v1/filters?scope=shared', { token: tomi });
    const got = tomiList.body.items.find((f: { id: string }) => f.id === id);
    expect(got).toMatchObject({ mine: false, cover: '🔥', owner: { displayName: 'Emilia' } });
    const notes = await call('/v1/notifications', { token: tomi });
    expect(JSON.stringify(notes.body)).toContain('filter_shared');
    expect((await call('/v1/filters?scope=mine', { token: emi })).body.items.find((f: { id: string }) => f.id === id).sharedCount).toBe(1);

    // the friend removes it from their collection; the owner keeps it
    expect((await call(`/v1/filters/${id}`, { method: 'DELETE', token: tomi })).status).toBe(200);
    expect((await call('/v1/filters?scope=shared', { token: tomi })).body.items.some((f: { id: string }) => f.id === id)).toBe(false);
    expect((await call(`/v1/filters/${id}`, { method: 'DELETE', token: tomi })).status).toBe(404);
    expect((await call(`/v1/filters/${id}`, { method: 'DELETE', token: emi })).status).toBe(200);
    expect((await call('/v1/filters', { token: emi })).body.items.some((f: { id: string }) => f.id === id)).toBe(false);
  });

  it(`limits each kid to ${MAX_FILTERS_PER_USER} filters`, async () => {
    const mati = await login('mati');
    for (let i = 0; i < MAX_FILTERS_PER_USER; i++) expect((await call('/v1/filters', { method: 'POST', token: mati, body: { cover: '⭐', recipe } })).status).toBe(201);
    expect((await call('/v1/filters', { method: 'POST', token: mati, body: { cover: '⭐', recipe } })).status).toBe(409);
    const page = await call('/v1/filters?pageSize=10&page=2', { token: mati });
    expect(page.body).toMatchObject({ page: 2, pageSize: 10, total: MAX_FILTERS_PER_USER });
    expect(page.body.items).toHaveLength(10);
  });
});
