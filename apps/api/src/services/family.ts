/**
 * Family group ("🏠 Familia"): one group room per family, where a family is every kid who shares at least one
 * adult (also through siblings) plus all of those kids' adults — the connected component of `parent_children`.
 * Kids from other families never get in: the only way into a family is a parent ↔ child link.
 * Membership is recomputed from the links (open the group, link or unlink an adult, add a kid).
 */
import { and, desc, eq, inArray, or } from 'drizzle-orm';
import type { DB } from '../db/client.js';
import { messages, parentChildren, roomMembers, rooms, users, type RoomRow, type UserRow } from '../db/schema.js';
import { badRequest, conflict } from '../lib/errors.js';
import { newId } from '../lib/ids.js';
import { usersMap } from './access.js';

export const FAMILY_GROUP_MAX = 30;

/** Every user connected to `userId` through parent ↔ child links (includes userId). */
export async function familyOf(db: DB, userId: string, cap = FAMILY_GROUP_MAX + 1): Promise<Set<string>> {
  const seen = new Set([userId]);
  let frontier = [userId];
  while (frontier.length && seen.size < cap) {
    const links = await db
      .select({ p: parentChildren.parentId, c: parentChildren.childId })
      .from(parentChildren)
      .where(or(inArray(parentChildren.parentId, frontier), inArray(parentChildren.childId, frontier)));
    const next: string[] = [];
    for (const l of links) {
      for (const id of [l.p, l.c]) {
        if (!seen.has(id)) {
          seen.add(id);
          next.push(id);
        }
      }
    }
    frontier = next;
  }
  return seen;
}

async function membersOf(db: DB, roomId: string) {
  return (await db.select({ userId: roomMembers.userId }).from(roomMembers).where(eq(roomMembers.roomId, roomId))).map((m) => m.userId);
}

/** Family groups where any of `userIds` is a member, newest first. */
async function familyGroupsWith(db: DB, userIds: string[]): Promise<RoomRow[]> {
  if (!userIds.length) return [];
  const rows = await db
    .selectDistinct({ room: rooms })
    .from(rooms)
    .innerJoin(roomMembers, eq(roomMembers.roomId, rooms.id))
    .where(and(eq(rooms.familyGroup, true), inArray(roomMembers.userId, userIds)));
  return rows.map((r) => r.room).sort((a, b) => b.updatedAt.getTime() - a.updatedAt.getTime());
}

/** Makes the room's members exactly `family`; leaves a system message for changes. */
async function setMembers(db: DB, room: RoomRow, family: Set<string>) {
  const current = new Set(await membersOf(db, room.id));
  const toAdd = [...family].filter((id) => !current.has(id));
  const toRemove = [...current].filter((id) => !family.has(id));
  if (toRemove.length) await db.delete(roomMembers).where(and(eq(roomMembers.roomId, room.id), inArray(roomMembers.userId, toRemove)));
  if (toAdd.length) await db.insert(roomMembers).values(toAdd.map((userId) => ({ roomId: room.id, userId }))).onConflictDoNothing();
  if (!toAdd.length && !toRemove.length) return;
  const umap = await usersMap(db, [...toAdd, ...toRemove]);
  const names = (ids: string[]) => ids.map((id) => umap.get(id)?.displayName).filter(Boolean).join(', ');
  const parts = [toAdd.length ? `Se unió ${names(toAdd)}` : '', toRemove.length ? `Salió ${names(toRemove)}` : ''].filter(Boolean);
  if (current.size) await db.insert(messages).values({ id: newId(), roomId: room.id, kind: 'system', body: `${parts.join(' · ')} 🏠` });
}

/** Opens (or creates) the caller's family group with its current members. */
export async function ensureFamilyGroup(db: DB, user: UserRow): Promise<RoomRow> {
  const family = await familyOf(db, user.id);
  if (family.size > FAMILY_GROUP_MAX) throw conflict(`El grupo familiar admite hasta ${FAMILY_GROUP_MAX} integrantes`);
  if (family.size < 3) throw badRequest('Para un grupo familiar hacen falta al menos 3 integrantes. Usa el chat de a dos 💬');
  const [existing] = await familyGroupsWith(db, [...family]);
  if (existing) {
    await setMembers(db, existing, family);
    return existing;
  }
  const [room] = await db
    .insert(rooms)
    .values({ id: newId(), kind: 'group', familyGroup: true, name: 'Familia', emoji: '🏠', color: '#2EC4A6', createdBy: user.id })
    .returning();
  await db.insert(roomMembers).values([...family].map((userId) => ({ roomId: room!.id, userId, role: userId === user.id ? ('owner' as const) : ('member' as const) })));
  await db.insert(messages).values({ id: newId(), roomId: room!.id, kind: 'system', body: `${user.displayName} creó el grupo familiar 🏠` });
  return room!;
}

/**
 * After links change: every family group that includes one of `userIds` keeps the family that holds most of its
 * current members (a split family keeps the group on the bigger side; the rest just leave it). When a link joins two
 * families that both had a group, the newest group gets everyone and the older one is closed.
 */
export async function syncFamilyGroups(db: DB, userIds: string[]) {
  const claimed = new Set<string>(); // families merged by a new link: the newest group stays, the others close
  for (const room of await familyGroupsWith(db, userIds)) {
    const members = await membersOf(db, room.id);
    let best: Set<string> | null = null;
    let bestCount = -1;
    const done = new Set<string>();
    for (const m of members) {
      if (done.has(m)) continue;
      const fam = await familyOf(db, m);
      const count = members.filter((x) => fam.has(x)).length;
      for (const x of members) if (fam.has(x)) done.add(x);
      if (count > bestCount || (count === bestCount && room.createdBy && fam.has(room.createdBy))) {
        best = fam;
        bestCount = count;
      }
    }
    if (!best || best.size < 2 || best.size > FAMILY_GROUP_MAX || [...best].some((id) => claimed.has(id))) {
      // nothing left to share (or too big): the group is closed for everyone
      await db.delete(roomMembers).where(eq(roomMembers.roomId, room.id));
      continue;
    }
    await setMembers(db, room, best);
    for (const id of best) claimed.add(id);
  }
}

/** People in the caller's family (without the caller), for the UI. */
export async function familyMembers(db: DB, user: UserRow): Promise<{ members: UserRow[]; tooBig: boolean }> {
  const family = await familyOf(db, user.id);
  family.delete(user.id);
  const list = [...family].slice(0, FAMILY_GROUP_MAX);
  const rows = list.length ? await db.select().from(users).where(inArray(users.id, list)) : [];
  return { members: rows.sort((a, b) => (a.role === b.role ? a.displayName.localeCompare(b.displayName) : a.role === 'child' ? 1 : -1)), tooBig: family.size + 1 > FAMILY_GROUP_MAX };
}

export async function familyGroupOf(db: DB, userId: string): Promise<RoomRow | null> {
  const [room] = await db
    .select({ room: rooms })
    .from(rooms)
    .innerJoin(roomMembers, eq(roomMembers.roomId, rooms.id))
    .where(and(eq(rooms.familyGroup, true), eq(roomMembers.userId, userId)))
    .orderBy(desc(rooms.updatedAt))
    .limit(1);
  return room?.room ?? null;
}
