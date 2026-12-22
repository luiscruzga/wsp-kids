/**
 * Keeps "who is in the call" honest. The app only reports leaving when someone taps "Colgar"; if the app is closed,
 * the phone loses signal or the tab dies, the DB would keep the call "en curso" for hours. LiveKit knows who is really
 * connected, so before showing a room's active call we ask it (throttled per call), mark absent participants as left
 * and end calls nobody is in anymore. Any LiveKit error leaves the DB as it is.
 */
import { and, eq, inArray, isNull } from 'drizzle-orm';
import { RoomServiceClient } from 'livekit-server-sdk';
import type { DB } from '../db/client.js';
import { callParticipants, calls, type CallRow } from '../db/schema.js';
import { env, livekitEnabled } from '../env.js';

/** Re-check each call at most this often (per server instance). */
const CHECK_EVERY_MS = 15_000;
/** Give the caller time to actually connect before an empty LiveKit room means "nobody". */
const CONNECT_GRACE_MS = 45_000;
const TIMEOUT_MS = 2_500;

const lastCheck = new Map<string, number>();
let client: RoomServiceClient | null = null;

type Lister = (livekitRoom: string) => Promise<string[] | null>;

/** Identities in the LiveKit room (null = could not ask). Exported for tests. */
let listIdentities: Lister = async (livekitRoom) => {
  if (!livekitEnabled()) return null;
  client ??= new RoomServiceClient(env.livekitUrl.replace(/^ws/, 'http'), env.livekitKey, env.livekitSecret, { requestTimeout: TIMEOUT_MS });
  try {
    const people = await client.listParticipants(livekitRoom);
    return people.map((p) => p.identity);
  } catch (e) {
    // the room does not exist (yet / anymore) = nobody is there
    if ((e as { status?: number }).status === 404 || (e as { code?: string }).code === 'not_found') return [];
    return null;
  }
};

export function setCallPresenceLister(fn: Lister | null) {
  listIdentities = fn ?? listIdentities;
  lastCheck.clear();
}

/**
 * Reconcile the given active calls with LiveKit. Returns the ids of calls that were ended here,
 * so callers can drop them from what they show.
 */
export async function reconcileCalls(db: DB, active: CallRow[], now = Date.now()): Promise<Set<string>> {
  const ended = new Set<string>();
  const due = active.filter((c) => now - c.startedAt.getTime() > CONNECT_GRACE_MS && now - (lastCheck.get(c.id) ?? 0) > CHECK_EVERY_MS);
  if (!due.length) return ended;
  for (const c of due) lastCheck.set(c.id, now);
  if (lastCheck.size > 2000) for (const [k, t] of lastCheck) if (now - t > 60 * CHECK_EVERY_MS) lastCheck.delete(k);

  await Promise.all(
    due.map(async (call) => {
      const ids = await listIdentities(call.livekitRoom);
      if (!ids) return;
      const present = ids.filter((i) => !i.startsWith('observer-'));
      const at = new Date(now);
      const parts = await db.select().from(callParticipants).where(eq(callParticipants.callId, call.id));
      const gone = parts.filter((p) => !p.hidden && !p.leftAt && !present.includes(p.userId)).map((p) => p.userId);
      const back = parts.filter((p) => !p.hidden && p.leftAt && present.includes(p.userId)).map((p) => p.userId);
      if (gone.length) await db.update(callParticipants).set({ leftAt: at }).where(and(eq(callParticipants.callId, call.id), inArray(callParticipants.userId, gone)));
      if (back.length) await db.update(callParticipants).set({ leftAt: null }).where(and(eq(callParticipants.callId, call.id), inArray(callParticipants.userId, back)));
      if (!present.length) {
        await db.update(calls).set({ endedAt: at }).where(and(eq(calls.id, call.id), isNull(calls.endedAt)));
        await db.update(callParticipants).set({ leftAt: at }).where(and(eq(callParticipants.callId, call.id), isNull(callParticipants.leftAt)));
        ended.add(call.id);
      }
    }),
  );
  return ended;
}
