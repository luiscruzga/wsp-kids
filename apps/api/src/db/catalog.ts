import { and, eq, inArray, isNull, sql } from 'drizzle-orm';
import { newId } from '../lib/ids.js';
import type { Platform } from '../services/game-sources.js';
import catalogJson from './catalog.generated.json' with { type: 'json' };
import type { DB } from './client.js';
import { games, type GameRow } from './schema.js';

/** One row of `catalog.generated.json` (built by `scripts/build-catalog.ts`). */
export interface CatalogEntry {
  source: 'pandi' | 'roblox' | 'steam' | 'appstore';
  externalId: string | null;
  name: string;
  platform: Platform;
  thumbnailUrl: string | null;
  url: string | null;
  genre: string | null;
  minAge: number | null;
  contentRating: string | null;
  robloxPlaceId: string | null;
  description: string | null;
  /** Names of rows seeded before sources existed (matched regardless of platform). */
  legacyNames?: string[];
}

export const CATALOG = catalogJson as CatalogEntry[];

const lower = (s: string) => s.toLowerCase();

async function findExisting(db: DB, e: CatalogEntry): Promise<GameRow | undefined> {
  if (e.externalId) {
    const [r] = await db.select().from(games).where(and(eq(games.source, e.source), eq(games.externalId, e.externalId))).limit(1);
    if (r) return r;
  }
  if (e.robloxPlaceId) {
    const [r] = await db.select().from(games).where(eq(games.robloxPlaceId, e.robloxPlaceId)).limit(1);
    if (r) return r;
  }
  // Legacy rows (seeded before sources): same name + platform, or an explicit legacy name. Never steal a row of another source.
  const legacy = await db
    .select()
    .from(games)
    .where(and(inArray(sql`lower(${games.name})`, [lower(e.name), ...(e.legacyNames ?? []).map(lower)]), isNull(games.externalId)))
    .limit(5);
  const pool = legacy.filter((r) => r.source === 'pandi' || r.source === e.source);
  return pool.find((r) => r.platform === e.platform && lower(r.name) === lower(e.name)) ?? pool.find((r) => (e.legacyNames ?? []).map(lower).includes(lower(r.name)));
}

/** Idempotent upsert of the generated catalog. Store data (source, ids, image, url, rating) wins; curated texts already present are kept. */
export async function upsertCatalog(db: DB, entries: CatalogEntry[] = CATALOG) {
  let created = 0;
  let updated = 0;
  for (const e of entries) {
    const row = await findExisting(db, e);
    if (row) {
      await db
        .update(games)
        .set({
          name: e.name,
          platform: e.platform,
          source: e.source,
          externalId: e.externalId,
          robloxPlaceId: e.robloxPlaceId ?? row.robloxPlaceId,
          thumbnailUrl: e.thumbnailUrl ?? row.thumbnailUrl,
          url: e.url ?? row.url,
          contentRating: e.contentRating ?? row.contentRating,
          genre: row.genre ?? e.genre,
          minAge: row.minAge ?? e.minAge,
          description: row.description ?? e.description,
          isCurated: true,
        })
        .where(eq(games.id, row.id));
      updated++;
    } else {
      await db.insert(games).values({
        id: newId(),
        name: e.name,
        platform: e.platform,
        source: e.source,
        externalId: e.externalId,
        robloxPlaceId: e.robloxPlaceId,
        thumbnailUrl: e.thumbnailUrl,
        url: e.url,
        contentRating: e.contentRating,
        genre: e.genre,
        minAge: e.minAge,
        description: e.description,
        isCurated: true,
        recommendCount: 0,
      });
      created++;
    }
  }
  return { created, updated };
}
