import type { DB } from '../db/client.js';
import { auditLog } from '../db/schema.js';
import { newId } from './ids.js';

export async function audit(db: DB, actorId: string | null, action: string, target?: { type: string; id: string }, meta?: Record<string, unknown>, ip?: string) {
  try {
    await db.insert(auditLog).values({ id: newId(), actorId, action, targetType: target?.type, targetId: target?.id, meta, ip });
  } catch (e) {
    console.error('[audit] failed', e);
  }
}
