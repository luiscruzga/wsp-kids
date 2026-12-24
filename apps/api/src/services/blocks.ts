/**
 * Blocks an adult can put on a kid: one chat, one friend (messages and calls), every chat, the games, or the whole app.
 * They live in `child_settings`. Family chats and calls (the kid with their own adults) and SOS are never blocked.
 */
import { eq, inArray } from 'drizzle-orm';
import type { MiddlewareHandler } from 'hono';
import type { DB } from '../db/client.js';
import { calls, childSettings, roomMembers, rooms, type ChildSettingsRow, type UserRow } from '../db/schema.js';
import { ApiError } from '../lib/errors.js';
import type { AppEnv } from '../types.js';
import { familyRoomIds, getSettings } from './access.js';

export type BlockScope = 'app' | 'chat' | 'games' | 'room' | 'friend';
type RoomRef = { id: string; kind: string; directKey: string | null; familyGroup?: boolean };

const MESSAGES: Record<BlockScope, string> = {
  app: 'Tus papás pausaron Pandi por ahora 💛. Puedes hablar con tu familia.',
  chat: 'Tus papás pausaron el chat por ahora 💛. Puedes hablar con tu familia.',
  games: 'Tus papás pausaron los juegos por ahora 💛',
  room: 'Tus papás pausaron este chat por ahora 💛',
  friend: 'Tus papás pausaron los mensajes y llamadas con este amigo 💛',
};

const blocked = (scope: BlockScope, message = MESSAGES[scope]) => new ApiError(403, 'blocked', message, { scope });

/** Something in these settings can close a chat. */
const closesChats = (s: ChildSettingsRow) => s.appBlocked || s.chatBlocked || s.blockedRoomIds.length > 0 || s.blockedFriendIds.length > 0;

/** Why this kid can't use a (non-family) room, or null. A room where everybody else is a blocked friend counts as that friend. */
function scopeFor(s: ChildSettingsRow, roomId: string, otherIds: string[]): BlockScope | null {
  if (s.appBlocked) return 'app';
  if (s.chatBlocked) return 'chat';
  if (s.blockedRoomIds.includes(roomId)) return 'room';
  if (otherIds.length && otherIds.every((id) => s.blockedFriendIds.includes(id))) return 'friend';
  return null;
}

async function membersByRoom(db: DB, roomIds: string[]) {
  const out = new Map<string, string[]>();
  const rows = await db.select({ roomId: roomMembers.roomId, userId: roomMembers.userId }).from(roomMembers).where(inArray(roomMembers.roomId, roomIds));
  for (const r of rows) out.set(r.roomId, [...(out.get(r.roomId) ?? []), r.userId]);
  return out;
}

/** Rooms closed for this user and why (adults: none). */
export async function blockedRooms(db: DB, userId: string, roomRows: RoomRef[]): Promise<Map<string, BlockScope>> {
  const out = new Map<string, BlockScope>();
  if (!roomRows.length) return out;
  const [s] = await db.select().from(childSettings).where(eq(childSettings.childId, userId)).limit(1);
  if (!s || !closesChats(s)) return out;
  const family = await familyRoomIds(db, roomRows);
  const members = await membersByRoom(db, roomRows.map((r) => r.id));
  for (const r of roomRows) {
    if (family.has(r.id)) continue;
    const scope = scopeFor(s, r.id, (members.get(r.id) ?? []).filter((id) => id !== userId));
    if (scope) out.set(r.id, scope);
  }
  return out;
}

/** Of `userIds`, the ones for whom this room is closed (they get no pushes from it). */
export async function usersBlockedInRoom(db: DB, roomId: string, userIds: string[]): Promise<Set<string>> {
  const out = new Set<string>();
  if (!userIds.length) return out;
  const settings = (await db.select().from(childSettings).where(inArray(childSettings.childId, userIds))).filter(closesChats);
  if (!settings.length) return out;
  const [room] = await db.select().from(rooms).where(eq(rooms.id, roomId)).limit(1);
  if (!room || (await familyRoomIds(db, [room])).has(room.id)) return out;
  const members = (await membersByRoom(db, [roomId])).get(roomId) ?? [];
  for (const s of settings) if (scopeFor(s, roomId, members.filter((id) => id !== s.childId))) out.add(s.childId);
  return out;
}

/**
 * 403 `blocked` when the kid can't use this room. With `write`, also when it's a one-on-one chat the other kid's adults
 * closed (that chat or this friend): nobody would read it, so better say it than let them talk to the void.
 */
export async function assertRoomOpen(db: DB, user: UserRow, room: RoomRef, { write = true }: { write?: boolean } = {}) {
  if (user.role !== 'child') return;
  const own = (await blockedRooms(db, user.id, [room])).get(room.id);
  if (own) throw blocked(own);
  if (!write || room.kind !== 'direct' || !room.directKey) return;
  const other = room.directKey.split(':').find((id) => id !== user.id);
  if (!other) return;
  const theirs = (await blockedRooms(db, other, [room])).get(room.id);
  if (theirs === 'room' || theirs === 'friend') throw blocked('friend', 'Este chat está en pausa por ahora 💛');
}

/** Before opening a chat or a room with these friends: chat open, and nobody blocked in either direction. */
export async function assertFriendsOpen(db: DB, user: UserRow, friendIds: string[]) {
  if (user.role !== 'child' || !friendIds.length) return;
  const s = await getSettings(db, user.id);
  if (s.appBlocked) throw blocked('app');
  if (s.chatBlocked) throw blocked('chat');
  if (friendIds.some((id) => s.blockedFriendIds.includes(id))) throw blocked('friend');
  const theirs = await db.select({ ids: childSettings.blockedFriendIds }).from(childSettings).where(inArray(childSettings.childId, friendIds));
  if (theirs.some((t) => t.ids.includes(user.id))) throw blocked('friend', 'Por ahora no puedes chatear con este amigo 💛');
}

export async function assertGamesOpen(db: DB, user: UserRow) {
  if (user.role === 'child' && (await getSettings(db, user.id)).gamesBlocked) throw blocked('games');
}

/** With the app blocked only this works: my account, sync, notices, SOS, and what family chats need (rooms are checked one by one). */
const APP_OPEN = [
  /^GET \/v1\/me$/,
  /^POST \/v1\/me\/location$/,
  /^\w+ \/v1\/devices$/,
  /^\w+ \/v1\/notifications(\/|$)/,
  /^GET \/v1\/(sync|friends|family|presence|screen-time|links\/preview)$/,
  /^\w+ \/v1\/presence$/,
  /^POST \/v1\/(sos|media|family\/group)$/,
  /^GET \/v1\/(gifs|stickers)(\/|$)/,
  /^\w+ \/v1\/(rooms|calls)(\/|$)/,
];

/** With games blocked, nothing that plays, creates or shares games (reading stays: the app hides those screens). Aprender stays open. */
const GAME_WRITES = /^(POST|PUT|PATCH|DELETE) \/v1\/(games|creations|creator|conquest|tycoon|pets|clubs|parade|progress\/dares)(\/|$)/;

/** Kids can always see the room's card (the app shows why it's paused), leave it and hang up. */
const ROOM_FREE = /^(GET \/v1\/rooms\/[^/]+|POST \/v1\/rooms\/[^/]+\/(leave|read))$/;

export const enforceBlocks: MiddlewareHandler<AppEnv> = async (c, next) => {
  const user = c.get('user');
  if (user.role !== 'child') return next();
  const db = c.get('db');
  const s = await getSettings(db, user.id);
  const req = `${c.req.method} ${c.req.path}`;
  if (s.appBlocked && !APP_OPEN.some((r) => r.test(req))) throw blocked('app');
  if (s.gamesBlocked && GAME_WRITES.test(req)) throw blocked('games');

  // reading (the chat polls every few seconds) only depends on the kid's own blocks
  if (c.req.method === 'GET' && !closesChats(s)) return next();
  let roomId = ROOM_FREE.test(req) ? undefined : /^\w+ \/v1\/rooms\/([^/]+)/.exec(req)?.[1];
  const callId = /^POST \/v1\/calls\/([^/]+)\/join$/.exec(req)?.[1];
  if (callId) roomId = (await db.select({ roomId: calls.roomId }).from(calls).where(eq(calls.id, callId)).limit(1))[0]?.roomId;
  if (roomId) {
    const [room] = await db.select().from(rooms).where(eq(rooms.id, roomId)).limit(1);
    // not a member: let the route answer 404
    const members = room ? ((await membersByRoom(db, [room.id])).get(room.id) ?? []) : [];
    if (room && members.includes(user.id)) await assertRoomOpen(db, user, room, { write: c.req.method !== 'GET' });
  }
  await next();
};
