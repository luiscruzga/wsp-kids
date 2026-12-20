import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { PgDatabase, PgQueryResultHKT } from 'drizzle-orm/pg-core';
import { env } from '../env.js';
import * as schema from './schema.js';

export type DB = PgDatabase<PgQueryResultHKT, typeof schema>;

let dbPromise: Promise<DB> | null = null;
export let dbDriver: 'neon' | 'pglite' = env.databaseUrl ? 'neon' : 'pglite';

const here = path.dirname(fileURLToPath(import.meta.url));
export const migrationsFolder = path.resolve(here, '../../drizzle');

async function createDb(): Promise<DB> {
  if (env.databaseUrl) {
    dbDriver = 'neon';
    const { neon } = await import('@neondatabase/serverless');
    const { drizzle } = await import('drizzle-orm/neon-http');
    return drizzle(neon(env.databaseUrl), { schema, casing: 'snake_case' }) as unknown as DB;
  }
  dbDriver = 'pglite';
  const { PGlite } = await import('@electric-sql/pglite');
  const { drizzle } = await import('drizzle-orm/pglite');
  const dir = env.pgliteDir;
  if (process.env.VERCEL && !dir.startsWith('memory://')) {
    console.warn('[db] Sin DATABASE_URL en Vercel: usando PGlite en memoria (los datos NO persisten).');
  }
  const target = process.env.VERCEL ? 'memory://' : dir;
  if (!target.startsWith('memory://')) {
    const fs = await import('node:fs');
    fs.mkdirSync(path.dirname(path.resolve(target)), { recursive: true });
  }
  const client = new PGlite(target);
  const db = drizzle(client, { schema, casing: 'snake_case' }) as unknown as DB;
  // Local/in-memory DBs migrate automatically so `npm run dev` just works.
  const { migrate } = await import('drizzle-orm/pglite/migrator');
  await migrate(db as never, { migrationsFolder });
  if (process.env.VERCEL || dir.startsWith('memory://')) {
    if (!env.isTest) {
      const { seed } = await import('./seed-data.js');
      await seed(db);
    }
  }
  return db;
}

export function getDb(): Promise<DB> {
  if (!dbPromise) dbPromise = createDb().catch((e) => { dbPromise = null; throw e; });
  return dbPromise;
}

/** Test helper: drop the cached instance so a fresh in-memory DB is created. */
export function resetDbInstance() {
  dbPromise = null;
}

export async function runMigrations(): Promise<void> {
  const db = await getDb();
  if (dbDriver === 'neon') {
    const { migrate } = await import('drizzle-orm/neon-http/migrator');
    await migrate(db as never, { migrationsFolder });
  }
  // pglite migrates on creation
}
