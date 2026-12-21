/**
 * Desfile de skins (kids only). A look is visible to its owner and the owner's approved friends; anything else → 404.
 */
import { Hono } from 'hono';
import { and, asc, count, desc, eq, inArray, ne } from 'drizzle-orm';
import { z } from 'zod';
import { requireRole } from '../auth/middleware.js';
import { avatarProfiles, paradeEntries, paradeVotes, skins } from '../db/schema.js';
import { badRequest, conflict, disabled, notFound } from '../lib/errors.js';
import { body, param, query, zDay } from '../lib/http.js';
import { newId } from '../lib/ids.js';
import { offsetOf, paged, pageQuery } from '../lib/pagination.js';
import { rateLimit } from '../lib/rate-limit.js';
import { getSettings } from '../services/access.js';
import { circleOf, grantOnce, PARADE_XP, paradeDays, podiumOf, refreshTotals, serializeEntries, themeById, themeOfDay, votesCastOn } from '../services/parade.js';
import type { AppEnv } from '../types.js';
import { avatarConfigSchema } from './avatar.js';

export const paradeRoutes = new Hono<AppEnv>();
paradeRoutes.use('/parade/*', requireRole('child'));

paradeRoutes.get('/parade/today', async (c) => {
  const db = c.get('db');
  const user = c.get('user');
  const origin = c.get('origin');
  const { today, yesterday, closesAt } = paradeDays();
  const circle = await circleOf(db, user.id);
  const [mine] = await db.select().from(paradeEntries).where(and(eq(paradeEntries.day, today), eq(paradeEntries.userId, user.id))).limit(1);
  const friendRows = await db
    .select({ id: paradeEntries.id })
    .from(paradeEntries)
    .where(and(eq(paradeEntries.day, today), inArray(paradeEntries.userId, circle), ne(paradeEntries.userId, user.id)));
  const voted = friendRows.length
    ? Number((await db.select({ n: count() }).from(paradeVotes).where(and(eq(paradeVotes.voterId, user.id), inArray(paradeVotes.entryId, friendRows.map((r) => r.id)))))[0]?.n ?? 0)
    : 0;
  const last = await podiumOf(db, user, yesterday, origin, today);
  // the winner's bonus is paid the first time they look at the podium
  const xp = last?.iWon ? await grantOnce(db, user.id, `parade-win:${yesterday}`, PARADE_XP.win) : null;
  return c.json({
    day: today,
    theme: themeOfDay(today),
    closesAt,
    myEntry: mine ? (await serializeEntries(db, [mine], user, origin, today))[0] : null,
    friendEntries: friendRows.length,
    pendingVotes: friendRows.length - voted,
    rewards: PARADE_XP,
    yesterday: last,
    xp,
  });
});

const listQuery = z
  .object({
    day: zDay.optional(),
    page: pageQuery.page,
    pageSize: z.coerce.number().int().min(1).max(50).default(20),
    sort: z.enum(['createdAt', 'stars']).default('createdAt'),
    order: pageQuery.order,
  })
  .strict();

paradeRoutes.get('/parade/entries', async (c) => {
  const db = c.get('db');
  const user = c.get('user');
  const q = query(c, listQuery);
  const { today } = paradeDays();
  const day = q.day ?? today;
  if (day > today) throw badRequest('Ese día todavía no llega');
  const circle = await circleOf(db, user.id);
  const where = and(eq(paradeEntries.day, day), inArray(paradeEntries.userId, circle));
  const dir = q.order === 'asc' ? asc : desc;
  // while the day is open, ordering by stars would leak the hidden scores
  const byStars = q.sort === 'stars' && day !== today;
  const [rows, [tot]] = await Promise.all([
    db
      .select()
      .from(paradeEntries)
      .where(where)
      .orderBy(...(byStars ? [dir(paradeEntries.starsTotal), dir(paradeEntries.votes), asc(paradeEntries.createdAt)] : [dir(paradeEntries.createdAt)]))
      .limit(q.pageSize)
      .offset(offsetOf(q.page, q.pageSize)),
    db.select({ n: count() }).from(paradeEntries).where(where),
  ]);
  return c.json({ ...paged(await serializeEntries(db, rows, user, c.get('origin'), today), Number(tot?.n ?? 0), q.page, q.pageSize), day, theme: day === today ? themeOfDay(day) : rows[0] ? themeById(rows[0].themeId) : themeOfDay(day), open: day === today });
});

paradeRoutes.post('/parade/entries', rateLimit('parade-enter', 10, 60_000), async (c) => {
  const db = c.get('db');
  const user = c.get('user');
  await body(c, z.object({}).strict());
  const { today } = paradeDays();
  const [profile] = await db.select().from(avatarProfiles).where(eq(avatarProfiles.userId, user.id)).limit(1);
  const parsed = avatarConfigSchema.safeParse(profile?.config);
  if (!parsed.success) throw conflict('Primero crea tu avatar 3D para poder desfilar 🙂');
  const config = parsed.data;
  let skinId: string | null = null;
  if (config.skinId) {
    const [s] = await db.select().from(skins).where(eq(skins.id, config.skinId)).limit(1);
    if (s) {
      // skins made from photos follow the kid's image permission, like sending them to a room
      if (s.source === 'image' && !(await getSettings(db, user.id)).canImages) throw disabled('Tus papás desactivaron las imágenes, así que no puedes desfilar con una skin hecha con fotos');
      skinId = s.id;
    }
  }
  const id = newId();
  const inserted = await db
    .insert(paradeEntries)
    .values({ id, day: today, userId: user.id, themeId: themeOfDay(today).id, look: { config: { ...config, skinId }, skinId } })
    .onConflictDoNothing()
    .returning();
  if (!inserted.length) throw conflict('Ya presentaste tu look de hoy. ¡Mañana hay tema nuevo!');
  const xp = await grantOnce(db, user.id, `parade:${today}`, PARADE_XP.enter);
  return c.json({ entry: (await serializeEntries(db, inserted, user, c.get('origin'), today))[0], xp }, 201);
});

paradeRoutes.put('/parade/entries/:id/vote', rateLimit('parade-vote', 60, 60_000), async (c) => {
  const db = c.get('db');
  const user = c.get('user');
  const id = param(c, 'id');
  const input = await body(c, z.object({ stars: z.number().int().min(1).max(5) }).strict());
  const { today } = paradeDays();
  const [entry] = await db.select().from(paradeEntries).where(eq(paradeEntries.id, id)).limit(1);
  if (!entry || !(await circleOf(db, user.id)).includes(entry.userId)) throw notFound('Look');
  if (entry.userId === user.id) throw conflict('No puedes votar tu propio look 😄');
  if (entry.day !== today) throw conflict('Ese desfile ya terminó');
  await db
    .insert(paradeVotes)
    .values({ entryId: id, voterId: user.id, stars: input.stars })
    .onConflictDoUpdate({ target: [paradeVotes.entryId, paradeVotes.voterId], set: { stars: input.stars } });
  const updated = await refreshTotals(db, id);
  const cast = await votesCastOn(db, user.id, today);
  const xp = cast >= PARADE_XP.votesNeeded ? await grantOnce(db, user.id, `parade-vote:${today}`, PARADE_XP.votes) : null;
  return c.json({ entry: (await serializeEntries(db, [updated], user, c.get('origin'), today))[0], votesCast: cast, xp });
});
