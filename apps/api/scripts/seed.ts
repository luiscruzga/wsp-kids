import { dbDriver, getDb, runMigrations } from '../src/db/client.js';
import { DEMO_PASSWORD, seed } from '../src/db/seed-data.js';

await runMigrations();
const res = await seed(await getDb());
console.log(res.skipped ? `ℹ️  Seed ya aplicado (${dbDriver}); juegos/términos actualizados.` : `🌱 Datos demo creados (${dbDriver}). Contraseña de todos: ${DEMO_PASSWORD}`);
process.exit(0);
