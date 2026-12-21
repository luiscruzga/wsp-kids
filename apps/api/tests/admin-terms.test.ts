import { beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/create-app.js';
import { getDb } from '../src/db/client.js';
import { seed } from '../src/db/seed-data.js';
import { analyze } from '../src/moderation/index.js';
import { TERM_PACKS } from '../src/moderation/packs.js';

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
  return r.body.token as string;
}

let admin: string;
let parent: string;

beforeAll(async () => {
  await seed(await getDb());
  admin = await login('admin@pandi.dev');
  parent = await login('mama.andrea@pandi.dev');
});

describe('admin term packs', () => {
  it('is admin-only', async () => {
    expect((await call('/v1/admin/terms/packs', { token: parent })).status).toBe(403);
    expect((await call('/v1/admin/terms/import', { method: 'POST', token: parent, body: { pack: 'recomendado' } })).status).toBe(403);
  });

  it('lists the recommended pack with how many terms are still missing', async () => {
    const r = await call('/v1/admin/terms/packs', { token: admin });
    expect(r.status).toBe(200);
    const pack = r.body.items.find((p: { id: string }) => p.id === 'recomendado');
    expect(pack.count).toBe(TERM_PACKS.recomendado.terms.length);
    expect(pack.missing).toBeGreaterThan(100);
  });

  it('imports once (idempotent), makes the words manageable and active in moderation', async () => {
    expect(analyze('oye eres un chancho').flagged).toBe(false);
    const first = await call('/v1/admin/terms/import', { method: 'POST', token: admin, body: { pack: 'recomendado' } });
    expect(first.status).toBe(200);
    expect(first.body.added).toBeGreaterThan(100);
    const again = await call('/v1/admin/terms/import', { method: 'POST', token: admin, body: { pack: 'recomendado' } });
    expect(again.body.added).toBe(0);
    const packs = await call('/v1/admin/terms/packs', { token: admin });
    expect(packs.body.items[0].missing).toBe(0);

    const list = await call('/v1/admin/terms?q=chancho&pageSize=50', { token: admin });
    expect(list.body.items.some((t: { term: string; category: string }) => t.term === 'eres un chancho' && t.category === 'bullying')).toBe(true);

    expect(analyze('oye eres un chancho').flagged).toBe(true);
    expect(analyze('ojala te mueras').categories).toContain('bullying');
    // innocent sentences stay clean
    expect(analyze('en la granja vi un chancho y una gallina').flagged).toBe(false);
    expect(analyze('nos vemos a las tres y pico').flagged).toBe(false);
  });

  it('rejects unknown packs and extra fields', async () => {
    expect((await call('/v1/admin/terms/import', { method: 'POST', token: admin, body: { pack: 'nope' } })).status).toBe(400);
    expect((await call('/v1/admin/terms/import', { method: 'POST', token: admin, body: { pack: 'recomendado', x: 1 } })).status).toBe(400);
  });
});
