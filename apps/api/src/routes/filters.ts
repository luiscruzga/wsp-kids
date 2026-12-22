/**
 * Kid-made video-call filters: create, edit, delete and give them to approved friends.
 * Authorization: the owner manages a filter; a friend it was given to can see it and remove it from
 * their collection; anyone else gets 404. Sharing only reaches approved friends of the owner.
 */
import { Hono, type Context } from 'hono';
import { and, asc, count, desc, eq, inArray, or } from 'drizzle-orm';
import { z } from 'zod';
import { callFilterShares, callFilters } from '../db/schema.js';
import { audit } from '../lib/audit.js';
import { ApiError, conflict, notFound } from '../lib/errors.js';
import { body, param, query } from '../lib/http.js';
import { newId } from '../lib/ids.js';
import { offsetOf, paged } from '../lib/pagination.js';
import { rateLimit } from '../lib/rate-limit.js';
import { approvedFriendIds, usersMap } from '../services/access.js';
import { MAX_FILTERS_PER_USER, MAX_SHARE_TARGETS, zEmoji, zRecipe } from '../services/filters.js';
import { notifyUsers } from '../services/push.js';
import { toUser } from '../services/serialize.js';
import type { AppEnv } from '../types.js';

type FilterRow = typeof callFilters.$inferSelect;

const listQuery = z
  .object({
    scope: z.enum(['all', 'mine', 'shared']).default('all'),
    page: z.coerce.number().int().min(1).max(100000).default(1),
    pageSize: z.coerce.number().int().min(1).max(50).default(50),
    sort: z.enum(['createdAt', 'updatedAt']).default('createdAt'),
    order: z.enum(['asc', 'desc']).default('desc'),
  })
  .strict();

const input = z.object({ cover: zEmoji, recipe: zRecipe }).strict();

export const filterRoutes = new Hono<AppEnv>();

async function loadOwn(c: Context<AppEnv>, id: string): Promise<FilterRow> {
  const db = c.get('db');
  const [row] = await db.select().from(callFilters).where(and(eq(callFilters.id, id), eq(callFilters.ownerId, c.get('user').id)));
  if (!row) throw notFound('Filtro');
  return row;
}

filterRoutes.get('/filters', async (c) => {
  const db = c.get('db');
  const user = c.get('user');
  const q = query(c, listQuery);
  const sharedIds = db.select({ id: callFilterShares.filterId }).from(callFilterShares).where(eq(callFilterShares.userId, user.id));
  const where =
    q.scope === 'mine' ? eq(callFilters.ownerId, user.id) : q.scope === 'shared' ? inArray(callFilters.id, sharedIds) : or(eq(callFilters.ownerId, user.id), inArray(callFilters.id, sharedIds));
  const [{ total }] = (await db.select({ total: count() }).from(callFilters).where(where)) as [{ total: number }];
  const col = q.sort === 'updatedAt' ? callFilters.updatedAt : callFilters.createdAt;
  const rows: FilterRow[] = await db
    .select()
    .from(callFilters)
    .where(where)
    .orderBy(q.order === 'asc' ? asc(col) : desc(col), desc(callFilters.id))
    .limit(q.pageSize)
    .offset(offsetOf(q.page, q.pageSize));
  const owners = await usersMap(
    db,
    rows.filter((r) => r.ownerId !== user.id).map((r) => r.ownerId),
  );
  const mineIds = rows.filter((r) => r.ownerId === user.id).map((r) => r.id);
  const shareCounts = mineIds.length
    ? await db
        .select({ id: callFilterShares.filterId, n: count() })
        .from(callFilterShares)
        .where(inArray(callFilterShares.filterId, mineIds))
        .groupBy(callFilterShares.filterId)
    : [];
  const sharedN = new Map(shareCounts.map((r: { id: string; n: number }) => [r.id, Number(r.n)]));
  const items = rows.map((r) => {
    const mine = r.ownerId === user.id;
    const owner = owners.get(r.ownerId);
    return {
      id: r.id,
      cover: r.cover,
      recipe: r.recipe,
      mine,
      owner: mine || !owner ? null : { id: owner.id, displayName: toUser(owner).displayName, avatarUrl: toUser(owner).avatarUrl },
      sharedCount: mine ? (sharedN.get(r.id) ?? 0) : undefined,
      createdAt: r.createdAt,
      updatedAt: r.updatedAt,
    };
  });
  return c.json(paged(items, Number(total), q.page, q.pageSize));
});

const toFilter = (r: FilterRow, sharedCount = 0) => ({ id: r.id, cover: r.cover, recipe: r.recipe, mine: true, owner: null, sharedCount, createdAt: r.createdAt, updatedAt: r.updatedAt });

filterRoutes.post('/filters', rateLimit('filters', 30, 60_000), async (c) => {
  const db = c.get('db');
  const user = c.get('user');
  const b = await body(c, input);
  const [{ n }] = (await db.select({ n: count() }).from(callFilters).where(eq(callFilters.ownerId, user.id))) as [{ n: number }];
  if (Number(n) >= MAX_FILTERS_PER_USER) throw conflict(`Ya tienes ${MAX_FILTERS_PER_USER} filtros. Borra alguno para crear otro.`);
  const [row] = await db
    .insert(callFilters)
    .values({ id: newId(), ownerId: user.id, cover: b.cover, recipe: b.recipe as Record<string, unknown> })
    .returning();
  return c.json(toFilter(row!), 201);
});

filterRoutes.put('/filters/:id', async (c) => {
  const db = c.get('db');
  const row = await loadOwn(c, param(c, 'id'));
  const b = await body(c, input);
  const [next] = await db
    .update(callFilters)
    .set({ cover: b.cover, recipe: b.recipe as Record<string, unknown>, updatedAt: new Date() })
    .where(eq(callFilters.id, row.id))
    .returning();
  const [{ n }] = (await db.select({ n: count() }).from(callFilterShares).where(eq(callFilterShares.filterId, row.id))) as [{ n: number }];
  return c.json(toFilter(next!, Number(n)));
});

/** Owner: deletes the filter (and every copy given away). Friend: removes it from their collection. */
filterRoutes.delete('/filters/:id', async (c) => {
  const db = c.get('db');
  const user = c.get('user');
  const id = param(c, 'id');
  const [own] = await db.select().from(callFilters).where(and(eq(callFilters.id, id), eq(callFilters.ownerId, user.id)));
  if (own) {
    await db.delete(callFilters).where(eq(callFilters.id, id));
    return c.json({ ok: true });
  }
  const removed = await db
    .delete(callFilterShares)
    .where(and(eq(callFilterShares.filterId, id), eq(callFilterShares.userId, user.id)))
    .returning();
  if (!removed.length) throw notFound('Filtro');
  return c.json({ ok: true });
});

filterRoutes.post('/filters/:id/share', rateLimit('filters-share', 20, 60_000), async (c) => {
  const db = c.get('db');
  const user = c.get('user');
  const row = await loadOwn(c, param(c, 'id'));
  const b = await body(c, z.object({ userIds: z.array(z.string().min(1).max(64)).min(1).max(MAX_SHARE_TARGETS) }).strict());
  const friends = new Set(await approvedFriendIds(db, user.id));
  const targets = [...new Set(b.userIds)];
  if (targets.some((t) => !friends.has(t))) throw new ApiError(404, 'not_found', 'Solo puedes regalar filtros a tus amistades');
  const already = await db
    .select({ userId: callFilterShares.userId })
    .from(callFilterShares)
    .where(and(eq(callFilterShares.filterId, row.id), inArray(callFilterShares.userId, targets)));
  const fresh = targets.filter((t) => !already.some((a: { userId: string }) => a.userId === t));
  if (fresh.length) {
    await db.insert(callFilterShares).values(fresh.map((userId) => ({ filterId: row.id, userId }))).onConflictDoNothing();
    await notifyUsers(db, fresh, {
      type: 'filter_shared',
      title: `${user.displayName} te regaló un filtro ${row.cover}`,
      body: 'Ya está en tus filtros para las videollamadas.',
      data: { url: '/app/filters', filterId: row.id },
    });
    await audit(db, user.id, 'filter.share', { type: 'call_filter', id: row.id }, { to: fresh }, c.get('ip'));
  }
  const [{ n }] = (await db.select({ n: count() }).from(callFilterShares).where(eq(callFilterShares.filterId, row.id))) as [{ n: number }];
  return c.json({ shared: fresh.length, sharedCount: Number(n) });
});

/** Friends a filter was already given to (owner only). */
filterRoutes.get('/filters/:id/shares', async (c) => {
  const db = c.get('db');
  const row = await loadOwn(c, param(c, 'id'));
  const rows = await db.select({ userId: callFilterShares.userId }).from(callFilterShares).where(eq(callFilterShares.filterId, row.id)).limit(200);
  return c.json({ userIds: rows.map((r: { userId: string }) => r.userId) });
});

