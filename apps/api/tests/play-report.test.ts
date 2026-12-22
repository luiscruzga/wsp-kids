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
const login = async (identifier: string) => (await call('/v1/auth/mock/login', { method: 'POST', body: { identifier, password: 'pandi1234', quick: true } })).body.token as string;

let parent: string;
let otherParent: string;
let kid: string;
let kidId: string;

beforeAll(async () => {
  await seed(await getDb());
  parent = await login('mama.andrea@pandi.dev');
  otherParent = await login('papa.pedro@pandi.dev');
  kid = await login('tomi');
  kidId = (await call('/v1/me', { token: kid })).body.id;
  await call(`/v1/parent/children/${kidId}/settings`, { method: 'PUT', token: parent, body: { quietHoursEnabled: false, dailyLimitMinutes: 0 } });
  const now = Date.now();
  const res = await call('/v1/progress/plays', {
    method: 'POST',
    token: kid,
    body: {
      plays: [
        { clientId: 'rep-000001', kind: 'arcade', gameId: 'gato', durationSec: 300, won: true, score: 10, playedAt: new Date(now - 60_000).toISOString() },
        { clientId: 'rep-000002', kind: 'arcade', gameId: 'gato', durationSec: 240, won: false, score: 4, playedAt: new Date(now - 50_000).toISOString() },
        { clientId: 'rep-000003', kind: 'learn', gameId: 'quiz:mat-1', durationSec: 180, correct: 8, total: 10, playedAt: new Date(now - 40_000).toISOString() },
      ],
    },
  });
  expect(res.status).toBe(200);
});

describe('parents: report of what the kid plays', () => {
  it('sums plays, minutes, top games and the last days', async () => {
    const r = await call(`/v1/parent/children/${kidId}/plays/report?days=7`, { token: parent });
    expect(r.status).toBe(200);
    expect(r.body.totals).toMatchObject({ plays: 3, minutes: 12, daysActive: 1, wins: 1, accuracy: 80 });
    expect(r.body.byDay).toHaveLength(7);
    expect(r.body.byKind.find((k: { kind: string }) => k.kind === 'arcade')).toMatchObject({ plays: 2, minutes: 9 });
    expect(r.body.topGames[0]).toMatchObject({ kind: 'arcade', gameId: 'gato', plays: 2, minutes: 9, wins: 1, bestScore: 10 });
    expect(r.body.topGames[1]).toMatchObject({ kind: 'learn', accuracy: 80 });
    expect((await call(`/v1/parent/children/${kidId}/plays/report?days=30`, { token: parent })).body.byDay).toHaveLength(30);
  });

  it('lists each play, paginated and filtered', async () => {
    const r = await call(`/v1/parent/children/${kidId}/plays?pageSize=2`, { token: parent });
    expect(r.body).toMatchObject({ total: 3, totalPages: 2, page: 1 });
    expect(r.body.items[0].kind).toBe('learn');
    expect((await call(`/v1/parent/children/${kidId}/plays?kind=arcade`, { token: parent })).body.total).toBe(2);
    expect((await call(`/v1/parent/children/${kidId}/plays?pageSize=500`, { token: parent })).status).toBe(400);
  });

  it("is only for the kid's own adults", async () => {
    expect((await call(`/v1/parent/children/${kidId}/plays/report`, { token: otherParent })).status).toBe(404);
    expect((await call(`/v1/parent/children/${kidId}/plays`, { token: kid })).status).toBe(403);
  });
});
