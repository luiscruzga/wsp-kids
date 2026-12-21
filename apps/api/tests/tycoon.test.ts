import { beforeAll, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { createApp } from '../src/create-app.js';
import { getDb } from '../src/db/client.js';
import { userEconomy } from '../src/db/schema.js';
import { seed } from '../src/db/seed-data.js';
import { awardBehaviorXp } from '../src/services/progress.js';
import { coinsEarned, lockReason, stageOf, TYCOON_EXPANSIONS, TYCOON_ITEMS, TYCOON_RATES, TYCOON_SHOPS } from '../src/services/tycoon.js';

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

let sofia: string, mati: string, luis: string, pedro: string;
let sofiaId: string, matiId: string;
let friendId: string;
let strangerToken: string;

beforeAll(async () => {
  const db = await getDb();
  await seed(db);
  [sofia, mati, luis, pedro] = await Promise.all(['sofia', 'mati', 'papa.luis@pandi.dev', 'papa.pedro@pandi.dev'].map(login));
  [sofiaId, matiId] = await Promise.all([sofia, mati].map(meId));
  // find one approved friend of Sofía and one kid who is not
  const kids: Record<string, string> = {};
  for (const u of ['emi', 'tomi', 'mati', 'valen', 'jose']) {
    try {
      kids[u] = await login(u);
    } catch {
      /* not seeded */
    }
  }
  for (const [, token] of Object.entries(kids)) {
    const id = await meId(token);
    const r = await call(`/v1/users/${sofiaId}/tycoon`, { token });
    if (r.status === 200 && !friendId) friendId = id;
    if (r.status === 404 && !strangerToken) strangerToken = token;
  }
});

describe('catalog', () => {
  it('has enough upgrades, shops and a consistent expansion chain', async () => {
    const r = await call('/v1/tycoon/catalog', { token: sofia });
    expect(r.status).toBe(200);
    expect(r.body.items.length).toBeGreaterThanOrEqual(40);
    expect(r.body.shops.length).toBeGreaterThanOrEqual(5);
    expect(new Set(TYCOON_ITEMS.map((i) => i.id)).size).toBe(TYCOON_ITEMS.length);
    expect(TYCOON_ITEMS.filter((i) => i.category === 'ampliacion').map((i) => i.id)).toEqual([...TYCOON_EXPANSIONS]);
    // every expansion can be reached with the things available before it
    TYCOON_EXPANSIONS.forEach((id, stage) => {
      const exp = TYCOON_ITEMS.find((i) => i.id === id)!;
      const available = TYCOON_ITEMS.filter((i) => i.category !== 'ampliacion' && i.stage <= stage).length;
      expect(available).toBeGreaterThanOrEqual(exp.needsItems ?? 0);
    });
    for (const i of TYCOON_ITEMS) expect(i.cost).toBeGreaterThan(0);
  });

  it('needs a session', async () => {
    expect((await call('/v1/tycoon/catalog')).status).toBe(401);
  });
});

describe('coins', () => {
  it('starts with the welcome gift and grows only with chores, homework and learning', async () => {
    const db = await getDb();
    const before = (await call('/v1/tycoon', { token: mati })).body;
    expect(before.coins.balance).toBe(before.coins.earned - before.coins.spent);
    expect(before.coins.breakdown.find((b: { source: string }) => b.source === 'welcome').coins).toBe(TYCOON_RATES.welcome);

    await awardBehaviorXp(db, matiId, 'chore', null);
    await awardBehaviorXp(db, matiId, 'homework', null);
    const after = (await call('/v1/tycoon', { token: mati })).body;
    expect(after.coins.earned - before.coins.earned).toBe(TYCOON_RATES.chore + TYCOON_RATES.homework);

    // arcade plays give nothing; a learn play gives coins (+ stars)
    const pedroKid = await call(`/v1/parent/children/${matiId}/settings`, { method: 'PUT', token: pedro, body: { quietHoursEnabled: false, dailyLimitMinutes: 0 } });
    expect(pedroKid.status).toBe(200);
    await call('/v1/progress/plays', { method: 'POST', token: mati, body: { plays: [{ clientId: `ty-a-${Date.now()}`, kind: 'arcade', gameId: 'gusanito', durationSec: 90, won: true }] } });
    const arcade = (await call('/v1/tycoon', { token: mati })).body;
    expect(arcade.coins.earned).toBe(after.coins.earned);
    const rep = await call('/v1/progress/plays', { method: 'POST', token: mati, body: { plays: [{ clientId: `ty-l-${Date.now()}`, kind: 'learn', gameId: 'trivia', durationSec: 120, correct: 10, total: 10 }] } });
    expect(rep.status).toBe(200);
    const learn = (await call('/v1/tycoon', { token: mati })).body;
    expect(learn.coins.earned - arcade.coins.earned).toBe(TYCOON_RATES.learnPlay + 3 * TYCOON_RATES.learnStar);
    expect((await coinsEarned(db, matiId)).earned).toBe(learn.coins.earned);
  });
});

describe('buying', () => {
  it('buys what it can afford, never twice, never locked things, and never goes negative', async () => {
    const db = await getDb();
    const start = (await call('/v1/tycoon', { token: sofia })).body;
    const cheap = TYCOON_ITEMS.find((i) => i.id === 'planta')!;
    const ok = await call('/v1/tycoon/buy', { method: 'POST', token: sofia, body: { itemId: cheap.id } });
    expect(ok.status).toBe(200);
    expect(ok.body.state.owned).toContain(cheap.id);
    expect(ok.body.state.coins.balance).toBe(start.coins.balance - cheap.cost);
    expect(ok.body.stageUp).toBe(false);

    expect((await call('/v1/tycoon/buy', { method: 'POST', token: sofia, body: { itemId: cheap.id } })).status).toBe(409);
    expect((await call('/v1/tycoon/buy', { method: 'POST', token: sofia, body: { itemId: 'no-existe' } })).status).toBe(404);
    expect((await call('/v1/tycoon/buy', { method: 'POST', token: sofia, body: { itemId: cheap.id, extra: 1 } })).status).toBe(400);
    // stage 4 item on a cart
    expect((await call('/v1/tycoon/buy', { method: 'POST', token: sofia, body: { itemId: 'ay-dragon' } })).status).toBe(423);
    // expansion without enough things
    expect((await call('/v1/tycoon/buy', { method: 'POST', token: sofia, body: { itemId: 'amp-puesto' } })).status).toBe(423);
    expect((await call('/v1/tycoon/buy', { method: 'POST', token: sofia, body: { itemId: 'amp-local' } })).status).toBe(423);

    // enough chores to afford the first expansion
    for (let i = 0; i < 8; i++) await awardBehaviorXp(db, sofiaId, 'chore', null);
    const afterChores = (await call('/v1/tycoon', { token: sofia })).body;
    // chores have a daily XP cap: coins follow what progress really granted
    expect(afterChores.coins.earned).toBeGreaterThan(start.coins.earned);
    let balance = afterChores.coins.balance as number;
    for (const id of ['banderines', 'mostrador']) {
      const item = TYCOON_ITEMS.find((i) => i.id === id)!;
      const r = await call('/v1/tycoon/buy', { method: 'POST', token: sofia, body: { itemId: id } });
      if (balance >= item.cost) {
        expect(r.status).toBe(200);
        balance -= item.cost;
      } else expect(r.status).toBe(409);
    }
    const now = (await call('/v1/tycoon', { token: sofia })).body;
    expect(now.coins.balance).toBe(balance);
    expect(now.coins.balance).toBeGreaterThanOrEqual(0);

    // broke: a 409 with how much is missing, and nothing changes
    const [row] = await db.select().from(userEconomy).where(eq(userEconomy.userId, sofiaId));
    const pricey = TYCOON_ITEMS.filter((i) => i.stage === 0 && i.category !== 'ampliacion' && !now.owned.includes(i.id) && i.cost > balance)[0];
    if (pricey) {
      const r = await call('/v1/tycoon/buy', { method: 'POST', token: sofia, body: { itemId: pricey.id } });
      expect(r.status).toBe(409);
      expect(r.body.error.details.missing).toBe(pricey.cost - balance);
      const [same] = await db.select().from(userEconomy).where(eq(userEconomy.userId, sofiaId));
      expect(same!.coinsSpent).toBe(row!.coinsSpent);
    }
  });

  it('keeps the other columns of user_economy (pets) untouched', async () => {
    const db = await getDb();
    await db.update(userEconomy).set({ starsSpent: 7, pets: { eggsOpened: 2 } }).where(eq(userEconomy.userId, sofiaId));
    const r = await call('/v1/tycoon', { method: 'PATCH', token: sofia, body: { shop: 'panaderia' } });
    expect(r.status).toBe(200);
    const [row] = await db.select().from(userEconomy).where(eq(userEconomy.userId, sofiaId));
    expect(row!.starsSpent).toBe(7);
    expect(row!.pets).toEqual({ eggsOpened: 2 });
    expect((row!.tycoon as { shop: string }).shop).toBe('panaderia');
  });

  it('stage logic', () => {
    expect(stageOf([])).toBe(0);
    expect(stageOf(['amp-puesto', 'amp-local', 'planta'])).toBe(2);
    const exp = TYCOON_ITEMS.find((i) => i.id === 'amp-puesto')!;
    expect(lockReason(exp, ['planta'])).toMatch(/faltan 2/);
    expect(lockReason(exp, ['planta', 'toldo', 'caja'])).toBeNull();
    expect(lockReason(TYCOON_ITEMS.find((i) => i.id === 'vitrina')!, [])).toMatch(/Puesto/);
  });
});

describe('editing', () => {
  it('changes shop, name (moderated) and hidden decorations', async () => {
    const r = await call('/v1/tycoon', { method: 'PATCH', token: sofia, body: { shop: TYCOON_SHOPS[2]!.id, name: '  La tiendita de Sofi  ', layout: { hidden: ['planta'] } } });
    expect(r.status).toBe(200);
    expect(r.body.shop).toBe(TYCOON_SHOPS[2]!.id);
    expect(r.body.name).toBe('La tiendita de Sofi');
    expect(r.body.hidden).toEqual(['planta']);
    // can't hide what you don't own
    const h = await call('/v1/tycoon', { method: 'PATCH', token: sofia, body: { layout: { hidden: ['fuente'] } } });
    expect(h.body.hidden).toEqual([]);
    expect((await call('/v1/tycoon', { method: 'PATCH', token: sofia, body: { name: 'x'.repeat(31) } })).status).toBe(400);
    expect((await call('/v1/tycoon', { method: 'PATCH', token: sofia, body: { shop: 'casino' } })).status).toBe(400);
    expect((await call('/v1/tycoon', { method: 'PATCH', token: sofia, body: { coins: 9999 } })).status).toBe(400);
    expect((await call('/v1/tycoon', { method: 'PATCH', token: sofia, body: { name: 'tienda de mierda' } })).status).toBe(422);
    expect((await call('/v1/tycoon', { method: 'PATCH', token: sofia, body: { name: null } })).body.name).toBeNull();
  });
});

describe('who can see it', () => {
  it('only kids play; adults get 403', async () => {
    expect((await call('/v1/tycoon', { token: luis })).status).toBe(403);
    expect((await call('/v1/tycoon/buy', { method: 'POST', token: luis, body: { itemId: 'planta' } })).status).toBe(403);
    expect((await call('/v1/tycoon')).status).toBe(401);
  });

  it('friends see the shop without coins; strangers get 404', async () => {
    expect(friendId).toBeTruthy();
    const mine = await call(`/v1/users/${sofiaId}/tycoon`, { token: sofia });
    expect(mine.status).toBe(200);
    expect(mine.body.coins).toBeNull();
    expect(mine.body.owner.id).toBe(sofiaId);
    expect(mine.body.owned).toContain('planta');
    if (strangerToken) expect((await call(`/v1/users/${sofiaId}/tycoon`, { token: strangerToken })).status).toBe(404);
    expect((await call('/v1/users/nadie/tycoon', { token: sofia })).status).toBe(404);
    // an adult's id is not a shop
    expect((await call(`/v1/users/${await meId(luis)}/tycoon`, { token: sofia })).status).toBe(404);
  });

  it('parents see their own child with the coin breakdown, not other kids', async () => {
    const own = await call(`/v1/parent/children/${sofiaId}/tycoon`, { token: luis });
    expect(own.status).toBe(200);
    expect(own.body.coins.breakdown.length).toBeGreaterThan(0);
    expect((await call(`/v1/parent/children/${sofiaId}/tycoon`, { token: pedro })).status).toBe(404);
    expect((await call(`/v1/users/${sofiaId}/tycoon`, { token: luis })).status).toBe(200);
    expect((await call(`/v1/users/${sofiaId}/tycoon`, { token: pedro })).status).toBe(404);
    expect([403, 404]).toContain((await call(`/v1/parent/children/${sofiaId}/tycoon`, { token: sofia })).status);
  });
});
