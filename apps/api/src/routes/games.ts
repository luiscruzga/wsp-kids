import { Hono } from 'hono';
import { and, asc, count, desc, eq, gt, ilike, inArray, notInArray, or, sql, type SQL } from 'drizzle-orm';
import { z } from 'zod';
import type { DB } from '../db/client.js';
import { games, media, messages, type GameRow } from '../db/schema.js';
import { badRequest, notFound, inappropriate, notKidSafe, upstream } from '../lib/errors.js';
import { body, query } from '../lib/http.js';
import { newId } from '../lib/ids.js';
import { assertAllowedImageUrl } from '../lib/image-url.js';
import { likeEscape, offsetOf, paged } from '../lib/pagination.js';
import { rateLimit } from '../lib/rate-limit.js';
import { analyze } from '../moderation/index.js';
import { getSettings } from '../services/access.js';
import {
  EXTERNAL_SOURCES,
  fetchExternalGame,
  GAME_SOURCES,
  resolveRobloxUniverse,
  searchExternal,
  trendingExternal,
  type ExternalGame,
  type ExternalSource,
  type SourceStatus,
} from '../services/game-sources.js';
import { avatarMediaUrl, catalogResult, externalResult, toGame, type GameDTO, type GameResult } from '../services/serialize.js';
import type { AppEnv } from '../types.js';

export const gameRoutes = new Hono<AppEnv>();

export const PLATFORMS = ['roblox', 'minecraft', 'mobile', 'pc', 'console', 'other'] as const;

export const gameListQuery = z.object({
  q: z.string().trim().max(80).optional(),
  platform: z.enum(PLATFORMS).optional(),
  source: z.enum(GAME_SOURCES).optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
  sort: z.enum(['name', 'recommendCount', 'createdAt', 'platform']).default('recommendCount'),
  order: z.enum(['asc', 'desc']).default('desc'),
  curated: z.enum(['true', 'false']).optional(),
});

export async function listGames(db: DB, q: z.infer<typeof gameListQuery>, exclude: string[] = []) {
  const conds: SQL[] = [];
  if (q.q) conds.push(ilike(games.name, likeEscape(q.q)));
  if (q.platform) conds.push(eq(games.platform, q.platform));
  if (q.source) conds.push(eq(games.source, q.source));
  if (q.curated) conds.push(eq(games.isCurated, q.curated === 'true'));
  if (exclude.length) conds.push(notInArray(games.id, exclude));
  const where = conds.length ? and(...conds) : undefined;
  const col = { name: games.name, recommendCount: games.recommendCount, createdAt: games.createdAt, platform: games.platform }[q.sort];
  const [{ total }] = (await db.select({ total: count() }).from(games).where(where)) as [{ total: number }];
  const rows = await db
    .select()
    .from(games)
    .where(where)
    .orderBy(q.order === 'asc' ? asc(col) : desc(col), asc(games.name))
    .limit(q.pageSize)
    .offset(offsetOf(q.page, q.pageSize));
  return paged(rows.map(toGame), Number(total), q.page, q.pageSize);
}

async function blockedFor(c: { get: (k: 'user' | 'db') => unknown }) {
  const user = c.get('user') as AppEnv['Variables']['user'];
  if (user.role !== 'child') return [];
  return (await getSettings(c.get('db') as DB, user.id)).blockedGameIds ?? [];
}

gameRoutes.get('/games', async (c) => {
  const q = query(c, gameListQuery);
  return c.json(await listGames(c.get('db'), q, await blockedFor(c)));
});

/** Catalog rows that correspond to external results (by source+externalId, or Roblox placeId for legacy rows). */
async function catalogMatches(db: DB, ext: ExternalGame[]) {
  const ids = [...new Set(ext.map((e) => e.externalId))];
  const placeIds = [...new Set(ext.map((e) => e.robloxPlaceId).filter((p): p is string => Boolean(p)))];
  if (!ids.length) return new Map<string, GameRow>();
  const rows = await db
    .select()
    .from(games)
    .where(or(inArray(games.externalId, ids), placeIds.length ? inArray(games.robloxPlaceId, placeIds) : undefined));
  const map = new Map<string, GameRow>();
  for (const e of ext) {
    const row =
      rows.find((r) => r.source === e.source && r.externalId === e.externalId) ??
      (e.robloxPlaceId ? rows.find((r) => r.robloxPlaceId === e.robloxPlaceId) : undefined);
    if (row) map.set(`${e.source}:${e.externalId}`, row);
  }
  return map;
}

/** External results → GameResult, replacing the ones we already have by the catalog entry (blocked ones dropped). */
async function resolveExternal(db: DB, ext: ExternalGame[], blocked: Set<string>): Promise<GameResult[]> {
  const known = await catalogMatches(db, ext);
  const out: GameResult[] = [];
  const seen = new Set<string>();
  for (const e of ext) {
    const row = known.get(`${e.source}:${e.externalId}`);
    if (row && blocked.has(row.id)) continue;
    const r = row ? catalogResult(row, e.playerCount) : externalResult(e);
    if (seen.has(r.id)) continue;
    seen.add(r.id);
    out.push(r);
  }
  return out;
}

const SEARCH_SOURCES = ['all', 'pandi', ...EXTERNAL_SOURCES] as const;

gameRoutes.get('/games/search', rateLimit('games-search', 40, 60_000), async (c) => {
  const db = c.get('db');
  const q = query(
    c,
    z.object({
      q: z.string().trim().min(2).max(60),
      source: z.enum(SEARCH_SOURCES).default('all'),
      limit: z.coerce.number().int().min(1).max(24).default(12),
    }),
  );
  const externals: ExternalSource[] = q.source === 'all' ? [...EXTERNAL_SOURCES] : q.source === 'pandi' ? [] : [q.source];
  const sources: Partial<Record<'pandi' | ExternalSource, SourceStatus>> = { pandi: 'ok' };
  for (const s of EXTERNAL_SOURCES) sources[s] = 'skipped';

  // Searching for something inappropriate returns nothing (no error, no hint).
  if (analyze(q.q).flagged) return c.json({ items: [], sources });

  const blocked = new Set(await blockedFor(c));
  let catalogRows: GameRow[] = [];
  try {
    catalogRows = await db
      .select()
      .from(games)
      .where(and(ilike(games.name, likeEscape(q.q)), externals.length === 1 ? eq(games.source, externals[0]!) : undefined))
      .orderBy(desc(games.recommendCount), desc(games.isCurated), asc(games.name))
      .limit(q.limit + blocked.size);
  } catch {
    sources.pandi = 'error';
  }
  const catalog = catalogRows.filter((g) => !blocked.has(g.id)).map((g) => catalogResult(g));

  const settled = await Promise.allSettled(externals.map((s) => searchExternal(s, q.q, q.limit)));
  const lists: ExternalGame[][] = [];
  settled.forEach((r, i) => {
    sources[externals[i]!] = r.status === 'fulfilled' ? 'ok' : 'error';
    lists.push(r.status === 'fulfilled' ? r.value : []);
  });
  // interleave by source: roblox, steam, appstore, roblox, …
  const interleaved: ExternalGame[] = [];
  for (let i = 0; i < q.limit; i++) for (const l of lists) if (l[i]) interleaved.push(l[i]!);

  const resolved = await resolveExternal(db, interleaved, blocked);
  const inCatalogIds = new Set(catalog.map((g) => g.id));
  const extraCatalog = resolved.filter((r) => r.inCatalog && !inCatalogIds.has(r.id));
  const external = resolved.filter((r) => !r.inCatalog);
  const catalogAll = [...catalog, ...extraCatalog];
  // Catalog first; when there are external results the catalog keeps at least half of the slots.
  const catalogTake = external.length ? Math.min(catalogAll.length, Math.max(Math.ceil(q.limit / 2), q.limit - external.length)) : q.limit;
  const items = [...catalogAll.slice(0, catalogTake), ...external].slice(0, q.limit);
  return c.json({ items, sources });
});

gameRoutes.get('/games/trending', rateLimit('games-trending', 60, 60_000), async (c) => {
  const db = c.get('db');
  const q = query(
    c,
    z.object({
      source: z.enum(['pandi', ...EXTERNAL_SOURCES]).default('pandi'),
      limit: z.coerce.number().int().min(1).max(30).default(10),
    }),
  );
  const blocked = await blockedFor(c);
  if (q.source === 'pandi') {
    const since = new Date(Date.now() - 14 * 86_400_000);
    const gameIdExpr = sql<string>`${messages.meta}->>'gameId'`;
    const recent = db
      .select({ gameId: gameIdExpr.as('recent_game_id'), n: sql<number>`count(*)::int`.as('recent_n') })
      .from(messages)
      .where(and(eq(messages.kind, 'game'), gt(messages.createdAt, since)))
      .groupBy(gameIdExpr)
      .as('recent');
    const rows = await db
      .select({ g: games, n: recent.n })
      .from(games)
      .leftJoin(recent, eq(recent.gameId, games.id))
      .where(blocked.length ? notInArray(games.id, blocked) : undefined)
      .orderBy(desc(sql`coalesce(${recent.n}, 0)`), desc(games.recommendCount), desc(games.isCurated), asc(games.name))
      .limit(q.limit);
    return c.json({ items: rows.map((r) => catalogResult(r.g)) });
  }
  let ext: ExternalGame[] = [];
  try {
    ext = await trendingExternal(q.source, q.limit);
  } catch {
    ext = []; // source down: fall back to the catalog below
  }
  const items = await resolveExternal(db, ext, new Set(blocked));
  if (items.length < Math.min(6, q.limit)) {
    // Store tops are often not for kids (or the store is down): fill with this source's curated catalog
    const have = new Set(items.map((i) => i.id));
    const extra = await db
      .select()
      .from(games)
      .where(and(eq(games.source, q.source), blocked.length ? notInArray(games.id, blocked) : undefined))
      .orderBy(desc(games.recommendCount), desc(games.isCurated), asc(games.name))
      .limit(q.limit);
    for (const g of extra) if (!have.has(g.id) && items.length < q.limit) items.push(catalogResult(g));
  }
  return c.json({ items });
});

/** @deprecated use /games/search?source=roblox. Kept for older app versions (same shape as before). */
gameRoutes.get('/games/roblox-search', rateLimit('roblox-search', 30, 60_000), async (c) => {
  const db = c.get('db');
  const { q } = query(c, z.object({ q: z.string().trim().min(2).max(60) }));
  if (analyze(q).flagged) return c.json({ items: [] });
  const blocked = new Set(await blockedFor(c));
  const local = (await db.select().from(games).where(and(eq(games.platform, 'roblox'), ilike(games.name, likeEscape(q)))).limit(10)).filter((g) => !blocked.has(g.id));
  const items: (GameDTO & { id: string })[] = local.map(toGame);
  const known = new Set(local.map((g) => g.robloxPlaceId));
  let ext: ExternalGame[] = [];
  try {
    ext = await searchExternal('roblox', q, 15);
  } catch {
    // network/timeout: local results only
  }
  for (const e of ext) {
    if (!e.robloxPlaceId || known.has(e.robloxPlaceId)) continue;
    known.add(e.robloxPlaceId);
    items.push({
      id: `roblox-${e.robloxPlaceId}`,
      name: e.name,
      platform: 'roblox',
      source: 'roblox',
      externalId: e.externalId,
      contentRating: e.contentRating,
      robloxPlaceId: e.robloxPlaceId,
      url: e.url,
      thumbnailUrl: e.thumbnailUrl,
      genre: e.genre,
      minAge: e.minAge,
      description: null,
      isCurated: false,
      recommendCount: 0,
    });
  }
  return c.json({ items });
});

/** Inserts (or completes a legacy row for) a store game fetched by the server. */
async function upsertExternal(db: DB, e: ExternalGame, createdBy: string | null): Promise<{ row: GameRow; created: boolean }> {
  const [bySource] = await db.select().from(games).where(and(eq(games.source, e.source), eq(games.externalId, e.externalId))).limit(1);
  if (bySource) return { row: bySource, created: false };
  if (e.robloxPlaceId) {
    const [legacy] = await db.select().from(games).where(eq(games.robloxPlaceId, e.robloxPlaceId)).limit(1);
    if (legacy) {
      const [row] = await db
        .update(games)
        .set({
          source: 'roblox',
          externalId: e.externalId,
          thumbnailUrl: legacy.thumbnailUrl ?? e.thumbnailUrl,
          contentRating: legacy.contentRating ?? e.contentRating,
          genre: legacy.genre ?? e.genre,
        })
        .where(eq(games.id, legacy.id))
        .returning();
      return { row: row!, created: false };
    }
  }
  try {
    const [row] = await db
      .insert(games)
      .values({
        id: newId(),
        name: e.name.slice(0, 80),
        platform: e.platform,
        source: e.source,
        externalId: e.externalId,
        contentRating: e.contentRating,
        robloxPlaceId: e.robloxPlaceId,
        url: e.url,
        thumbnailUrl: e.thumbnailUrl,
        genre: e.genre,
        minAge: e.minAge,
        description: e.description,
        isCurated: false,
        createdBy,
      })
      .returning();
    return { row: row!, created: true };
  } catch (err) {
    // concurrent import of the same game
    const [again] = await db.select().from(games).where(and(eq(games.source, e.source), eq(games.externalId, e.externalId))).limit(1);
    if (again) return { row: again, created: false };
    throw err;
  }
}

async function fetchOrFail(source: ExternalSource, externalId: string) {
  let fetched: Awaited<ReturnType<typeof fetchExternalGame>>;
  try {
    fetched = await fetchExternalGame(source, externalId);
  } catch {
    throw upstream();
  }
  if (!fetched) throw notFound('Juego');
  if (!fetched.safe) throw notKidSafe();
  return fetched.game;
}

/** Adds a store game to the catalog. The server re-fetches the metadata and applies the kid filter. */
gameRoutes.post('/games/import', rateLimit('games-import', 20, 60_000), async (c) => {
  const db = c.get('db');
  const input = await body(c, z.object({ source: z.enum(EXTERNAL_SOURCES), externalId: z.string().trim().regex(/^\d{1,20}$/) }).strict());
  const [existing] = await db.select().from(games).where(and(eq(games.source, input.source), eq(games.externalId, input.externalId))).limit(1);
  if (existing) return c.json(toGame(existing));
  const game = await fetchOrFail(input.source, input.externalId);
  const { row, created } = await upsertExternal(db, game, c.get('user').id);
  return c.json(toGame(row), created ? 201 : 200);
});

const httpsUrl = z.string().url().max(400).refine((u) => u.startsWith('https://'), 'Debe ser https');

export const gameInput = z.object({
  name: z.string().trim().min(2).max(80),
  platform: z.enum(PLATFORMS).default('other'),
  url: httpsUrl.optional(),
  robloxPlaceId: z.string().regex(/^\d{1,15}$/).optional(),
  description: z.string().trim().max(400).optional(),
  thumbnailUrl: httpsUrl.optional(),
});

const manualGameInput = gameInput.extend({ mediaId: z.string().uuid().optional() }).strict();

/**
 * Manual entry by kids/parents ("no lo encuentro"). Upserts on robloxPlaceId or exact (case-insensitive) name+platform.
 * With robloxPlaceId the server resolves the game on Roblox and applies the kid filter.
 */
gameRoutes.post('/games', rateLimit('games-create', 15, 60_000), async (c) => {
  const db = c.get('db');
  const user = c.get('user');
  const input = await body(c, manualGameInput);
  if (analyze(input.name).flagged || (input.description && analyze(input.description).flagged)) throw inappropriate('Ese nombre no está permitido en Pandi');
  if (input.thumbnailUrl && input.mediaId) throw badRequest('Usa thumbnailUrl o mediaId, no ambos');

  let thumbnailUrl: string | null = null;
  if (input.thumbnailUrl) thumbnailUrl = assertAllowedImageUrl(input.thumbnailUrl, c.get('origin'), 'de la imagen');
  if (input.mediaId) {
    const [m] = await db.select({ id: media.id, ownerId: media.ownerId, kind: media.kind }).from(media).where(eq(media.id, input.mediaId)).limit(1);
    if (!m || m.ownerId !== user.id || m.kind !== 'avatar') throw notFound('Imagen');
    thumbnailUrl = avatarMediaUrl(c.get('origin'), m.id);
  }

  if (input.robloxPlaceId) {
    const [byPlace] = await db.select().from(games).where(eq(games.robloxPlaceId, input.robloxPlaceId)).limit(1);
    if (byPlace) return c.json(toGame(byPlace));
    const universeId = await resolveRobloxUniverse(input.robloxPlaceId);
    if (universeId) {
      const game = await fetchOrFail('roblox', universeId);
      const { row, created } = await upsertExternal(db, { ...game, thumbnailUrl: game.thumbnailUrl ?? thumbnailUrl }, user.id);
      return c.json(toGame(row), created ? 201 : 200);
    }
    // Roblox unreachable: keep the manual entry (link only), as before.
  }

  const platform = input.robloxPlaceId ? 'roblox' : input.platform;
  const [existing] = await db
    .select()
    .from(games)
    .where(and(sql`lower(${games.name}) = ${input.name.toLowerCase()}`, eq(games.platform, platform)))
    .limit(1);
  if (existing) return c.json(toGame(existing));
  const [row] = await db
    .insert(games)
    .values({
      id: newId(),
      name: input.name,
      platform,
      source: 'manual',
      url: input.url ?? null,
      robloxPlaceId: input.robloxPlaceId ?? null,
      description: input.description ?? null,
      thumbnailUrl,
      isCurated: false,
      createdBy: user.id,
    })
    .returning();
  return c.json(toGame(row!), 201);
});
