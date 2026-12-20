import { dbDriver, runMigrations } from '../src/db/client.js';

await runMigrations();
console.log(`✅ Migraciones aplicadas (${dbDriver})`);
process.exit(0);
