/**
 * Conquista de mundos: whoever collects a shared world's stars fastest holds its flag.
 * Times live in `creation_visits.bestTimeMs` (one row per visitor). Flags also count for the
 * holder's club. Privacy: the holder's face is only shown to their own friends (and to themself);
 * everyone else sees an anonymous "otro peque" with the club colours.
 */
import { and, asc, eq, inArray, isNotNull, sql } from 'drizzle-orm';
import type { DB } from '../db/client.js';
import { creationVisits, type UserRow } from '../db/schema.js';
import { approvedFriendIds, usersMap } from './access.js';
import { clubsOf, toClubUser, type ClubRow } from './clubs.js';

/** Faster than this is not humanly possible with 5 stars spread over the island. */
export const MIN_CONQUEST_MS = 1500;
export const MAX_CONQUEST_MS = 30 * 60_000;

/** Ties go to whoever set their best first (`updatedAt` moves with every visit, so it can't be used). */
export const bestAt = sql`${creationVisits.meta}->>'bestAt' asc nulls last`;

export interface Holder {
  creationId: string;
  userId: string;
  timeMs: number;
}

/** creationId → best visitor (fastest; ties go to whoever did it first). */
export async function holdersOf(db: DB, creationIds: string[]): Promise<Map<string, Holder>> {
  const map = new Map<string, Holder>();
  if (!creationIds.length) return map;
  // one row per world (the fastest), straight from the database
  const rows = await db
    .selectDistinctOn([creationVisits.creationId], { creationId: creationVisits.creationId, userId: creationVisits.userId, timeMs: creationVisits.bestTimeMs })
    .from(creationVisits)
    .where(and(inArray(creationVisits.creationId, creationIds), isNotNull(creationVisits.bestTimeMs)))
    .orderBy(asc(creationVisits.creationId), asc(creationVisits.bestTimeMs), bestAt, asc(creationVisits.userId));
  for (const r of rows) map.set(r.creationId, { creationId: r.creationId, userId: r.userId, timeMs: r.timeMs! });
  return map;
}

/** creationId → the viewer's own best time. */
export async function myBests(db: DB, userId: string, creationIds: string[]): Promise<Map<string, number>> {
  const map = new Map<string, number>();
  if (!creationIds.length) return map;
  const rows = await db
    .select({ creationId: creationVisits.creationId, timeMs: creationVisits.bestTimeMs })
    .from(creationVisits)
    .where(and(eq(creationVisits.userId, userId), inArray(creationVisits.creationId, creationIds), isNotNull(creationVisits.bestTimeMs)));
  for (const r of rows) map.set(r.creationId, r.timeMs!);
  return map;
}

export const toFlagClub = (c: ClubRow | undefined) => (c ? { id: c.id, name: c.name, emoji: c.emoji, color: c.color } : null);

/** Serializer bound to one viewer: knows whose faces the viewer may see. */
export async function flagSerializer(db: DB, viewer: UserRow, userIds: string[]) {
  const ids = [...new Set(userIds)];
  const [users, clubs, friends] = await Promise.all([usersMap(db, ids), clubsOf(db, ids), viewer.role === 'child' ? approvedFriendIds(db, viewer.id) : Promise.resolve([] as string[])]);
  const known = new Set([viewer.id, ...friends]);
  const adult = viewer.role !== 'child'; // parents/admin reviewing: they see who it is
  return (userId: string, timeMs: number) => ({
    user: adult || known.has(userId) ? toClubUser(users.get(userId), userId) : null,
    club: toFlagClub(clubs.get(userId)),
    timeMs,
    mine: userId === viewer.id,
  });
}
