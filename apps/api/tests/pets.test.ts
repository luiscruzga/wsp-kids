import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { createApp } from '../src/create-app.js';
import { getDb } from '../src/db/client.js';
import { notifications, pets, plays, userEconomy } from '../src/db/schema.js';
import { seed } from '../src/db/seed-data.js';
import { newId } from '../src/lib/ids.js';
import { EGGS, PET_RARITIES, PET_RULES, PET_SPECIES, rollPet } from '../src/services/pets-catalog.js';
import { setPetRng } from '../src/services/pets.js';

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
const post = (token: string, path: string, body?: unknown) => call(path, { method: 'POST', token, body: body ?? {} });

async function giveStars(userId: string, stars: number) {
  const db = await getDb();
  for (let left = stars; left > 0; left -= 3) {
    await db.insert(plays).values({ id: newId(), userId, clientId: newId(), kind: 'learn', gameId: 'trivia', durationSec: 60, stars: Math.min(3, left), day: '2026-01-01', playedAt: new Date() });
  }
}
/** Next egg gives exactly this species. */
function force(speciesId: string) {
  const s = PET_SPECIES.find((x) => x.id === speciesId)!;
  const pool = PET_SPECIES.filter((x) => x.rarity === s.rarity);
  const seq = [s.rarity === 'comun' ? 0 : s.rarity === 'especial' ? 0.8 : 0.97, (pool.indexOf(s) + 0.5) / pool.length];
  let i = 0;
  setPetRng(() => seq[i++ % 2]!);
}

let sofia = '', mati = '', jose = '', luis = '', pedro = '', andrea = '';
let sofiaId = '', matiId = '', joseId = '';

beforeAll(async () => {
  await seed(await getDb());
  [sofia, mati, jose, luis, pedro, andrea] = await Promise.all(['sofia', 'mati', 'jose', 'papa.luis@pandi.dev', 'papa.pedro@pandi.dev', 'mama.andrea@pandi.dev'].map(login));
  [sofiaId, matiId, joseId] = await Promise.all([sofia, mati, jose].map(meId));
});
afterAll(() => setPetRng(null));

describe('catálogo', () => {
  it('tiene al menos 36 especies originales en 4 rarezas y huevos que suman 100 %', () => {
    expect(PET_SPECIES.length).toBeGreaterThanOrEqual(36);
    expect(new Set(PET_SPECIES.map((s) => s.id)).size).toBe(PET_SPECIES.length);
    for (const r of PET_RARITIES) expect(PET_SPECIES.some((s) => s.rarity === r)).toBe(true);
    for (const e of EGGS) expect(PET_RARITIES.reduce((n, r) => n + e.odds[r], 0)).toBe(100);
  });
  it('rollPet respeta las probabilidades (el huevo Brote nunca da legendarias)', () => {
    let x = 0;
    const rand = () => ((x = (x * 9301 + 49297) % 233280), x / 233280);
    for (let i = 0; i < 2000; i++) expect(rollPet(EGGS[0]!, rand).rarity).not.toBe('legendario');
    const seen = new Set<string>();
    for (let i = 0; i < 4000; i++) seen.add(rollPet(EGGS[2]!, rand).rarity);
    expect(seen.size).toBe(4);
  });
});

describe('huevos', () => {
  it('solo peques; sin estrellas no se puede abrir', async () => {
    expect((await call('/v1/pets/summary', { token: luis })).status).toBe(403);
    const s = await call('/v1/pets/summary', { token: sofia });
    expect(s.status).toBe(200);
    expect(s.body.stars.balance).toBe(0);
    expect(s.body.eggs).toHaveLength(3);
    expect((await post(sofia, '/v1/pets/eggs/open', { egg: 'brote' })).status).toBe(409);
    expect((await post(sofia, '/v1/pets/eggs/open', { egg: 'oro' })).status).toBe(400);
    expect((await post(sofia, '/v1/pets/eggs/open', { egg: 'brote', extra: 1 })).status).toBe(400);
  });

  it('abre un huevo, descuenta estrellas y una repetida sube de nivel', async () => {
    await giveStars(sofiaId, 60);
    force('brotin');
    const a = await post(sofia, '/v1/pets/eggs/open', { egg: 'brote' });
    expect(a.status).toBe(201);
    expect(a.body.isNew).toBe(true);
    expect(a.body.pet).toMatchObject({ species: 'brotin', rarity: 'comun', level: 1 });
    expect(a.body.summary.stars).toEqual({ earned: 60, spent: 5, balance: 55 });
    expect(a.body.summary.openedToday).toBe(1);
    force('brotin');
    const b = await post(sofia, '/v1/pets/eggs/open', { egg: 'brote' });
    expect(b.body).toMatchObject({ isNew: false, leveledUp: true });
    expect(b.body.pet.level).toBe(2);
    expect(b.body.pet.id).toBe(a.body.pet.id);
    const list = await call('/v1/pets', { token: sofia });
    expect(list.body.total).toBe(1);
    expect(list.body.items[0].species).toBe('brotin');
  });

  it('no toca las columnas de otra función en user_economy', async () => {
    const db = await getDb();
    await db.update(userEconomy).set({ coinsSpent: 7, tycoon: { shop: 'x' } }).where(eq(userEconomy.userId, sofiaId));
    force('nubita');
    expect((await post(sofia, '/v1/pets/eggs/open', { egg: 'brote' })).status).toBe(201);
    const [row] = await db.select().from(userEconomy).where(eq(userEconomy.userId, sofiaId));
    expect(row).toMatchObject({ coinsSpent: 7, tycoon: { shop: 'x' }, starsSpent: 15 });
  });

  it('en el nivel máximo el huevo no cuesta nada', async () => {
    const db = await getDb();
    await db.update(pets).set({ level: PET_RULES.maxLevel }).where(eq(pets.species, 'brotin'));
    force('brotin');
    const r = await post(sofia, '/v1/pets/eggs/open', { egg: 'brote' });
    expect(r.body).toMatchObject({ refunded: true, leveledUp: false });
    expect(r.body.summary.stars.spent).toBe(15);
  });

  it('tope diario de huevos', async () => {
    const db = await getDb();
    const [row] = await db.select().from(userEconomy).where(eq(userEconomy.userId, sofiaId));
    await db.update(userEconomy).set({ pets: { ...row!.pets, opened: PET_RULES.dailyEggs } }).where(eq(userEconomy.userId, sofiaId));
    expect((await post(sofia, '/v1/pets/eggs/open', { egg: 'brote' })).status).toBe(429);
    await db.update(userEconomy).set({ pets: { ...row!.pets, opened: 0 } }).where(eq(userEconomy.userId, sofiaId));
  });

  it('huevos abiertos a la vez: no pasan el tope diario ni dejan especies repetidas', async () => {
    const db = await getDb();
    const [row] = await db.select().from(userEconomy).where(eq(userEconomy.userId, sofiaId));
    await db.update(userEconomy).set({ pets: { ...row!.pets, opened: PET_RULES.dailyEggs - 1 } }).where(eq(userEconomy.userId, sofiaId));
    force('brotin');
    const before = (await db.select().from(pets).where(eq(pets.ownerId, sofiaId))).length;
    const results = await Promise.all(Array.from({ length: 6 }, () => post(sofia, '/v1/pets/eggs/open', { egg: 'brote' })));
    expect(results.filter((r) => r.status === 201)).toHaveLength(1);
    expect(results.every((r) => r.status === 201 || r.status === 409 || r.status === 429)).toBe(true);
    const [after] = await db.select().from(userEconomy).where(eq(userEconomy.userId, sofiaId));
    expect(after!.pets.opened).toBe(PET_RULES.dailyEggs);
    const mine = await db.select().from(pets).where(eq(pets.ownerId, sofiaId));
    expect(mine.length).toBe(before); // brotin already existed: it leveled up, no copy
    expect(new Set(mine.map((p) => p.species)).size).toBe(mine.length);
    await db.update(userEconomy).set({ pets: { ...after!.pets, opened: 0 } }).where(eq(userEconomy.userId, sofiaId));
  });
});

describe('mis mascotas y las de mis amigos', () => {
  it('nombre moderado, favorita y validación estricta', async () => {
    const id = (await call('/v1/pets', { token: sofia })).body.items.find((p: { species: string }) => p.species === 'nubita').id as string;
    const ok = await call(`/v1/pets/${id}`, { method: 'PATCH', token: sofia, body: { name: 'Algodón', favorite: true } });
    expect(ok.body).toMatchObject({ name: 'Algodón', favorite: true });
    expect((await call(`/v1/pets/${id}`, { method: 'PATCH', token: sofia, body: { name: 'x'.repeat(21) } })).status).toBe(400);
    expect((await call(`/v1/pets/${id}`, { method: 'PATCH', token: sofia, body: { name: 'mierda' } })).status).toBe(422);
    expect((await call(`/v1/pets/${id}`, { method: 'PATCH', token: sofia, body: { level: 9 } })).status).toBe(400);
    expect((await call(`/v1/pets/${id}`, { method: 'PATCH', token: mati, body: { name: 'Mía' } })).status).toBe(404);
  });

  it('solo amigos aprobados ven la colección; los papás ven la de sus hijos', async () => {
    const f = await call(`/v1/users/${sofiaId}/pets`, { token: mati });
    expect(f.status).toBe(200);
    expect(f.body.total).toBe(2);
    expect((await call(`/v1/users/${sofiaId}/pets`, { token: jose })).status).toBe(404);
    expect((await call(`/v1/users/${sofiaId}/pets?pageSize=500`, { token: mati })).status).toBe(400);
    const p = await call(`/v1/parent/children/${sofiaId}/pets`, { token: luis });
    expect(p.status).toBe(200);
    expect(p.body.summary.stars.earned).toBe(60);
    expect((await call(`/v1/parent/children/${sofiaId}/pets`, { token: pedro })).status).toBe(404);
  });
});

describe('intercambios', () => {
  let nubita = '', gotin = '', tradeId = '';
  const petOf = async (token: string, species: string) => (await call('/v1/pets', { token })).body.items.find((p: { species: string }) => p.species === species)?.id as string;

  it('solo entre amigos, con mascotas propias y que al otro le falten', async () => {
    await giveStars(matiId, 30);
    force('gotin');
    await post(mati, '/v1/pets/eggs/open', { egg: 'brote' });
    force('nubita');
    await post(mati, '/v1/pets/eggs/open', { egg: 'brote' });
    nubita = await petOf(sofia, 'nubita');
    gotin = await petOf(mati, 'gotin');
    const matiNubita = await petOf(mati, 'nubita');
    expect((await post(sofia, '/v1/pets/trades', { toUserId: joseId, offerPetId: nubita, wantPetId: gotin })).status).toBe(404);
    expect((await post(sofia, '/v1/pets/trades', { toUserId: matiId, offerPetId: gotin, wantPetId: nubita })).status).toBe(404);
    // Mati already has a Nubita: Sofía can't offer hers
    expect((await post(sofia, '/v1/pets/trades', { toUserId: matiId, offerPetId: nubita, wantPetId: gotin })).status).toBe(409);
    expect(matiNubita).toBeTruthy();
    const db = await getDb();
    await db.delete(pets).where(eq(pets.id, matiNubita));
    const t = await post(sofia, '/v1/pets/trades', { toUserId: matiId, offerPetId: nubita, wantPetId: gotin });
    expect(t.status).toBe(201);
    expect(t.body).toMatchObject({ status: 'pending', toKidOk: false, fromParentOk: false, toParentOk: false });
    expect(t.body.offer.species).toBe('nubita');
    tradeId = t.body.id;
    // the same pet can't be in two open swaps
    expect((await post(sofia, '/v1/pets/trades', { toUserId: matiId, offerPetId: nubita, wantPetId: gotin })).status).toBe(409);
  });

  it('los papás no pueden aprobar antes de que el otro peque acepte; ajenos → 404', async () => {
    expect((await post(luis, `/v1/parent/pet-trades/${tradeId}/approve`)).status).toBe(409);
    expect((await post(andrea, `/v1/parent/pet-trades/${tradeId}/approve`)).status).toBe(404);
    expect((await post(sofia, `/v1/pets/trades/${tradeId}/accept`)).status).toBe(404);
    expect((await post(jose, `/v1/pets/trades/${tradeId}/accept`)).status).toBe(404);
    expect((await post(sofia, `/v1/parent/pet-trades/${tradeId}/approve`)).status).toBe(403);
  });

  it('acepta el peque, aprueban los dos papás y recién ahí cambian de dueño', async () => {
    const acc = await post(mati, `/v1/pets/trades/${tradeId}/accept`);
    expect(acc.body.toKidOk).toBe(true);
    const db = await getDb();
    const notes = await db.select().from(notifications).where(eq(notifications.type, 'pet_trade_request'));
    expect(notes.length).toBeGreaterThanOrEqual(3); // Luis, Carla, Pedro
    const inbox = await call('/v1/parent/pet-trades?status=pending', { token: luis });
    expect(inbox.body.items[0]).toMatchObject({ id: tradeId, needsMyApproval: true, myChildIds: [sofiaId] });
    expect((await call('/v1/parent/pet-trades', { token: andrea })).body.total).toBe(0);

    const a = await post(luis, `/v1/parent/pet-trades/${tradeId}/approve`);
    expect(a.body).toMatchObject({ status: 'pending', fromParentOk: true, toParentOk: false, needsMyApproval: false });
    expect((await db.select().from(pets).where(eq(pets.id, nubita)))[0]!.ownerId).toBe(sofiaId);

    const b = await post(pedro, `/v1/parent/pet-trades/${tradeId}/approve`);
    expect(b.body.status).toBe('done');
    const [n] = await db.select().from(pets).where(eq(pets.id, nubita));
    const [g] = await db.select().from(pets).where(eq(pets.id, gotin));
    expect(n).toMatchObject({ ownerId: matiId, source: 'trade' });
    expect(g).toMatchObject({ ownerId: sofiaId, source: 'trade' });
    expect(n!.meta.favorite).toBeUndefined();
    expect((await post(pedro, `/v1/parent/pet-trades/${tradeId}/approve`)).status).toBe(409);
    expect((await call('/v1/pets/trades?status=done', { token: sofia })).body.total).toBe(1);
  });

  it('rechazar, cancelar y mascotas que cambiaron antes del final', async () => {
    const mine = await petOf(sofia, 'gotin');
    const his = await petOf(mati, 'nubita');
    const t1 = (await post(sofia, '/v1/pets/trades', { toUserId: matiId, offerPetId: mine, wantPetId: his })).body.id as string;
    expect((await post(mati, `/v1/pets/trades/${t1}/cancel`)).status).toBe(404);
    expect((await post(mati, `/v1/pets/trades/${t1}/reject`)).body.status).toBe('rejected');
    expect((await post(sofia, `/v1/pets/trades/${t1}/cancel`)).status).toBe(409);

    const t2 = (await post(sofia, '/v1/pets/trades', { toUserId: matiId, offerPetId: mine, wantPetId: his })).body.id as string;
    expect((await post(sofia, `/v1/pets/trades/${t2}/cancel`)).body.status).toBe('cancelled');

    const t3 = (await post(sofia, '/v1/pets/trades', { toUserId: matiId, offerPetId: mine, wantPetId: his })).body.id as string;
    await post(mati, `/v1/pets/trades/${t3}/accept`);
    expect((await post(pedro, `/v1/parent/pet-trades/${t3}/reject`)).body.status).toBe('rejected');

    const t4 = (await post(sofia, '/v1/pets/trades', { toUserId: matiId, offerPetId: mine, wantPetId: his })).body.id as string;
    await post(mati, `/v1/pets/trades/${t4}/accept`);
    await post(luis, `/v1/parent/pet-trades/${t4}/approve`);
    const db = await getDb();
    await db.update(pets).set({ ownerId: joseId }).where(eq(pets.id, his)); // the pet left in the meantime
    const end = await post(pedro, `/v1/parent/pet-trades/${t4}/approve`);
    expect(end.body.status).toBe('cancelled');
    expect((await db.select().from(pets).where(eq(pets.id, mine)))[0]!.ownerId).toBe(sofiaId);
  });
});
