import { Hono } from 'hono';
import { and, asc, count, desc, eq, ilike, notInArray, type SQL } from 'drizzle-orm';
import { z } from 'zod';
import type { DB } from '../db/client.js';
import { games, type GameRow } from '../db/schema.js';
import { badRequest } from '../lib/errors.js';
import { body, query } from '../lib/http.js';
import { newId } from '../lib/ids.js';
import { likeEscape, offsetOf, paged } from '../lib/pagination.js';
import { rateLimit } from '../lib/rate-limit.js';
import { analyze } from '../moderation/index.js';
import { getSettings } from '../services/access.js';
import { toGame } from '../services/serialize.js';
import type { AppEnv } from '../types.js';

export const gameRoutes = new Hono<AppEnv>();

export const PLATFORMS = ['roblox', 'minecraft', 'mobile', 'pc', 'console', 'other'] as const;

export const gameListQuery = z.object({
  q: z.string().trim().max(80).optional(),
  platform: z.enum(PLATFORMS).optional(),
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

gameRoutes.get('/games/trending', async (c) => {
  const db = c.get('db');
  const { limit } = query(c, z.object({ limit: z.coerce.number().int().min(1).max(30).default(10) }));
  const blocked = await blockedFor(c);
  const rows = await db
    .select()
    .from(games)
    .where(blocked.length ? notInArray(games.id, blocked) : undefined)
    .orderBy(desc(games.recommendCount), desc(games.isCurated), asc(games.name))
    .limit(limit);
  return c.json({ items: rows.map(toGame) });
});

interface RobloxHit {
  name: string;
  rootPlaceId: number | string;
  universeId?: number;
  description?: string;
}

/** Best-effort proxy to Roblox public search, merged with the local catalog. */
gameRoutes.get('/games/roblox-search', rateLimit('roblox-search', 30, 60_000), async (c) => {
  const db = c.get('db');
  const { q } = query(c, z.object({ q: z.string().trim().min(2).max(60) }));
  const local = await db
    .select()
    .from(games)
    .where(and(eq(games.platform, 'roblox'), ilike(games.name, likeEscape(q))))
    .limit(10);
  const items = local.map(toGame);
  const known = new Set(local.map((g) => g.robloxPlaceId));
  try {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 4000);
    const url = `https://apis.roblox.com/search-api/omni-search?searchQuery=${encodeURIComponent(q)}&sessionId=${newId()}&pageType=all`;
    const res = await fetch(url, { signal: ctrl.signal, headers: { Accept: 'application/json' } });
    clearTimeout(timer);
    if (res.ok) {
      const json = (await res.json()) as { searchResults?: { contentGroupType?: string; contents?: RobloxHit[] }[] };
      const hits = (json.searchResults ?? []).filter((g) => !g.contentGroupType || g.contentGroupType === 'Game').flatMap((g) => g.contents ?? []);
      const universeIds: number[] = [];
      for (const h of hits.slice(0, 15)) {
        const placeId = String(h.rootPlaceId ?? '');
        if (!placeId || known.has(placeId) || !h.name) continue;
        if (analyze(h.name).severity === 'high') continue; // skip inappropriate titles
        known.add(placeId);
        if (h.universeId) universeIds.push(h.universeId);
        items.push({
          id: `roblox-${placeId}`,
          name: h.name,
          platform: 'roblox',
          robloxPlaceId: placeId,
          url: `https://www.roblox.com/games/${placeId}`,
          thumbnailUrl: null,
          genre: null,
          minAge: null,
          description: h.description?.slice(0, 300) ?? null,
          isCurated: false,
          recommendCount: 0,
          universeId: h.universeId,
        } as ReturnType<typeof toGame> & { universeId?: number });
      }
      if (universeIds.length) {
        const thumbs = await fetch(`https://thumbnails.roblox.com/v1/games/icons?universeIds=${universeIds.join(',')}&returnPolicy=PlaceHolder&size=150x150&format=Png&isCircular=false`)
          .then((r) => (r.ok ? (r.json() as Promise<{ data?: { targetId: number; imageUrl: string }[] }>) : null))
          .catch(() => null);
        for (const t of thumbs?.data ?? []) {
          const it = items.find((i) => (i as { universeId?: number }).universeId === t.targetId);
          if (it) it.thumbnailUrl = t.imageUrl;
        }
      }
    }
  } catch {
    // network/timeout: local results only
  }
  return c.json({ items: items.map(({ ...g }) => { delete (g as { universeId?: number }).universeId; return g; }) });
});

export const gameInput = z.object({
  name: z.string().trim().min(2).max(80),
  platform: z.enum(PLATFORMS).default('other'),
  url: z.string().url().max(400).refine((u) => u.startsWith('https://'), 'Debe ser https').optional(),
  robloxPlaceId: z.string().regex(/^\d{1,15}$/).optional(),
  description: z.string().trim().max(400).optional(),
  thumbnailUrl: z.string().url().max(400).refine((u) => u.startsWith('https://'), 'Debe ser https').optional(),
});

/** Manual entry by kids/parents. Upserts on robloxPlaceId or exact (case-insensitive) name+platform. */
gameRoutes.post('/games', rateLimit('games-create', 15, 60_000), async (c) => {
  const db = c.get('db');
  const user = c.get('user');
  const input = await body(c, gameInput);
  if (analyze(input.name).flagged && analyze(input.name).severity !== 'low') throw badRequest('Ese nombre no está permitido');
  let existing: GameRow | undefined;
  if (input.robloxPlaceId) [existing] = await db.select().from(games).where(eq(games.robloxPlaceId, input.robloxPlaceId)).limit(1);
  if (!existing) {
    [existing] = await db
      .select()
      .from(games)
      .where(and(ilike(games.name, input.name.replace(/[\\%_]/g, (m) => `\\${m}`)), eq(games.platform, input.robloxPlaceId ? 'roblox' : input.platform)))
      .limit(1);
  }
  if (existing) return c.json(toGame(existing));
  const [row] = await db
    .insert(games)
    .values({
      id: newId(),
      name: input.name,
      platform: input.robloxPlaceId ? 'roblox' : input.platform,
      url: input.url ?? null,
      robloxPlaceId: input.robloxPlaceId ?? null,
      description: input.description ?? null,
      thumbnailUrl: input.thumbnailUrl ?? null,
      isCurated: false,
      createdBy: user.id,
    })
    .returning();
  return c.json(toGame(row!), 201);
});
