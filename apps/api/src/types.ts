import type { DB } from './db/client.js';
import type { UserRow } from './db/schema.js';

export type AppEnv = {
  Variables: {
    db: DB;
    user: UserRow;
    ip: string;
    origin: string; // public origin of this API, used to build media URLs
  };
};
