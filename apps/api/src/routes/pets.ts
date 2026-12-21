import { Hono } from 'hono';
import { and, asc, count, desc, eq, inArray, or } from 'drizzle-orm';
import { z } from 'zod';
import { requireRole } from '../auth/middleware.js';
import type { DB } from '../db/client.js';
import { petTrades, pets, type UserRow } from '../db/schema.js';
import { audit } from '../lib/audit.js';
import { ApiError, conflict, inappropriate, notFound } from '../lib/errors.js';
import { body, param, query, zBool, zId } from '../lib/http.js';
import { newId } from '../lib/ids.js';
import { offsetOf, paged, pageQuery } from '../lib/pagination.js';
import { rateLimit } from '../lib/rate-limit.js';
import { analyze } from '../moderation/index.js';
import { refreshTerms } from '../services/messages.js';
import { approvedFriendIds, childIdsOf, requireChildOf } from '../services/access.js';
import { EGG_BY_ID, PET_RULES, SPECIES_BY_ID } from '../services/pets-catalog.js';
import { finalizeTrade, notifyParentsOfTrade, openEgg, petSummary, petsInOpenTrades, toPet, tradeDtos, type PetTradeRow } from '../services/pets.js';
import { notifyUsers } from '../services/push.js';
import type { AppEnv } from '../types.js';

const PAGE = { page: pageQuery.page, pageSize: z.coerce.number().int().min(1).max(50).default(50), order: pageQuery.order };
const petsQuery = z.object({ ...PAGE, sort: z.enum(['createdAt', 'level', 'rarity']).default('createdAt') }).strict();
const tradesQuery = z.object({ ...PAGE, status: z.enum(['pending', 'done', 'rejected', 'cancelled']).optional() }).strict();

async function listPets(db: DB, ownerId: string, q: z.infer<typeof petsQuery>) {
  const where = eq(pets.ownerId, ownerId);
  const col = q.sort === 'level' ? pets.level : q.sort === 'rarity' ? pets.rarity : pets.createdAt;
  const [{ total }] = (await db.select({ total: count() }).from(pets).where(where)) as [{ total: number }];
  const rows = await db
    .select()
    .from(pets)
    .where(where)
    .orderBy(q.order === 'asc' ? asc(col) : desc(col), asc(pets.id))
    .limit(q.pageSize)
    .offset(offsetOf(q.page, q.pageSize));
  return paged(rows.map(toPet), Number(total), q.page, q.pageSize);
}

/** Mascotas (kids only). */
export const petRoutes = new Hono<AppEnv>();
petRoutes.use('/pets/*', requireRole('child'));
petRoutes.use('/pets', requireRole('child'));

petRoutes.get('/pets', async (c) => c.json(await listPets(c.get('db'), c.get('user').id, query(c, petsQuery))));

petRoutes.get('/pets/summary', async (c) => c.json(await petSummary(c.get('db'), c.get('user').id)));

petRoutes.post('/pets/eggs/open', rateLimit('pets-egg', 20, 60_000), async (c) => {
  const input = await body(c, z.object({ egg: z.enum(['brote', 'brillante', 'cometa']) }).strict());
  const db = c.get('db');
  const user = c.get('user');
  const result = await openEgg(db, user.id, EGG_BY_ID.get(input.egg)!);
  await audit(db, user.id, 'pets.egg', { type: 'pet', id: result.pet.id }, { egg: input.egg, species: result.pet.species, isNew: result.isNew }, c.get('ip'));
  return c.json(result, 201);
});

// ───────────── trades (declared before /pets/:id) ─────────────

const mineWhere = (userId: string) => or(eq(petTrades.fromUserId, userId), eq(petTrades.toUserId, userId));

petRoutes.get('/pets/trades', async (c) => {
  const db = c.get('db');
  const user = c.get('user');
  const q = query(c, tradesQuery);
  const where = and(mineWhere(user.id), q.status ? eq(petTrades.status, q.status) : undefined);
  const [{ total }] = (await db.select({ total: count() }).from(petTrades).where(where)) as [{ total: number }];
  const rows = await db
    .select()
    .from(petTrades)
    .where(where)
    .orderBy(q.order === 'asc' ? asc(petTrades.createdAt) : desc(petTrades.createdAt))
    .limit(q.pageSize)
    .offset(offsetOf(q.page, q.pageSize));
  return c.json(paged(await tradeDtos(db, rows), Number(total), q.page, q.pageSize));
});

petRoutes.post('/pets/trades', rateLimit('pets-trade', 10, 60_000), async (c) => {
  const db = c.get('db');
  const user = c.get('user');
  const input = await body(c, z.object({ toUserId: zId, offerPetId: zId, wantPetId: zId }).strict());
  if (input.toUserId === user.id || !(await approvedFriendIds(db, user.id)).includes(input.toUserId)) throw notFound('Amigo/a');
  const [offer] = await db.select().from(pets).where(and(eq(pets.id, input.offerPetId), eq(pets.ownerId, user.id))).limit(1);
  const [want] = await db.select().from(pets).where(and(eq(pets.id, input.wantPetId), eq(pets.ownerId, input.toUserId))).limit(1);
  if (!offer || !want) throw notFound('Mascota');

  const [{ open }] = (await db
    .select({ open: count() })
    .from(petTrades)
    .where(and(eq(petTrades.fromUserId, user.id), eq(petTrades.status, 'pending')))) as [{ open: number }];
  if (Number(open) >= PET_RULES.maxOpenTrades) throw conflict(`Ya tienes ${PET_RULES.maxOpenTrades} intercambios esperando. Espera a que se resuelva alguno.`);
  const busy = await petsInOpenTrades(db, [offer.id, want.id]);
  if (busy.size) throw conflict('Una de esas mascotas ya está en otro intercambio.');
  const clash = await db
    .select({ id: pets.id })
    .from(pets)
    .where(or(and(eq(pets.ownerId, input.toUserId), eq(pets.species, offer.species)), and(eq(pets.ownerId, user.id), eq(pets.species, want.species))))
    .limit(1);
  if (clash.length) throw conflict('Solo se pueden cambiar mascotas que al otro le faltan en su álbum.');

  const [row] = (await db.insert(petTrades).values({ id: newId(), fromUserId: user.id, toUserId: input.toUserId, offerPetId: offer.id, wantPetId: want.id }).returning()) as [PetTradeRow];
  const s = SPECIES_BY_ID.get(offer.species);
  await notifyUsers(db, [input.toUserId], { type: 'pet_trade', title: '🐾 ¡Te proponen un intercambio!', body: `${user.displayName} te ofrece ${s?.emoji ?? ''} ${offer.name || s?.name || 'una mascota'}. ¿Aceptas?`, data: { tradeId: row.id } });
  await audit(db, user.id, 'pets.trade.create', { type: 'pet_trade', id: row.id }, undefined, c.get('ip'));
  return c.json((await tradeDtos(db, [row]))[0], 201);
});

async function myTrade(db: DB, user: UserRow, id: string) {
  const [t] = await db.select().from(petTrades).where(and(eq(petTrades.id, id), mineWhere(user.id))).limit(1);
  if (!t) throw notFound('Intercambio');
  return t;
}
const stillOpen = (t: PetTradeRow) => {
  if (t.status !== 'pending') throw conflict('Ese intercambio ya se cerró.');
};

petRoutes.post('/pets/trades/:id/accept', async (c) => {
  const db = c.get('db');
  const user = c.get('user');
  const t = await myTrade(db, user, param(c, 'id'));
  if (t.toUserId !== user.id) throw notFound('Intercambio');
  stillOpen(t);
  if (!(await approvedFriendIds(db, user.id)).includes(t.fromUserId)) throw conflict('Ya no son amigos en Pandi, así que este intercambio no se puede hacer.');
  if (t.toKidOk) throw conflict('Ya aceptaste. Falta que lo aprueben los papás.');
  const [row] = await db.update(petTrades).set({ toKidOk: true, updatedAt: new Date() }).where(and(eq(petTrades.id, t.id), eq(petTrades.status, 'pending'))).returning();
  if (!row) throw conflict('Ese intercambio ya se cerró.');
  await notifyUsers(db, [t.fromUserId], { type: 'pet_trade', title: '🐾 ¡Aceptaron tu intercambio!', body: `${user.displayName} dijo que sí. Ahora falta que lo aprueben los papás.`, data: { tradeId: t.id } }, false);
  await notifyParentsOfTrade(db, row);
  return c.json((await tradeDtos(db, [row]))[0]);
});

for (const action of ['reject', 'cancel'] as const) {
  petRoutes.post(`/pets/trades/:id/${action}`, async (c) => {
    const db = c.get('db');
    const user = c.get('user');
    const t = await myTrade(db, user, param(c, 'id'));
    // reject = the kid who received it · cancel = the kid who proposed it
    if ((action === 'reject' ? t.toUserId : t.fromUserId) !== user.id) throw notFound('Intercambio');
    stillOpen(t);
    const [row] = await db
      .update(petTrades)
      .set({ status: action === 'reject' ? 'rejected' : 'cancelled', updatedAt: new Date() })
      .where(and(eq(petTrades.id, t.id), eq(petTrades.status, 'pending')))
      .returning();
    if (!row) throw conflict('Ese intercambio ya se cerró.');
    const other = action === 'reject' ? t.fromUserId : t.toUserId;
    await notifyUsers(
      db,
      [other],
      { type: 'pet_trade', title: action === 'reject' ? '🐾 Esta vez no' : '🐾 Intercambio cancelado', body: action === 'reject' ? `${user.displayName} prefirió quedarse con su mascota.` : `${user.displayName} canceló el intercambio.`, data: { tradeId: t.id } },
      false,
    );
    return c.json((await tradeDtos(db, [row]))[0]);
  });
}

petRoutes.patch('/pets/:id', async (c) => {
  const db = c.get('db');
  const user = c.get('user');
  const input = await body(c, z.object({ name: z.string().trim().max(PET_RULES.nameMax).nullable().optional(), favorite: zBool.optional() }).strict());
  const [pet] = await db.select().from(pets).where(and(eq(pets.id, param(c, 'id')), eq(pets.ownerId, user.id))).limit(1);
  if (!pet) throw notFound('Mascota');
  const patch: Partial<typeof pets.$inferInsert> = {};
  if (input.name !== undefined) {
    const name = input.name?.trim() || null;
    if (name) await refreshTerms(db);
    if (name && analyze(name).flagged) throw inappropriate('Ese nombre no se puede usar en Pandi. ¡Prueba con otro! 🙂');
    patch.name = name;
  }
  if (input.favorite !== undefined) patch.meta = { ...pet.meta, favorite: input.favorite };
  if (!Object.keys(patch).length) return c.json(toPet(pet));
  const [row] = await db.update(pets).set(patch).where(and(eq(pets.id, pet.id), eq(pets.ownerId, user.id))).returning();
  if (!row) throw notFound('Mascota');
  return c.json(toPet(row));
});

/** A friend's collection (approved friends only; otherwise 404). */
export const friendPetRoutes = new Hono<AppEnv>();
friendPetRoutes.get('/users/:id/pets', requireRole('child'), async (c) => {
  const db = c.get('db');
  const user = c.get('user');
  const id = param(c, 'id');
  if (id !== user.id && !(await approvedFriendIds(db, user.id)).includes(id)) throw notFound('Amigo/a');
  return c.json(await listPets(db, id, query(c, petsQuery)));
});

// ───────────── parents ─────────────

export const parentPetRoutes = new Hono<AppEnv>();
parentPetRoutes.use('/pet-trades/*', requireRole('parent', 'admin'));
parentPetRoutes.use('/pet-trades', requireRole('parent', 'admin'));

async function parentDtos(db: DB, rows: PetTradeRow[], kids: string[]) {
  const slim = (u: { id: string; displayName: string; avatarUrl: string | null } | null) => (u ? { id: u.id, displayName: u.displayName, avatarUrl: u.avatarUrl } : null);
  const dtos = (await tradeDtos(db, rows)).map((d) => ({ ...d, from: slim(d.from), to: slim(d.to) }));
  return dtos.map((d, i) => {
    const r = rows[i]!;
    const mineFrom = kids.includes(r.fromUserId);
    const mineTo = kids.includes(r.toUserId);
    return {
      ...d,
      /** Which side(s) are this parent's children. */
      myChildIds: [mineFrom ? r.fromUserId : null, mineTo ? r.toUserId : null].filter((x): x is string => !!x),
      needsMyApproval: r.status === 'pending' && r.toKidOk && ((mineFrom && !r.fromParentOk) || (mineTo && !r.toParentOk)),
    };
  });
}

parentPetRoutes.get('/pet-trades', async (c) => {
  const db = c.get('db');
  const kids = await childIdsOf(db, c.get('user').id);
  const q = query(c, tradesQuery);
  if (!kids.length) return c.json(paged([], 0, q.page, q.pageSize));
  const where = and(or(inArray(petTrades.fromUserId, kids), inArray(petTrades.toUserId, kids)), q.status ? eq(petTrades.status, q.status) : undefined);
  const [{ total }] = (await db.select({ total: count() }).from(petTrades).where(where)) as [{ total: number }];
  const rows = await db
    .select()
    .from(petTrades)
    .where(where)
    .orderBy(q.order === 'asc' ? asc(petTrades.createdAt) : desc(petTrades.createdAt))
    .limit(q.pageSize)
    .offset(offsetOf(q.page, q.pageSize));
  return c.json(paged(await parentDtos(db, rows, kids), Number(total), q.page, q.pageSize));
});

for (const action of ['approve', 'reject'] as const) {
  parentPetRoutes.post(`/pet-trades/:id/${action}`, async (c) => {
    const db = c.get('db');
    const user = c.get('user');
    const kids = await childIdsOf(db, user.id);
    const [t] = await db.select().from(petTrades).where(eq(petTrades.id, param(c, 'id'))).limit(1);
    const mineFrom = !!t && kids.includes(t.fromUserId);
    const mineTo = !!t && kids.includes(t.toUserId);
    if (!t || (!mineFrom && !mineTo)) throw notFound('Intercambio');
    stillOpen(t);
    if (action === 'reject') {
      const [row] = await db
        .update(petTrades)
        .set({ status: 'rejected', meta: { ...t.meta, rejectedByParent: true }, updatedAt: new Date() })
        .where(and(eq(petTrades.id, t.id), eq(petTrades.status, 'pending')))
        .returning();
      if (!row) throw conflict('Ese intercambio ya se cerró.');
      await notifyUsers(db, [t.fromUserId, t.toUserId], { type: 'pet_trade', title: '🐾 El intercambio no se aprobó', body: 'Los papás prefirieron que cada mascota se quede en su casa por ahora.', data: { tradeId: t.id } }, false);
      await audit(db, user.id, 'pets.trade.reject', { type: 'pet_trade', id: t.id }, undefined, c.get('ip'));
      return c.json((await parentDtos(db, [row], kids))[0]);
    }
    if (!t.toKidOk) throw new ApiError(409, 'conflict', 'El otro peque todavía no acepta el intercambio.');
    const [row] = await db
      .update(petTrades)
      .set({ ...(mineFrom ? { fromParentOk: true } : {}), ...(mineTo ? { toParentOk: true } : {}), updatedAt: new Date() })
      .where(and(eq(petTrades.id, t.id), eq(petTrades.status, 'pending')))
      .returning();
    if (!row) throw conflict('Ese intercambio ya se cerró.');
    await audit(db, user.id, 'pets.trade.approve', { type: 'pet_trade', id: t.id }, undefined, c.get('ip'));
    const final = (await finalizeTrade(db, t.id)) ?? row;
    return c.json((await parentDtos(db, [final], kids))[0]);
  });
}

/** A child's collection, for their parents (someone else's child → 404). */
parentPetRoutes.get('/children/:id/pets', async (c) => {
  const db = c.get('db');
  const child = await requireChildOf(db, c.get('user'), param(c, 'id'));
  const page = await listPets(db, child.id, query(c, petsQuery));
  return c.json({ ...page, summary: await petSummary(db, child.id) });
});
