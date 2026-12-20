// Local Node server: `npm run dev`
import { serve } from '@hono/node-server';
import { createApp } from './create-app.js';
import { getDb, dbDriver } from './db/client.js';
import { env } from './env.js';

await getDb();
serve({ fetch: createApp().fetch, port: env.port }, (info) => {
  console.log(`🐼 Pandi API en http://localhost:${info.port}  (db: ${dbDriver}, auth: ${env.authMode})`);
});
