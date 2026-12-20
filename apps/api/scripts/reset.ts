/**
 * Resets the database.
 * - PGlite (local): deletes the local data directory; it is recreated & migrated on next start.
 * - Neon (DATABASE_URL): drops all tables. Requires `--force` because it destroys data.
 */
import fs from 'node:fs';
import path from 'node:path';
import 'dotenv/config';

const url = process.env.DATABASE_URL || process.env.POSTGRES_URL;
if (url) {
  if (!process.argv.includes('--force')) {
    console.error('⛔ DATABASE_URL apunta a Neon. Ejecuta `npm run db:reset -- --force` si de verdad quieres borrar todo.');
    process.exit(1);
  }
  const { neon } = await import('@neondatabase/serverless');
  const q = neon(url);
  await q.query('drop schema if exists public cascade');
  await q.query('drop schema if exists drizzle cascade');
  await q.query('create schema public');
  console.log('🧨 Base Neon vaciada. Ejecuta `npm run db:migrate && npm run db:seed`.');
} else {
  const dir = path.resolve(process.env.PGLITE_DIR || './.data/pglite');
  if (!dir.includes(`${path.sep}.data${path.sep}`)) {
    console.error(`⛔ PGLITE_DIR (${dir}) no está dentro de .data/, no se borra por seguridad.`);
    process.exit(1);
  }
  fs.rmSync(dir, { recursive: true, force: true });
  console.log(`🧹 PGlite local borrada (${dir}). Se recreará con migraciones al iniciar o con db:seed.`);
}
process.exit(0);
