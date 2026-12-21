import { Hono } from 'hono';
import { and, asc, count, desc, eq, gte, ilike, or, sql, type SQL } from 'drizzle-orm';
import { z } from 'zod';
import { clerk } from '../auth/clerk.js';
import { requireRole } from '../auth/middleware.js';
import { alerts, games, messages, moderationTerms, rooms, users } from '../db/schema.js';
import { env } from '../env.js';
import { audit } from '../lib/audit.js';
import { badRequest, conflict, notFound } from '../lib/errors.js';
import { body, param, query } from '../lib/http.js';
import { newId } from '../lib/ids.js';
import { likeEscape, offsetOf, paged } from '../lib/pagination.js';
import { addDays, isoDay } from '../lib/time.js';
import { TERM_PACKS, PACK_IDS } from '../moderation/packs.js';
import { BASE_TERMS } from '../moderation/terms.js';
import { refreshTerms } from '../services/messages.js';
import { toGame, toUser } from '../services/serialize.js';
import type { AppEnv } from '../types.js';
import { gameInput, gameListQuery, listGames, PLATFORMS } from './games.js';

export const adminRoutes = new Hono<AppEnv>();
adminRoutes.use('*', requireRole('admin'));

adminRoutes.get('/stats', async (c) => {
  const db = c.get('db');
  const roleCounts = await db.select({ role: users.role, n: count() }).from(users).groupBy(users.role);
  const by = (r: string) => Number(roleCounts.find((x) => x.role === r)?.n ?? 0);
  const today = new Date(new Date().toISOString().slice(0, 10) + 'T00:00:00Z');
  const since = addDays(today, -29);
  const [{ n: messagesToday }] = (await db.select({ n: count() }).from(messages).where(gte(messages.createdAt, today))) as [{ n: number }];
  const [{ n: flaggedToday }] = (await db.select({ n: count() }).from(messages).where(and(gte(messages.createdAt, today), eq(messages.flagged, true)))) as [{ n: number }];
  const [{ n: activeRooms }] = (await db.select({ n: count() }).from(rooms).where(gte(rooms.updatedAt, addDays(new Date(), -7)))) as [{ n: number }];
  const day = sql<string>`to_char(${messages.createdAt} at time zone 'UTC', 'YYYY-MM-DD')`;
  const perDayRows = await db
    .select({ date: day, messages: count(), flagged: sql<number>`count(*) filter (where ${messages.flagged})::int` })
    .from(messages)
    .where(gte(messages.createdAt, since))
    .groupBy(day);
  const perDay = Array.from({ length: 30 }, (_, i) => {
    const d = isoDay(addDays(since, i));
    const r = perDayRows.find((x) => x.date === d);
    return { date: d, messages: Number(r?.messages ?? 0), flagged: Number(r?.flagged ?? 0) };
  });
  const byCategory = (await db.select({ category: alerts.category, count: count() }).from(alerts).where(gte(alerts.createdAt, since)).groupBy(alerts.category)).map((r) => ({
    category: r.category,
    count: Number(r.count),
  }));
  return c.json({
    users: { total: by('admin') + by('parent') + by('child'), parents: by('parent'), children: by('child'), admins: by('admin') },
    messagesToday: Number(messagesToday),
    flaggedToday: Number(flaggedToday),
    activeRooms: Number(activeRooms),
    perDay,
    byCategory: byCategory.sort((a, b) => b.count - a.count),
  });
});

adminRoutes.get('/users', async (c) => {
  const db = c.get('db');
  const q = query(
    c,
    z.object({
      q: z.string().trim().max(80).optional(),
      role: z.enum(['admin', 'parent', 'child']).optional(),
      status: z.enum(['active', 'suspended']).optional(),
      page: z.coerce.number().int().min(1).default(1),
      pageSize: z.coerce.number().int().min(1).max(100).default(20),
      sort: z.enum(['createdAt', 'displayName', 'role', 'lastSeenAt', 'email', 'status']).default('createdAt'),
      order: z.enum(['asc', 'desc']).default('desc'),
    }),
  );
  const conds: SQL[] = [];
  if (q.q) conds.push(or(ilike(users.displayName, likeEscape(q.q)), ilike(users.email, likeEscape(q.q)), ilike(users.username, likeEscape(q.q)))!);
  if (q.role) conds.push(eq(users.role, q.role));
  if (q.status) conds.push(eq(users.status, q.status));
  const where = conds.length ? and(...conds) : undefined;
  const col = { createdAt: users.createdAt, displayName: users.displayName, role: users.role, lastSeenAt: users.lastSeenAt, email: users.email, status: users.status }[q.sort];
  const [{ total }] = (await db.select({ total: count() }).from(users).where(where)) as [{ total: number }];
  const rows = await db
    .select()
    .from(users)
    .where(where)
    .orderBy(q.order === 'asc' ? sql`${col} asc nulls last` : sql`${col} desc nulls last`, asc(users.id))
    .limit(q.pageSize)
    .offset(offsetOf(q.page, q.pageSize));
  return c.json(paged(rows.map((u) => toUser(u, true)), Number(total), q.page, q.pageSize));
});

adminRoutes.patch('/users/:id', async (c) => {
  const db = c.get('db');
  const me = c.get('user');
  const id = param(c, 'id');
  const input = await body(c, z.object({ role: z.enum(['admin', 'parent', 'child']).optional(), status: z.enum(['active', 'suspended']).optional() }).strict());
  const [u] = await db.select().from(users).where(eq(users.id, id)).limit(1);
  if (!u) throw notFound('Usuario');
  if (u.id === me.id && (input.role && input.role !== 'admin' || input.status === 'suspended')) throw badRequest('No puedes quitarte el rol de admin ni suspenderte a ti mismo');
  if (env.authMode === 'clerk' && u.clerkId) {
    if (input.role) await clerk().users.updateUserMetadata(u.clerkId, { publicMetadata: { role: input.role } });
    if (input.status === 'suspended') await clerk().users.banUser(u.clerkId).catch((e) => console.warn('[clerk] ban', e));
    if (input.status === 'active' && u.status === 'suspended') await clerk().users.unbanUser(u.clerkId).catch((e) => console.warn('[clerk] unban', e));
  }
  const [updated] = await db.update(users).set({ ...input, updatedAt: new Date() }).where(eq(users.id, id)).returning();
  await audit(db, me.id, 'admin.user.update', { type: 'user', id }, input, c.get('ip'));
  return c.json(toUser(updated!, true));
});

// ---- games ----
adminRoutes.get('/games', async (c) => c.json(await listGames(c.get('db'), query(c, gameListQuery))));

const adminGame = gameInput.extend({
  genre: z.string().trim().max(40).optional(),
  minAge: z.number().int().min(0).max(18).optional(),
  isCurated: z.boolean().optional(),
  platform: z.enum(PLATFORMS),
});

adminRoutes.post('/games', async (c) => {
  const db = c.get('db');
  const input = await body(c, adminGame);
  if (input.robloxPlaceId) {
    const [dup] = await db.select({ id: games.id }).from(games).where(eq(games.robloxPlaceId, input.robloxPlaceId)).limit(1);
    if (dup) throw conflict('Ya existe un juego con ese placeId');
  }
  const [row] = await db
    .insert(games)
    .values({ id: newId(), ...input, isCurated: input.isCurated ?? true, createdBy: c.get('user').id })
    .returning();
  await audit(db, c.get('user').id, 'admin.game.create', { type: 'game', id: row!.id }, undefined, c.get('ip'));
  return c.json(toGame(row!), 201);
});

adminRoutes.patch('/games/:id', async (c) => {
  const db = c.get('db');
  const input = await body(c, adminGame.partial().strict());
  const [row] = await db.update(games).set(input).where(eq(games.id, param(c, 'id'))).returning();
  if (!row) throw notFound('Juego');
  await audit(db, c.get('user').id, 'admin.game.update', { type: 'game', id: row.id }, input, c.get('ip'));
  return c.json(toGame(row));
});

adminRoutes.delete('/games/:id', async (c) => {
  const db = c.get('db');
  const [row] = await db.delete(games).where(eq(games.id, param(c, 'id'))).returning();
  if (!row) throw notFound('Juego');
  await audit(db, c.get('user').id, 'admin.game.delete', { type: 'game', id: row.id }, undefined, c.get('ip'));
  return c.json({ ok: true });
});

// ---- moderation terms ----
const CATS = ['profanity', 'bullying', 'personal_info', 'stranger_danger', 'sexual', 'violence', 'self_harm', 'scam'] as const;
const termOut = (t: typeof moderationTerms.$inferSelect) => ({ id: t.id, term: t.term, category: t.category, severity: t.severity, enabled: t.enabled, createdAt: t.createdAt.toISOString() });

adminRoutes.get('/terms', async (c) => {
  const db = c.get('db');
  const q = query(
    c,
    z.object({
      q: z.string().trim().max(80).optional(),
      category: z.enum(CATS).optional(),
      page: z.coerce.number().int().min(1).default(1),
      pageSize: z.coerce.number().int().min(1).max(100).default(20),
      sort: z.enum(['term', 'category', 'severity', 'createdAt']).default('term'),
      order: z.enum(['asc', 'desc']).default('asc'),
    }),
  );
  const conds: SQL[] = [];
  if (q.q) conds.push(ilike(moderationTerms.term, likeEscape(q.q)));
  if (q.category) conds.push(eq(moderationTerms.category, q.category));
  const where = conds.length ? and(...conds) : undefined;
  const col = { term: moderationTerms.term, category: moderationTerms.category, severity: moderationTerms.severity, createdAt: moderationTerms.createdAt }[q.sort];
  const [{ total }] = (await db.select({ total: count() }).from(moderationTerms).where(where)) as [{ total: number }];
  const rows = await db.select().from(moderationTerms).where(where).orderBy(q.order === 'asc' ? asc(col) : desc(col)).limit(q.pageSize).offset(offsetOf(q.page, q.pageSize));
  return c.json(paged(rows.map(termOut), Number(total), q.page, q.pageSize));
});

const termInput = z.object({ term: z.string().trim().min(2).max(60), category: z.enum(CATS), severity: z.enum(['low', 'medium', 'high']).default('medium'), enabled: z.boolean().default(true) });

/** Pack terms that are neither base terms nor already in the table (case-insensitive). */
async function missingPackTerms(db: AppEnv['Variables']['db'], pack: string) {
  const have = new Set((await db.select({ term: moderationTerms.term }).from(moderationTerms)).map((r) => r.term.toLowerCase()));
  for (const b of BASE_TERMS) have.add(b.term.toLowerCase());
  const seen = new Set<string>();
  return TERM_PACKS[pack].terms.filter((t) => {
    const k = t.term.toLowerCase();
    if (have.has(k) || seen.has(k)) return false;
    seen.add(k);
    return true;
  });
}

adminRoutes.get('/terms/packs', async (c) => {
  const db = c.get('db');
  const items = [];
  for (const id of PACK_IDS) {
    const p = TERM_PACKS[id];
    items.push({ id, title: p.title, description: p.description, count: p.terms.length, missing: (await missingPackTerms(db, id)).length });
  }
  return c.json({ items });
});

adminRoutes.post('/terms/import', async (c) => {
  const db = c.get('db');
  const input = await body(c, z.object({ pack: z.enum(PACK_IDS as [string, ...string[]]) }).strict());
  const missing = await missingPackTerms(db, input.pack);
  let added = 0;
  for (let i = 0; i < missing.length; i += 50) {
    const rows = await db
      .insert(moderationTerms)
      .values(missing.slice(i, i + 50).map((t) => ({ id: newId(), term: t.term, category: t.category, severity: t.severity, enabled: true })))
      .onConflictDoNothing()
      .returning({ id: moderationTerms.id });
    added += rows.length;
  }
  if (added) await refreshTerms(db, true);
  await audit(db, c.get('user').id, 'admin.term.import', { type: 'term', id: input.pack }, { added }, c.get('ip'));
  return c.json({ added, skipped: TERM_PACKS[input.pack].terms.length - added });
});

adminRoutes.post('/terms', async (c) => {
  const db = c.get('db');
  const input = await body(c, termInput);
  const [row] = await db.insert(moderationTerms).values({ id: newId(), ...input }).onConflictDoNothing().returning();
  if (!row) throw conflict('Ese término ya existe');
  await refreshTerms(db, true);
  await audit(db, c.get('user').id, 'admin.term.create', { type: 'term', id: row.id }, input, c.get('ip'));
  return c.json(termOut(row), 201);
});

adminRoutes.patch('/terms/:id', async (c) => {
  const db = c.get('db');
  const input = await body(c, termInput.partial().strict());
  const [row] = await db.update(moderationTerms).set(input).where(eq(moderationTerms.id, param(c, 'id'))).returning();
  if (!row) throw notFound('Término');
  await refreshTerms(db, true);
  return c.json(termOut(row));
});

adminRoutes.delete('/terms/:id', async (c) => {
  const db = c.get('db');
  const [row] = await db.delete(moderationTerms).where(eq(moderationTerms.id, param(c, 'id'))).returning();
  if (!row) throw notFound('Término');
  await refreshTerms(db, true);
  return c.json({ ok: true });
});
