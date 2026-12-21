/**
 * Shared creations (Taller games + Mundo Pandi worlds): publish for approved friends, like, remix, play.
 * The kid's device stays the source of truth; the server keeps the published copy.
 * Authorization: see services/creations.ts (owner · parents/admin · approved friends when `shared`; else 404).
 */
import { Hono } from 'hono';
import { and, asc, count, desc, eq, inArray, sql } from 'drizzle-orm';
import { z } from 'zod';
import { creationLikes, creationVisits, creations } from '../db/schema.js';
import { conflict, forbidden } from '../lib/errors.js';
import { body, param, query } from '../lib/http.js';
import { newId } from '../lib/ids.js';
import { likeEscape, offsetOf, paged } from '../lib/pagination.js';
import { rateLimit } from '../lib/rate-limit.js';
import { approvedFriendIds, requireChildOf } from '../services/access.js';
import {
  assertTextsOk,
  assertThumb,
  cleanCreationData,
  loadOwnCreation,
  loadVisibleCreation,
  MAX_CREATIONS_PER_USER,
  serializeCreations,
  TITLE_MAX,
} from '../services/creations.js';
import type { AppEnv } from '../types.js';

const zTitle = z.string().trim().min(1).max(TITLE_MAX);
const zEmoji = z
  .string()
  .trim()
  .min(1)
  .max(16)
  .refine((s) => /\p{Extended_Pictographic}/u.test(s) && !/[\p{L}\p{N}\s]/u.test(s), 'Elige un emoji');
const zKind = z.enum(['game', 'world']);

const listQuery = z
  .object({
    scope: z.enum(['mine', 'friends']).default('mine'),
    kind: zKind.optional(),
    q: z.string().trim().max(40).optional(),
    page: z.coerce.number().int().min(1).max(100000).default(1),
    pageSize: z.coerce.number().int().min(1).max(50).default(20),
    sort: z.enum(['createdAt', 'updatedAt', 'likeCount', 'title']).default('updatedAt'),
    order: z.enum(['asc', 'desc']).default('desc'),
  })
  .strict();

const SORT = { createdAt: creations.createdAt, updatedAt: creations.updatedAt, likeCount: creations.likeCount, title: creations.title } as const;

export const creationRoutes = new Hono<AppEnv>();

creationRoutes.get('/creations', async (c) => {
  const db = c.get('db');
  const user = c.get('user');
  const q = query(c, listQuery);
  let where;
  if (q.scope === 'mine') where = eq(creations.ownerId, user.id);
  else {
    const friends = user.role === 'child' ? await approvedFriendIds(db, user.id) : [];
    where = friends.length ? and(eq(creations.shared, true), inArray(creations.ownerId, friends)) : sql`false`;
  }
  if (q.kind) where = and(where, eq(creations.kind, q.kind));
  if (q.q) where = and(where, sql`lower(${creations.title}) like ${likeEscape(q.q.toLowerCase())}`);
  const [{ total }] = (await db.select({ total: count() }).from(creations).where(where)) as [{ total: number }];
  const col = SORT[q.sort];
  const rows = await db
    .select()
    .from(creations)
    .where(where)
    .orderBy(q.order === 'asc' ? asc(col) : desc(col), desc(creations.id))
    .limit(q.pageSize)
    .offset(offsetOf(q.page, q.pageSize));
  return c.json(paged(await serializeCreations(db, rows, c.get('origin'), user), Number(total), q.page, q.pageSize));
});

const createInput = z
  .object({
    kind: zKind,
    title: zTitle,
    emoji: zEmoji.optional(),
    data: z.unknown(),
    shared: z.boolean().default(true),
    thumbMediaId: z.string().uuid().nullable().optional(),
    remixOfId: z.string().uuid().optional(),
  })
  .strict();

creationRoutes.post('/creations', rateLimit('creations', 30, 60_000), async (c) => {
  const db = c.get('db');
  const user = c.get('user');
  if (user.role !== 'child') throw forbidden('Solo los peques publican creaciones');
  const input = await body(c, createInput);
  const clean = cleanCreationData(input.kind, input.data);
  await assertTextsOk(db, [input.title, ...clean.texts]);
  if (input.thumbMediaId) await assertThumb(db, user, input.thumbMediaId);
  // a remix must come from something the kid can actually see (and of the same kind)
  if (input.remixOfId) {
    const src = await loadVisibleCreation(db, user, input.remixOfId);
    if (src.kind !== input.kind) throw conflict('Solo puedes hacer tu versión del mismo tipo de creación');
  }
  const [{ n }] = (await db.select({ n: count() }).from(creations).where(eq(creations.ownerId, user.id))) as [{ n: number }];
  if (Number(n) >= MAX_CREATIONS_PER_USER) throw conflict(`Ya compartiste ${MAX_CREATIONS_PER_USER} creaciones. Deja de compartir alguna para publicar otra.`);
  const [row] = await db
    .insert(creations)
    .values({
      id: newId(),
      ownerId: user.id,
      kind: input.kind,
      title: input.title,
      emoji: input.emoji ?? null,
      data: clean.data,
      meta: clean.meta,
      shared: input.shared,
      thumbMediaId: input.thumbMediaId ?? null,
      remixOfId: input.remixOfId ?? null,
    })
    .returning();
  return c.json((await serializeCreations(db, [row!], c.get('origin'), user, true))[0], 201);
});

creationRoutes.get('/creations/:id', async (c) => {
  const db = c.get('db');
  const user = c.get('user');
  const row = await loadVisibleCreation(db, user, param(c, 'id'));
  return c.json((await serializeCreations(db, [row], c.get('origin'), user, true))[0]);
});

const patchInput = z
  .object({
    title: zTitle.optional(),
    emoji: zEmoji.nullable().optional(),
    data: z.unknown().optional(),
    shared: z.boolean().optional(),
    thumbMediaId: z.string().uuid().nullable().optional(),
  })
  .strict();

creationRoutes.patch('/creations/:id', rateLimit('creations', 30, 60_000), async (c) => {
  const db = c.get('db');
  const user = c.get('user');
  const row = await loadOwnCreation(db, user, param(c, 'id'));
  const input = await body(c, patchInput);
  const clean = input.data !== undefined ? cleanCreationData(row.kind, input.data) : null;
  const texts = [...(input.title ? [input.title] : []), ...(clean?.texts ?? [])];
  if (texts.length) await assertTextsOk(db, texts);
  if (input.thumbMediaId) await assertThumb(db, user, input.thumbMediaId);
  const [next] = await db
    .update(creations)
    .set({
      ...(input.title !== undefined ? { title: input.title } : {}),
      ...(input.emoji !== undefined ? { emoji: input.emoji } : {}),
      ...(input.shared !== undefined ? { shared: input.shared } : {}),
      ...(input.thumbMediaId !== undefined ? { thumbMediaId: input.thumbMediaId } : {}),
      ...(clean ? { data: clean.data, meta: { ...row.meta, ...clean.meta } } : {}),
      updatedAt: new Date(),
    })
    .where(eq(creations.id, row.id))
    .returning();
  return c.json((await serializeCreations(db, [next!], c.get('origin'), user, true))[0]);
});

creationRoutes.delete('/creations/:id', async (c) => {
  const db = c.get('db');
  const row = await loadOwnCreation(db, c.get('user'), param(c, 'id'));
  await db.delete(creations).where(eq(creations.id, row.id));
  return c.body(null, 204);
});

creationRoutes.post('/creations/:id/like', rateLimit('creation-like', 60, 60_000), async (c) => {
  const db = c.get('db');
  const user = c.get('user');
  const row = await loadVisibleCreation(db, user, param(c, 'id'));
  if (user.role !== 'child') throw forbidden('Solo los peques dan me gusta');
  if (row.ownerId === user.id) throw conflict('No puedes darle me gusta a tu propia creación');
  const added = await db.insert(creationLikes).values({ creationId: row.id, userId: user.id }).onConflictDoNothing().returning({ id: creationLikes.creationId });
  let likeCount = row.likeCount;
  if (added.length) {
    const [u] = await db
      .update(creations)
      .set({ likeCount: sql`${creations.likeCount} + 1` })
      .where(eq(creations.id, row.id))
      .returning({ n: creations.likeCount });
    likeCount = u?.n ?? likeCount + 1;
  }
  return c.json({ liked: true, likeCount });
});

creationRoutes.delete('/creations/:id/like', async (c) => {
  const db = c.get('db');
  const user = c.get('user');
  const row = await loadVisibleCreation(db, user, param(c, 'id'));
  const removed = await db
    .delete(creationLikes)
    .where(and(eq(creationLikes.creationId, row.id), eq(creationLikes.userId, user.id)))
    .returning({ id: creationLikes.creationId });
  let likeCount = row.likeCount;
  if (removed.length) {
    const [u] = await db
      .update(creations)
      .set({ likeCount: sql`greatest(${creations.likeCount} - 1, 0)` })
      .where(eq(creations.id, row.id))
      .returning({ n: creations.likeCount });
    likeCount = u?.n ?? Math.max(0, likeCount - 1);
  }
  return c.json({ liked: false, likeCount });
});

/** "Hacer mi versión": the data to copy into the kid's own library. Publishing the copy sends `remixOfId`. */
creationRoutes.post('/creations/:id/remix', rateLimit('creation-remix', 30, 60_000), async (c) => {
  const db = c.get('db');
  const user = c.get('user');
  const row = await loadVisibleCreation(db, user, param(c, 'id'));
  return c.json({ remixOfId: row.id, kind: row.kind, title: row.title, emoji: row.emoji, data: row.data });
});

/** A finished play / visit. Keeps the visitor's best score (games). */
creationRoutes.post('/creations/:id/play', rateLimit('creation-play', 60, 60_000), async (c) => {
  const db = c.get('db');
  const user = c.get('user');
  const row = await loadVisibleCreation(db, user, param(c, 'id'));
  const input = await body(c, z.object({ score: z.number().int().min(0).max(1_000_000).optional() }).strict());
  if (user.role !== 'child') return c.json({ playCount: row.playCount, count: 0, bestScore: null }); // adults looking around don't count
  const now = new Date();
  const [visit] = await db
    .insert(creationVisits)
    .values({ creationId: row.id, userId: user.id, count: 1, bestScore: input.score ?? null })
    .onConflictDoUpdate({
      target: [creationVisits.creationId, creationVisits.userId],
      set: {
        count: sql`${creationVisits.count} + 1`,
        updatedAt: now,
        ...(input.score !== undefined ? { bestScore: sql`greatest(coalesce(${creationVisits.bestScore}, 0), ${input.score})` } : {}),
      },
    })
    .returning();
  const [u] = await db
    .update(creations)
    .set({ playCount: sql`${creations.playCount} + 1` })
    .where(eq(creations.id, row.id))
    .returning({ n: creations.playCount });
  return c.json({ playCount: u?.n ?? row.playCount + 1, count: visit?.count ?? 1, bestScore: visit?.bestScore ?? null });
});

// ───────────────────────── parents ─────────────────────────

export const parentCreationRoutes = new Hono<AppEnv>();

/** Everything a child published (shared or not), newest first. */
parentCreationRoutes.get('/children/:id/creations', async (c) => {
  const db = c.get('db');
  const user = c.get('user');
  const child = await requireChildOf(db, user, param(c, 'id'));
  const q = query(c, z.object({ page: listQuery.shape.page, pageSize: listQuery.shape.pageSize, kind: zKind.optional() }).strict());
  const where = and(eq(creations.ownerId, child.id), q.kind ? eq(creations.kind, q.kind) : undefined);
  const [{ total }] = (await db.select({ total: count() }).from(creations).where(where)) as [{ total: number }];
  const rows = await db.select().from(creations).where(where).orderBy(desc(creations.updatedAt), desc(creations.id)).limit(q.pageSize).offset(offsetOf(q.page, q.pageSize));
  return c.json(paged(await serializeCreations(db, rows, c.get('origin'), user), Number(total), q.page, q.pageSize));
});
