import { and, eq, inArray, or } from 'drizzle-orm';
import type { DB } from '../db/client.js';
import { childSettings, friendships, games, parentChildren, roomMembers, rooms, users, type ChildSettingsRow, type GameRow, type UserRow } from '../db/schema.js';
import { forbidden, notFound } from '../lib/errors.js';

export async function childIdsOf(db: DB, parentId: string): Promise<string[]> {
  const rows = await db.select({ childId: parentChildren.childId }).from(parentChildren).where(eq(parentChildren.parentId, parentId));
  return rows.map((r) => r.childId);
}

export async function parentIdsOf(db: DB, childIds: string[]): Promise<Map<string, string[]>> {
  const map = new Map<string, string[]>();
  if (!childIds.length) return map;
  const rows = await db.select().from(parentChildren).where(inArray(parentChildren.childId, childIds));
  for (const r of rows) map.set(r.childId, [...(map.get(r.childId) ?? []), r.parentId]);
  return map;
}

export async function isParentOf(db: DB, parentId: string, childId: string) {
  const rows = await db
    .select({ p: parentChildren.parentId })
    .from(parentChildren)
    .where(and(eq(parentChildren.parentId, parentId), eq(parentChildren.childId, childId)))
    .limit(1);
  return rows.length > 0;
}

/** Throws unless `user` is a parent of childId (admins pass). Returns the child row. */
export async function requireChildOf(db: DB, user: UserRow, childId: string): Promise<UserRow> {
  if (user.role !== 'admin' && !(await isParentOf(db, user.id, childId))) throw notFound('Niño/a');
  const [child] = await db.select().from(users).where(eq(users.id, childId)).limit(1);
  if (!child || child.role !== 'child') throw notFound('Niño/a');
  return child;
}

export async function isMember(db: DB, roomId: string, userId: string) {
  const rows = await db
    .select({ u: roomMembers.userId })
    .from(roomMembers)
    .where(and(eq(roomMembers.roomId, roomId), eq(roomMembers.userId, userId)))
    .limit(1);
  return rows.length > 0;
}

export async function requireRoomMember(db: DB, roomId: string, userId: string) {
  const [room] = await db.select().from(rooms).where(eq(rooms.id, roomId)).limit(1);
  if (!room || !(await isMember(db, roomId, userId))) throw notFound('Sala');
  return room;
}

export async function roomMemberIds(db: DB, roomId: string) {
  const rows = await db.select({ userId: roomMembers.userId }).from(roomMembers).where(eq(roomMembers.roomId, roomId));
  return rows.map((r) => r.userId);
}

/** A parent can watch a room when one of their children is a member. Admins can watch every room. */
export async function requireParentRoomAccess(db: DB, user: UserRow, roomId: string) {
  const [room] = await db.select().from(rooms).where(eq(rooms.id, roomId)).limit(1);
  if (!room) throw notFound('Sala');
  if (user.role === 'admin') return room;
  if (user.role !== 'parent') throw forbidden();
  const kids = await childIdsOf(db, user.id);
  if (!kids.length) throw notFound('Sala');
  const rows = await db
    .select({ u: roomMembers.userId })
    .from(roomMembers)
    .where(and(eq(roomMembers.roomId, roomId), inArray(roomMembers.userId, kids)))
    .limit(1);
  if (!rows.length) throw notFound('Sala');
  return room;
}

export async function getSettings(db: DB, childId: string): Promise<ChildSettingsRow> {
  const [s] = await db.select().from(childSettings).where(eq(childSettings.childId, childId)).limit(1);
  if (s) return s;
  const [created] = await db.insert(childSettings).values({ childId }).onConflictDoNothing().returning();
  if (created) return created;
  const [again] = await db.select().from(childSettings).where(eq(childSettings.childId, childId)).limit(1);
  return again!;
}

export async function settingsMap(db: DB, childIds: string[]) {
  const map = new Map<string, ChildSettingsRow>();
  if (!childIds.length) return map;
  const rows = await db.select().from(childSettings).where(inArray(childSettings.childId, childIds));
  for (const r of rows) map.set(r.childId, r);
  for (const id of childIds) if (!map.has(id)) map.set(id, await getSettings(db, id));
  return map;
}

export const pairOf = (a: string, b: string): [string, string] => (a < b ? [a, b] : [b, a]);

export async function approvedFriendIds(db: DB, childId: string): Promise<string[]> {
  const rows = await db
    .select()
    .from(friendships)
    .where(and(eq(friendships.status, 'approved'), or(eq(friendships.childA, childId), eq(friendships.childB, childId))));
  return rows.map((f) => (f.childA === childId ? f.childB : f.childA));
}

type FamilyRoomInput = { id: string; kind: string; directKey: string | null; familyGroup?: boolean };

/**
 * Family chats: direct rooms between a kid and one of their adults (`parent_children`; a link that no longer exists
 * stops counting) and family groups (members kept in sync by services/family.ts).
 */
export async function familyRoomIds(db: DB, roomRows: FamilyRoomInput[]): Promise<Set<string>> {
  const out = new Set<string>(roomRows.filter((r) => r.familyGroup).map((r) => r.id));
  const direct = roomRows.filter((r) => r.kind === 'direct' && r.directKey?.includes(':'));
  if (!direct.length) return out;
  const ids = [...new Set(direct.flatMap((r) => r.directKey!.split(':')))];
  const links = await db
    .select({ p: parentChildren.parentId, c: parentChildren.childId })
    .from(parentChildren)
    .where(and(inArray(parentChildren.parentId, ids), inArray(parentChildren.childId, ids)));
  const pairs = new Set(links.map((l) => `${l.p}:${l.c}`));
  for (const r of direct) {
    const [a, b] = r.directKey!.split(':');
    if (pairs.has(`${a}:${b}`) || pairs.has(`${b}:${a}`)) out.add(r.id);
  }
  return out;
}

export async function isFamilyRoom(db: DB, room: FamilyRoomInput) {
  return (await familyRoomIds(db, [room])).has(room.id);
}

export async function usersMap(db: DB, ids: Iterable<string>) {
  const list = [...new Set([...ids].filter(Boolean))];
  const map = new Map<string, UserRow>();
  if (!list.length) return map;
  const rows = await db.select().from(users).where(inArray(users.id, list));
  for (const r of rows) map.set(r.id, r);
  return map;
}

export async function gamesMap(db: DB, ids: Iterable<string>) {
  const list = [...new Set([...ids].filter(Boolean))];
  const map = new Map<string, GameRow>();
  if (!list.length) return map;
  const rows = await db.select().from(games).where(inArray(games.id, list));
  for (const r of rows) map.set(r.id, r);
  return map;
}

