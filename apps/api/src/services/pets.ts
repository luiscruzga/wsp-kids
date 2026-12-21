/**
 * Mascotas: eggs opened with Learn stars, the kid's collection and pet swaps between friends.
 *
 * - Star balance = Learn stars ever earned (sum of `plays.stars`) − `user_economy.starsSpent`.
 * - The server decides every egg (the RNG is injectable for tests). A repeated species levels up the pet the kid has.
 * - A swap only happens when the other kid accepts AND a parent of each kid approves.
 * Everything is cosmetic: no purchases, no timers, no streaks.
 */
import { and, eq, inArray, or, sql } from 'drizzle-orm';
import type { DB } from '../db/client.js';
import { petTrades, pets, plays, userEconomy } from '../db/schema.js';
import { zonedParts } from '../lib/time.js';
import { ApiError, conflict } from '../lib/errors.js';
import { newId } from '../lib/ids.js';
import { parentIdsOf, usersMap } from './access.js';
import { EGGS, PET_RULES, PET_SPECIES, rollPet, SPECIES_BY_ID, type EggDef } from './pets-catalog.js';
import { notifyUsers } from './push.js';
import { toUser } from './serialize.js';

export type PetRow = typeof pets.$inferSelect;
export type PetTradeRow = typeof petTrades.$inferSelect;

let rng: () => number = Math.random;
/** Test hook: deterministic eggs. Pass null to go back to Math.random. */
export function setPetRng(fn: (() => number) | null) {
  rng = fn ?? Math.random;
}

export function toPet(p: PetRow) {
  const s = SPECIES_BY_ID.get(p.species);
  return {
    id: p.id,
    ownerId: p.ownerId,
    species: p.species,
    speciesName: s?.name ?? p.species,
    emoji: s?.emoji ?? '🐾',
    rarity: p.rarity,
    name: p.name,
    level: p.level,
    favorite: p.meta?.favorite === true,
    source: p.source,
    createdAt: p.createdAt.toISOString(),
  };
}
export type PetDTO = ReturnType<typeof toPet>;

export async function starsEarned(db: DB, userId: string): Promise<number> {
  const [row] = await db
    .select({ n: sql<number>`coalesce(sum(${plays.stars}), 0)` })
    .from(plays)
    .where(and(eq(plays.userId, userId), eq(plays.kind, 'learn')));
  return Number(row?.n ?? 0);
}

async function economy(db: DB, userId: string) {
  const [row] = await db.select().from(userEconomy).where(eq(userEconomy.userId, userId)).limit(1);
  return row ?? null;
}

const today = () => zonedParts().date;
const openedToday = (meta: Record<string, unknown> | undefined) => (meta?.day === today() ? Number(meta.opened ?? 0) : 0);

export async function petSummary(db: DB, userId: string) {
  const [earned, eco, owned] = await Promise.all([starsEarned(db, userId), economy(db, userId), db.select({ species: pets.species }).from(pets).where(eq(pets.ownerId, userId))]);
  const spent = eco?.starsSpent ?? 0;
  return {
    stars: { earned, spent, balance: Math.max(0, earned - spent) },
    eggs: EGGS,
    openedToday: openedToday(eco?.pets),
    dailyEggs: PET_RULES.dailyEggs,
    maxLevel: PET_RULES.maxLevel,
    owned: [...new Set(owned.map((o) => o.species))],
    totalSpecies: PET_SPECIES.length,
  };
}

/** Opens one egg. Spending is a single guarded upsert, so two fast taps can't overspend. */
export async function openEgg(db: DB, userId: string, egg: EggDef) {
  const earned = await starsEarned(db, userId);
  const eco = await economy(db, userId);
  const opened = openedToday(eco?.pets);
  if (opened >= PET_RULES.dailyEggs) throw new ApiError(429, 'rate_limited', `Hoy ya abriste ${PET_RULES.dailyEggs} huevos 🥚. ¡Mañana hay más!`);
  if (earned - (eco?.starsSpent ?? 0) < egg.price) throw conflict(`Te faltan estrellas ⭐ para este huevo. Gana más jugando en Aprender.`);

  const eggsBefore = Number(eco?.pets?.eggsOpened ?? 0);
  const petsMeta = { ...(eco?.pets ?? {}), day: today(), opened: opened + 1, eggsOpened: eggsBefore + 1 };
  const paid = await db
    .insert(userEconomy)
    .values({ userId, starsSpent: egg.price, pets: petsMeta })
    .onConflictDoUpdate({
      target: userEconomy.userId,
      // only our columns: `coinsSpent` / `tycoon` belong to another feature
      set: { starsSpent: sql`${userEconomy.starsSpent} + ${egg.price}`, pets: petsMeta, updatedAt: new Date() },
      // the egg counter is a version: two eggs at once can't both pass the daily cap
      setWhere: sql`${userEconomy.starsSpent} + ${egg.price} <= ${earned} and coalesce((${userEconomy.pets}->>'eggsOpened')::int, 0) = ${eggsBefore}`,
    })
    .returning({ starsSpent: userEconomy.starsSpent });
  if (!paid.length) {
    const now = await economy(db, userId);
    if (Number(now?.pets?.eggsOpened ?? 0) !== eggsBefore) throw conflict('Ya se estaba abriendo otro huevo 🥚. Prueba de nuevo.');
    throw conflict('Te faltan estrellas ⭐ para este huevo. Gana más jugando en Aprender.');
  }

  const species = rollPet(egg, rng);
  let pet: PetRow;
  let isNew = false;
  let leveledUp = false;
  let refunded = false;
  // one pet per species (unique index): a new one only when nobody else inserted it first
  const [born] = await db.insert(pets).values({ id: newId(), ownerId: userId, species: species.id, rarity: species.rarity, source: 'egg' }).onConflictDoNothing().returning();
  const [have] = born ? [undefined] : await db.select().from(pets).where(and(eq(pets.ownerId, userId), eq(pets.species, species.id))).limit(1);
  if (born) {
    isNew = true;
    pet = born;
  } else if (!have) {
    throw conflict('No pudimos abrir el huevo. Prueba de nuevo.');
  } else if (have.level < PET_RULES.maxLevel) {
    leveledUp = true;
    [pet] = (await db.update(pets).set({ level: sql`least(${pets.level} + 1, ${PET_RULES.maxLevel})` }).where(eq(pets.id, have.id)).returning()) as [PetRow];
  } else {
    // already at the top level: the egg costs nothing
    refunded = true;
    pet = have;
    await db.update(userEconomy).set({ starsSpent: sql`greatest(0, ${userEconomy.starsSpent} - ${egg.price})` }).where(eq(userEconomy.userId, userId));
  }
  return { pet: toPet(pet), isNew, leveledUp, refunded, egg: egg.id, summary: await petSummary(db, userId) };
}

// ───────────────────────── trades ─────────────────────────

export async function tradeDtos(db: DB, rows: PetTradeRow[]) {
  const umap = await usersMap(db, rows.flatMap((r) => [r.fromUserId, r.toUserId]));
  const ids = [...new Set(rows.flatMap((r) => [r.offerPetId, r.wantPetId]))];
  const petRows = ids.length ? await db.select().from(pets).where(inArray(pets.id, ids)) : [];
  const pmap = new Map(petRows.map((p) => [p.id, p]));
  return rows.map((r) => ({
    id: r.id,
    from: umap.get(r.fromUserId) ? toUser(umap.get(r.fromUserId)!) : null,
    to: umap.get(r.toUserId) ? toUser(umap.get(r.toUserId)!) : null,
    offer: pmap.get(r.offerPetId) ? toPet(pmap.get(r.offerPetId)!) : null,
    want: pmap.get(r.wantPetId) ? toPet(pmap.get(r.wantPetId)!) : null,
    status: r.status,
    toKidOk: r.toKidOk,
    fromParentOk: r.fromParentOk,
    toParentOk: r.toParentOk,
    createdAt: r.createdAt.toISOString(),
    updatedAt: r.updatedAt.toISOString(),
  }));
}
export type PetTradeDTO = Awaited<ReturnType<typeof tradeDtos>>[number];

/** Ids of the pets that are part of a still-open swap (they can't join another one). */
export async function petsInOpenTrades(db: DB, petIds: string[]): Promise<Set<string>> {
  if (!petIds.length) return new Set();
  const rows = await db
    .select({ a: petTrades.offerPetId, b: petTrades.wantPetId })
    .from(petTrades)
    .where(and(eq(petTrades.status, 'pending'), or(inArray(petTrades.offerPetId, petIds), inArray(petTrades.wantPetId, petIds))));
  const busy = new Set<string>();
  for (const r of rows) {
    if (petIds.includes(r.a)) busy.add(r.a);
    if (petIds.includes(r.b)) busy.add(r.b);
  }
  return busy;
}

const petLabel = (p: PetRow | undefined) => {
  const s = p ? SPECIES_BY_ID.get(p.species) : undefined;
  return s ? `${s.emoji} ${p?.name || s.name}` : 'una mascota';
};

/** Tells the parents of both kids that a swap is waiting for them. */
export async function notifyParentsOfTrade(db: DB, trade: PetTradeRow) {
  const umap = await usersMap(db, [trade.fromUserId, trade.toUserId]);
  const parents = await parentIdsOf(db, [trade.fromUserId, trade.toUserId]);
  const [offer] = await db.select().from(pets).where(eq(pets.id, trade.offerPetId)).limit(1);
  const [want] = await db.select().from(pets).where(eq(pets.id, trade.wantPetId)).limit(1);
  const from = umap.get(trade.fromUserId)?.displayName ?? 'Un peque';
  const to = umap.get(trade.toUserId)?.displayName ?? 'un amigo';
  const all = [...new Set([...(parents.get(trade.fromUserId) ?? []), ...(parents.get(trade.toUserId) ?? [])])];
  await notifyUsers(db, all, {
    type: 'pet_trade_request',
    title: '🐾 Intercambio de mascotas por aprobar',
    body: `${from} quiere cambiar ${petLabel(offer)} por ${petLabel(want)} de ${to}. Son mascotas del juego, sin dinero.`,
    data: { tradeId: trade.id },
  });
}

/**
 * Swaps the owners once everything is approved. The claim (`pending` → `done`) and the swap are
 * single guarded statements; the swap re-checks that both pets still belong to their kids.
 * Returns the final row (done or cancelled) or null when nothing was ready.
 */
export async function finalizeTrade(db: DB, tradeId: string): Promise<PetTradeRow | null> {
  const [claimed] = await db
    .update(petTrades)
    .set({ status: 'done', updatedAt: new Date() })
    .where(and(eq(petTrades.id, tradeId), eq(petTrades.status, 'pending'), eq(petTrades.toKidOk, true), eq(petTrades.fromParentOk, true), eq(petTrades.toParentOk, true)))
    .returning();
  if (!claimed) return null;
  const { offerPetId: offer, wantPetId: want, fromUserId: from, toUserId: to } = claimed;

  // nobody may end up with two pets of the same species
  const [offerPet] = await db.select().from(pets).where(eq(pets.id, offer)).limit(1);
  const [wantPet] = await db.select().from(pets).where(eq(pets.id, want)).limit(1);
  let ok = !!offerPet && !!wantPet && offerPet.ownerId === from && wantPet.ownerId === to;
  if (ok) {
    const clash = await db
      .select({ id: pets.id })
      .from(pets)
      .where(or(and(eq(pets.ownerId, to), eq(pets.species, offerPet!.species)), and(eq(pets.ownerId, from), eq(pets.species, wantPet!.species))))
      .limit(1);
    ok = clash.length === 0;
  }
  let swapped: { id: string }[] = [];
  if (ok) {
    // a pet hatched meanwhile can still clash: the unique index refuses it and the trade is cancelled below
    swapped = await db
      .update(pets)
      .set({
        ownerId: sql`case when ${pets.id} = ${offer} then ${to} else ${from} end`,
        source: 'trade',
        meta: sql`${pets.meta} - 'favorite'`,
      })
      .where(
        and(
          inArray(pets.id, [offer, want]),
          sql`(select count(*) from pets p2 where (p2.id = ${offer} and p2.owner_id = ${from}) or (p2.id = ${want} and p2.owner_id = ${to})) = 2`,
        ),
      )
      .returning({ id: pets.id })
      .catch(() => []);
  }
  if (swapped.length !== 2) {
    const [row] = await db.update(petTrades).set({ status: 'cancelled', meta: { ...claimed.meta, reason: 'pets_changed' }, updatedAt: new Date() }).where(eq(petTrades.id, tradeId)).returning();
    await notifyUsers(db, [from, to], { type: 'pet_trade_cancelled', title: '🐾 El intercambio no se pudo hacer', body: 'Alguna de las mascotas ya no estaba disponible. Pueden proponer otro.', data: { tradeId } }, false);
    return row ?? null;
  }
  await notifyUsers(db, [from, to], { type: 'pet_trade_done', title: '🎉 ¡Intercambio listo!', body: `${petLabel(offerPet)} y ${petLabel(wantPet)} cambiaron de casa. ¡Cuídalas mucho!`, data: { tradeId } });
  return claimed;
}
