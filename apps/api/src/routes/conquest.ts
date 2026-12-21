/**
 * Conquista de mundos (Mundo Pandi): walk a shared world, collect its stars and hold its flag
 * with the best time, alone or for your club. See services/conquest.ts.
 */
import { Hono, type Context } from 'hono';
import { and, asc, count, desc, eq, inArray, isNotNull, or, sql } from 'drizzle-orm';
import { z } from 'zod';
import { creationVisits, creations } from '../db/schema.js';
import { conflict, forbidden } from '../lib/errors.js';
import { newId } from '../lib/ids.js';
import { body, param, query } from '../lib/http.js';
import { offsetOf, paged } from '../lib/pagination.js';
import { rateLimit } from '../lib/rate-limit.js';
import { approvedFriendIds } from '../services/access.js';
import { activeClubOf, clubsOf } from '../services/clubs.js';
import { bestAt, flagSerializer, holdersOf, MAX_CONQUEST_MS, MIN_CONQUEST_MS, myBests, toFlagClub } from '../services/conquest.js';
import { loadVisibleCreation, serializeCreations } from '../services/creations.js';
import { deserialize, minRunMs, placeStars } from '../services/mundo-walk.js';
import { notifyUsers } from '../services/push.js';
import type { AppEnv } from '../types.js';

export const conquestRoutes = new Hono<AppEnv>();

/** Network and clock jitter between the app's timer and the server's. */
const RUN_SLACK_MS = 1500;

/** Worlds the kid can walk into: shared worlds of approved friends plus their own shared ones. */
async function visibleWorlds(db: AppEnv['Variables']['db'], userId: string) {
  const friends = await approvedFriendIds(db, userId);
  return and(eq(creations.kind, 'world'), eq(creations.shared, true), friends.length ? or(eq(creations.ownerId, userId), inArray(creations.ownerId, friends)) : eq(creations.ownerId, userId));
}

const listQuery = z
  .object({
    page: z.coerce.number().int().min(1).max(100000).default(1),
    pageSize: z.coerce.number().int().min(1).max(50).default(20),
    sort: z.enum(['updatedAt', 'likeCount', 'playCount', 'title']).default('updatedAt'),
    order: z.enum(['asc', 'desc']).default('desc'),
  })
  .strict();
const SORT = { updatedAt: creations.updatedAt, likeCount: creations.likeCount, playCount: creations.playCount, title: creations.title } as const;

conquestRoutes.get('/conquest/worlds', async (c) => {
  const db = c.get('db');
  const user = c.get('user');
  if (user.role !== 'child') throw forbidden('Solo los peques conquistan mundos');
  const q = query(c, listQuery);
  const where = await visibleWorlds(db, user.id);
  const [{ total }] = (await db.select({ total: count() }).from(creations).where(where)) as [{ total: number }];
  const col = SORT[q.sort];
  const rows = await db
    .select()
    .from(creations)
    .where(where)
    .orderBy(q.order === 'asc' ? asc(col) : desc(col), desc(creations.id))
    .limit(q.pageSize)
    .offset(offsetOf(q.page, q.pageSize));
  const ids = rows.map((r) => r.id);
  const [items, holders, bests] = await Promise.all([serializeCreations(db, rows, c.get('origin'), user), holdersOf(db, ids), myBests(db, user.id, ids)]);
  const flag = await flagSerializer(db, user, [...holders.values()].map((h) => h.userId));
  return c.json(
    paged(
      items.map((it) => {
        const h = holders.get(it.id);
        return { ...it, flag: h ? flag(h.userId, h.timeMs) : null, myBestMs: bests.get(it.id) ?? null };
      }),
      Number(total),
      q.page,
      q.pageSize,
    ),
  );
});

/** My flags, my club's flags and the clubs with most flags among the worlds I can see. */
conquestRoutes.get('/conquest/summary', async (c) => {
  const db = c.get('db');
  const user = c.get('user');
  if (user.role !== 'child') throw forbidden('Solo los peques conquistan mundos');
  const rows = await db.select({ id: creations.id }).from(creations).where(await visibleWorlds(db, user.id)).limit(2000);
  const holders = [...(await holdersOf(db, rows.map((r) => r.id))).values()];
  const [clubMap, myClub] = await Promise.all([clubsOf(db, holders.map((h) => h.userId)), activeClubOf(db, user.id)]);
  const tally = new Map<string, { club: NonNullable<ReturnType<typeof toFlagClub>>; flags: number }>();
  for (const h of holders) {
    const club = toFlagClub(clubMap.get(h.userId));
    if (!club) continue;
    const t = tally.get(club.id) ?? { club, flags: 0 };
    t.flags++;
    tally.set(club.id, t);
  }
  const clubs = [...tally.values()].sort((a, b) => b.flags - a.flags || a.club.name.localeCompare(b.club.name)).slice(0, 10);
  return c.json({
    worlds: rows.length,
    conquered: holders.length,
    flags: holders.filter((h) => h.userId === user.id).length,
    club: toFlagClub(myClub ?? undefined),
    clubFlags: myClub ? (tally.get(myClub.id)?.flags ?? 0) : 0,
    clubs: clubs.map((t) => ({ ...t, mine: t.club.id === myClub?.id })),
  });
});

async function flagOf(c: { get: (k: 'db' | 'user') => unknown }, creationId: string) {
  const db = c.get('db') as AppEnv['Variables']['db'];
  const user = c.get('user') as AppEnv['Variables']['user'];
  const top = await db
    .select({ userId: creationVisits.userId, timeMs: creationVisits.bestTimeMs })
    .from(creationVisits)
    .where(and(eq(creationVisits.creationId, creationId), isNotNull(creationVisits.bestTimeMs)))
    .orderBy(asc(creationVisits.bestTimeMs), bestAt, asc(creationVisits.userId))
    .limit(5);
  const flag = await flagSerializer(db, user, top.map((t) => t.userId));
  const list = top.map((t) => flag(t.userId, t.timeMs!));
  const mine = (await myBests(db, user.id, [creationId])).get(creationId) ?? null;
  return { flag: list[0] ?? null, top: list, myBestMs: mine };
}

conquestRoutes.get('/creations/:id/flag', async (c) => {
  const row = await loadVisibleCreation(c.get('db'), c.get('user'), param(c, 'id'));
  if (row.kind !== 'world') throw conflict('Solo los mundos tienen bandera');
  return c.json(await flagOf(c, row.id));
});

/** World + stars of a run, as the server sees them (same placement as the app). */
function runPlan(row: { data: unknown }) {
  const blocks = typeof (row.data as { blocks?: unknown } | null)?.blocks === 'string' ? (row.data as { blocks: string }).blocks : '';
  const { spawn, stars } = placeStars(deserialize(blocks));
  return { stars: stars.length, minMs: Math.max(MIN_CONQUEST_MS, Math.floor(minRunMs(spawn, stars) * 0.95)) };
}

async function conquerable(c: Context<AppEnv>) {
  const db = c.get('db');
  const user = c.get('user');
  const row = await loadVisibleCreation(db, user, param(c, 'id'));
  if (user.role !== 'child') throw forbidden('Solo los peques conquistan mundos');
  if (row.kind !== 'world') throw conflict('Solo los mundos se conquistan');
  if (!row.shared) throw conflict('Comparte el mundo para que tenga bandera');
  return { db, user, row };
}

/**
 * Starts a run: the server keeps the start time, so a finished run can't claim to be faster
 * than the time that really went by, nor faster than a perfect walk between the stars.
 */
conquestRoutes.post('/creations/:id/conquer/start', rateLimit('conquer-start', 30, 60_000), async (c) => {
  const { db, user, row } = await conquerable(c);
  const plan = runPlan(row);
  if (!plan.stars) throw conflict('Este mundo es muy chiquito para esconder estrellas');
  const run = { id: newId(), at: Date.now() };
  await db
    .insert(creationVisits)
    .values({ creationId: row.id, userId: user.id, count: 0, meta: { run } })
    .onConflictDoUpdate({ target: [creationVisits.creationId, creationVisits.userId], set: { meta: sql`${creationVisits.meta} || ${JSON.stringify({ run })}::jsonb` } });
  return c.json({ runId: run.id, stars: plan.stars }, 201);
});

/** A finished run: all stars collected in `timeMs`. Keeps the kid's best and tells whether the flag changed hands. */
conquestRoutes.post('/creations/:id/conquer', rateLimit('conquer', 30, 60_000), async (c) => {
  const { db, user, row } = await conquerable(c);
  const { runId, timeMs } = await body(c, z.object({ runId: z.string().min(1).max(64), timeMs: z.number().int().min(MIN_CONQUEST_MS).max(MAX_CONQUEST_MS) }).strict());
  const [visit] = await db
    .select({ meta: creationVisits.meta, best: creationVisits.bestTimeMs })
    .from(creationVisits)
    .where(and(eq(creationVisits.creationId, row.id), eq(creationVisits.userId, user.id)))
    .limit(1);
  const run = (visit?.meta as { run?: { id?: unknown; at?: unknown } } | undefined)?.run;
  if (!run || run.id !== runId || typeof run.at !== 'number') throw conflict('Ese recorrido ya terminó. ¡Empieza otro!');
  // the run is used up whatever happens next: one start, one result
  const used = await db
    .update(creationVisits)
    .set({ meta: sql`${creationVisits.meta} - 'run'` })
    .where(and(eq(creationVisits.creationId, row.id), eq(creationVisits.userId, user.id), sql`${creationVisits.meta}->'run'->>'id' = ${runId}`))
    .returning({ id: creationVisits.creationId });
  if (!used.length) throw conflict('Ese recorrido ya terminó. ¡Empieza otro!');
  const elapsed = Date.now() - run.at;
  if (elapsed > MAX_CONQUEST_MS + RUN_SLACK_MS) throw conflict('Se acabó el tiempo de ese recorrido. ¡Empieza otro!');
  // the app's clock starts with the first step, after the start: it can't be ahead of the server's
  if (timeMs > elapsed + RUN_SLACK_MS) throw conflict('Ese tiempo no cuadra. ¡Juega el recorrido de nuevo!');
  if (timeMs < runPlan(row).minMs) throw conflict('Ese tiempo es imposible: nadie camina tan rápido. ¡Juega el recorrido de nuevo!');
  const before = (await holdersOf(db, [row.id])).get(row.id);
  const now = new Date();
  // only a faster time moves the best (and the moment it was set, used for ties)
  const moved = await db
    .update(creationVisits)
    .set({ bestTimeMs: timeMs, meta: sql`${creationVisits.meta} || ${JSON.stringify({ bestAt: now.toISOString() })}::jsonb`, updatedAt: now })
    .where(and(eq(creationVisits.creationId, row.id), eq(creationVisits.userId, user.id), sql`(${creationVisits.bestTimeMs} is null or ${creationVisits.bestTimeMs} > ${timeMs})`))
    .returning({ id: creationVisits.creationId });
  const improved = moved.length > 0;
  const state = await flagOf(c, row.id);
  const conquered = improved && !!state.flag?.mine && before?.userId !== user.id;
  if (conquered && before) {
    // the previous holder hears about it (in-app only: no push for a game event)
    await notifyUsers(db, [before.userId], { type: 'world_flag_lost', title: '🚩 ¡Te quitaron una bandera!', body: `Alguien fue más veloz en "${row.title}". ¿Vas por la revancha?`, data: { creationId: row.id } }, false);
  }
  return c.json({ ...state, improved, conquered });
});
