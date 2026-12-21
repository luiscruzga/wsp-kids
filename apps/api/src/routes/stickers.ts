import { Hono } from 'hono';
import { and, count, desc, eq, inArray, or, sql } from 'drizzle-orm';
import { z } from 'zod';
import { media, messages, stickerFavorites, stickerPackSaves, stickerPacks, stickers } from '../db/schema.js';
import { badRequest, conflict, disabled, forbidden, notFound } from '../lib/errors.js';
import { body, param, query } from '../lib/http.js';
import { newId } from '../lib/ids.js';
import { offsetOf, paged } from '../lib/pagination.js';
import { rateLimit } from '../lib/rate-limit.js';
import { getSettings, requireChildOf, requireRoomMember } from '../services/access.js';
import {
  buildPacks,
  defaultPack,
  isBuiltinSticker,
  MAX_FAVORITES,
  MAX_PACKS,
  MAX_STICKERS_PER_PACK,
  moderateStickerText,
  packOrder,
  packSize,
  requirePackAccess,
  requireUsableSticker,
  toCustomSticker,
} from '../services/stickers.js';
import type { AppEnv } from '../types.js';

export const stickerRoutes = new Hono<AppEnv>();

const zEmoji = z.string().trim().min(1).max(16);
const zName = z.string().trim().min(1).max(40);
const pageQ = z
  .object({
    page: z.coerce.number().int().min(1).max(10000).default(1),
    pageSize: z.coerce.number().int().min(1).max(50).default(20),
    sort: z.enum(['createdAt', 'name']).default('createdAt'),
    order: z.enum(['asc', 'desc']).default('desc'),
  })
  .strict();

async function assertKidCanImages(db: Parameters<typeof getSettings>[0], user: { id: string; role: string }) {
  if (user.role !== 'child') return;
  const s = await getSettings(db, user.id);
  if (!s.canImages) throw disabled('Tus papás desactivaron las imágenes, así que no puedes guardar stickers');
}

/** My library: own packs + packs I saved. */
stickerRoutes.get('/stickers/packs', async (c) => {
  const db = c.get('db');
  const user = c.get('user');
  const q = query(c, pageQ);
  const savedIds = (await db.select({ id: stickerPackSaves.packId }).from(stickerPackSaves).where(eq(stickerPackSaves.userId, user.id))).map((r) => r.id);
  const where = savedIds.length ? or(eq(stickerPacks.ownerId, user.id), inArray(stickerPacks.id, savedIds)) : eq(stickerPacks.ownerId, user.id);
  const [{ n }] = (await db.select({ n: count() }).from(stickerPacks).where(where)) as [{ n: number }];
  const rows = await db
    .select()
    .from(stickerPacks)
    .where(where)
    .orderBy(desc(stickerPacks.isDefault), packOrder(q.sort, q.order))
    .limit(q.pageSize)
    .offset(offsetOf(q.page, q.pageSize));
  return c.json(paged(await buildPacks(db, rows, user.id, c.get('origin')), Number(n), q.page, q.pageSize));
});

stickerRoutes.post('/stickers/packs', rateLimit('sticker-pack', 20, 60_000), async (c) => {
  const db = c.get('db');
  const user = c.get('user');
  const input = await body(c, z.object({ name: zName, emoji: zEmoji.optional() }).strict());
  const name = moderateStickerText(input.name, 'Ese nombre')!;
  const [{ n }] = (await db.select({ n: count() }).from(stickerPacks).where(eq(stickerPacks.ownerId, user.id))) as [{ n: number }];
  if (Number(n) >= MAX_PACKS) throw conflict(`Puedes tener hasta ${MAX_PACKS} packs`);
  const [p] = await db.insert(stickerPacks).values({ id: newId(), ownerId: user.id, name, emoji: input.emoji ?? '🎨' }).returning();
  return c.json((await buildPacks(db, [p!], user.id, c.get('origin')))[0], 201);
});

stickerRoutes.get('/stickers/packs/:id', async (c) => {
  const db = c.get('db');
  const user = c.get('user');
  const p = await requirePackAccess(db, user, param(c, 'id'));
  return c.json((await buildPacks(db, [p], user.id, c.get('origin')))[0]);
});

stickerRoutes.patch('/stickers/packs/:id', async (c) => {
  const db = c.get('db');
  const user = c.get('user');
  const input = await body(c, z.object({ name: zName.optional(), emoji: zEmoji.optional() }).strict());
  const [p] = await db.select().from(stickerPacks).where(eq(stickerPacks.id, param(c, 'id'))).limit(1);
  if (!p || p.ownerId !== user.id) throw notFound('Pack');
  const patch: Partial<typeof stickerPacks.$inferInsert> = { updatedAt: new Date() };
  if (input.name) patch.name = moderateStickerText(input.name, 'Ese nombre')!;
  if (input.emoji) patch.emoji = input.emoji;
  const [updated] = await db.update(stickerPacks).set(patch).where(eq(stickerPacks.id, p.id)).returning();
  return c.json((await buildPacks(db, [updated!], user.id, c.get('origin')))[0]);
});

/** Owner: deletes the pack (stickers already sent stay in the chats). Others: removes it from their library. */
stickerRoutes.delete('/stickers/packs/:id', async (c) => {
  const db = c.get('db');
  const user = c.get('user');
  const id = param(c, 'id');
  const [p] = await db.select().from(stickerPacks).where(eq(stickerPacks.id, id)).limit(1);
  if (p && p.ownerId === user.id) {
    await db.delete(stickerPacks).where(eq(stickerPacks.id, id));
    return c.json({ ok: true });
  }
  const removed = await db
    .delete(stickerPackSaves)
    .where(and(eq(stickerPackSaves.userId, user.id), eq(stickerPackSaves.packId, id)))
    .returning();
  if (!removed.length) throw notFound('Pack');
  return c.json({ ok: true });
});

/** Add a pack shared in a chat to my library. */
stickerRoutes.post('/stickers/packs/:id/save', async (c) => {
  const db = c.get('db');
  const user = c.get('user');
  const p = await requirePackAccess(db, user, param(c, 'id'));
  if (p.ownerId === user.id) throw badRequest('Este pack ya es tuyo');
  await assertKidCanImages(db, user);
  await db.insert(stickerPackSaves).values({ userId: user.id, packId: p.id }).onConflictDoNothing();
  return c.json((await buildPacks(db, [p], user.id, c.get('origin')))[0]);
});

/** Create a custom sticker from an image uploaded with `POST /v1/media { purpose: 'sticker' }`. */
stickerRoutes.post('/stickers', rateLimit('sticker-create', 30, 60_000), async (c) => {
  const db = c.get('db');
  const user = c.get('user');
  const input = await body(
    c,
    z
      .object({
        mediaId: z.string().uuid(),
        packId: z.string().uuid().optional(),
        text: z.string().max(80).optional(),
        emoji: zEmoji.optional(),
      })
      .strict(),
  );
  await assertKidCanImages(db, user);
  const [m] = await db.select().from(media).where(eq(media.id, input.mediaId)).limit(1);
  if (!m || m.ownerId !== user.id || m.kind !== 'sticker') throw notFound('Imagen');
  const text = moderateStickerText(input.text, 'El texto del sticker');
  let pack;
  if (input.packId) {
    [pack] = await db.select().from(stickerPacks).where(eq(stickerPacks.id, input.packId)).limit(1);
    if (!pack || pack.ownerId !== user.id) throw notFound('Pack');
  } else pack = await defaultPack(db, user);
  if ((await packSize(db, pack.id)) >= MAX_STICKERS_PER_PACK) throw conflict(`El pack ya tiene ${MAX_STICKERS_PER_PACK} stickers. ¡Crea otro pack!`);
  const [s] = await db
    .insert(stickers)
    .values({ id: newId(), packId: pack.id, ownerId: user.id, mediaId: m.id, text, emoji: input.emoji ?? null })
    .returning();
  await db.update(stickerPacks).set({ updatedAt: new Date() }).where(eq(stickerPacks.id, pack.id));
  return c.json(toCustomSticker(s!, c.get('origin')), 201);
});

stickerRoutes.delete('/stickers/:id', async (c) => {
  const db = c.get('db');
  const user = c.get('user');
  const [s] = await db.select().from(stickers).where(eq(stickers.id, param(c, 'id'))).limit(1);
  if (!s) throw notFound('Sticker');
  const [p] = await db.select().from(stickerPacks).where(eq(stickerPacks.id, s.packId)).limit(1);
  if (!p || p.ownerId !== user.id) throw notFound('Sticker');
  await db.delete(stickers).where(eq(stickers.id, s.id));
  await db.delete(stickerFavorites).where(and(eq(stickerFavorites.userId, user.id), eq(stickerFavorites.ref, s.id)));
  return c.json({ ok: true });
});

/** "Guardar sticker": copy a custom sticker received in a chat into my "Mis stickers". */
stickerRoutes.post('/stickers/save', async (c) => {
  const db = c.get('db');
  const user = c.get('user');
  const input = await body(c, z.object({ messageId: z.string().uuid() }).strict());
  const [msg] = await db.select().from(messages).where(eq(messages.id, input.messageId)).limit(1);
  if (!msg) throw notFound('Mensaje');
  await requireRoomMember(db, msg.roomId, user.id);
  if (msg.kind !== 'sticker' || !msg.meta?.stickerId || !msg.meta.mediaId) throw badRequest('Ese mensaje no tiene un sticker para guardar');
  await assertKidCanImages(db, user);
  const pack = await defaultPack(db, user);
  const mine = await db
    .select()
    .from(stickers)
    .innerJoin(stickerPacks, eq(stickerPacks.id, stickers.packId))
    .where(and(eq(stickerPacks.ownerId, user.id), eq(stickers.mediaId, msg.meta.mediaId)))
    .limit(1);
  if (mine[0]) return c.json(toCustomSticker(mine[0].stickers, c.get('origin')));
  if ((await packSize(db, pack.id)) >= MAX_STICKERS_PER_PACK) throw conflict(`"Mis stickers" ya tiene ${MAX_STICKERS_PER_PACK} stickers. ¡Crea otro pack!`);
  const [src] = await db.select().from(stickers).where(eq(stickers.id, msg.meta.stickerId)).limit(1);
  const [m] = await db.select({ id: media.id }).from(media).where(eq(media.id, msg.meta.mediaId)).limit(1);
  if (!m) throw notFound('Sticker');
  const [s] = await db
    .insert(stickers)
    .values({ id: newId(), packId: pack.id, ownerId: user.id, mediaId: m.id, text: src?.text ?? null, emoji: src?.emoji ?? null, sourceStickerId: msg.meta.stickerId })
    .returning();
  return c.json(toCustomSticker(s!, c.get('origin')), 201);
});

stickerRoutes.get('/stickers/favorites', async (c) => {
  const db = c.get('db');
  const user = c.get('user');
  const q = query(c, z.object({ page: pageQ.shape.page, pageSize: pageQ.shape.pageSize }).strict());
  const [{ n }] = (await db.select({ n: count() }).from(stickerFavorites).where(eq(stickerFavorites.userId, user.id))) as [{ n: number }];
  const rows = await db
    .select()
    .from(stickerFavorites)
    .where(eq(stickerFavorites.userId, user.id))
    .orderBy(desc(stickerFavorites.createdAt))
    .limit(q.pageSize)
    .offset(offsetOf(q.page, q.pageSize));
  const customIds = rows.map((r) => r.ref).filter((r) => !isBuiltinSticker(r));
  const custom = customIds.length ? await db.select().from(stickers).where(inArray(stickers.id, customIds)) : [];
  const byId = new Map(custom.map((s) => [s.id, s]));
  const origin = c.get('origin');
  const items = rows.map((r) => {
    const s = byId.get(r.ref);
    return { ref: r.ref, createdAt: r.createdAt.toISOString(), sticker: s ? toCustomSticker(s, origin) : null };
  });
  return c.json(paged(items, Number(n), q.page, q.pageSize));
});

stickerRoutes.put('/stickers/favorites', async (c) => {
  const db = c.get('db');
  const user = c.get('user');
  const input = await body(c, z.object({ ref: z.string().min(1).max(64), favorite: z.boolean() }).strict());
  const builtin = isBuiltinSticker(input.ref);
  if (!builtin && !z.string().uuid().safeParse(input.ref).success) throw badRequest('Sticker inválido');
  if (!input.favorite) {
    await db.delete(stickerFavorites).where(and(eq(stickerFavorites.userId, user.id), eq(stickerFavorites.ref, input.ref)));
    return c.json({ ok: true, favorite: false });
  }
  if (!builtin) await requireUsableSticker(db, user, input.ref);
  const [{ n }] = (await db.select({ n: count() }).from(stickerFavorites).where(eq(stickerFavorites.userId, user.id))) as [{ n: number }];
  if (Number(n) >= MAX_FAVORITES) throw conflict(`Puedes tener hasta ${MAX_FAVORITES} favoritos`);
  await db.insert(stickerFavorites).values({ userId: user.id, ref: input.ref }).onConflictDoNothing();
  return c.json({ ok: true, favorite: true });
});

/** Parents: stickers created or saved by their child (like images, they can always see them). */
stickerRoutes.get('/parent/children/:id/stickers', async (c) => {
  const db = c.get('db');
  const user = c.get('user');
  if (user.role === 'child') throw forbidden();
  const child = await requireChildOf(db, user, param(c, 'id'));
  const q = query(c, z.object({ page: pageQ.shape.page, pageSize: pageQ.shape.pageSize }).strict());
  const where = eq(stickers.ownerId, child.id);
  const [{ n }] = (await db.select({ n: count() }).from(stickers).where(where)) as [{ n: number }];
  const rows = await db
    .select({ s: stickers, packName: stickerPacks.name, fromChat: sql<boolean>`${stickers.sourceStickerId} is not null` })
    .from(stickers)
    .innerJoin(stickerPacks, eq(stickerPacks.id, stickers.packId))
    .where(where)
    .orderBy(desc(stickers.createdAt))
    .limit(q.pageSize)
    .offset(offsetOf(q.page, q.pageSize));
  const origin = c.get('origin');
  return c.json(paged(rows.map((r) => ({ ...toCustomSticker(r.s, origin), packName: r.packName, savedFromChat: Boolean(r.fromChat) })), Number(n), q.page, q.pageSize));
});
