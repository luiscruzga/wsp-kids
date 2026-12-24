import { and, asc, count, desc, eq, gt, ilike, inArray, isNull, lt, sql } from 'drizzle-orm';
import { likeEscape, offsetOf, paged } from '../lib/pagination.js';
import { reconcileCalls } from './call-presence.js';
import type { DB } from '../db/client.js';
import { callParticipants, calls, messages, roomMembers, type MessageRow, type RoomRow, type UserRow } from '../db/schema.js';
import { familyRoomIds, gamesMap, usersMap } from './access.js';
import { blockedRooms, type BlockScope } from './blocks.js';
import { loadPolls, loadReplies } from './chat-extras.js';
import { toCall, toMessage, toUser } from './serialize.js';

export const CALL_MAX_AGE_MS = 4 * 3600_000;

/** Serializes rooms in batch (members, last message, unread count for `viewerId`, active call). */
export async function buildRooms(db: DB, roomRows: RoomRow[], viewerId: string | null, origin: string) {
  if (!roomRows.length) return [];
  const ids = roomRows.map((r) => r.id);
  const members = await db.select().from(roomMembers).where(inArray(roomMembers.roomId, ids));

  // last message per room (DISTINCT ON)
  const lastRows = (await db
    .selectDistinctOn([messages.roomId])
    .from(messages)
    .where(inArray(messages.roomId, ids))
    .orderBy(messages.roomId, desc(messages.createdAt))) as MessageRow[];

  const unreadMap = new Map<string, number>();
  if (viewerId) {
    const unread = await db
      .select({ roomId: messages.roomId, n: sql<number>`count(*)::int` })
      .from(messages)
      .innerJoin(roomMembers, and(eq(roomMembers.roomId, messages.roomId), eq(roomMembers.userId, viewerId)))
      .where(
        and(
          inArray(messages.roomId, ids),
          sql`${messages.senderId} is distinct from ${viewerId}`,
          sql`${messages.createdAt} > coalesce(${roomMembers.lastReadAt}, ${roomMembers.joinedAt})`,
        ),
      )
      .groupBy(messages.roomId);
    for (const u of unread) unreadMap.set(u.roomId, Number(u.n));
  }

  const maybeActive = await db
    .select()
    .from(calls)
    .where(and(inArray(calls.roomId, ids), isNull(calls.endedAt), gt(calls.startedAt, new Date(Date.now() - CALL_MAX_AGE_MS))));
  // ask LiveKit who is really there: closed apps don't leave a call "en curso" for hours
  const endedNow = await reconcileCalls(db, maybeActive);
  const active = maybeActive.filter((a) => !endedNow.has(a.id));
  const parts = active.length ? await db.select().from(callParticipants).where(inArray(callParticipants.callId, active.map((a) => a.id))) : [];

  const umap = await usersMap(db, [...members.map((m) => m.userId), ...lastRows.map((m) => m.senderId ?? ''), ...active.map((a) => a.startedBy ?? '')]);
  const gmap = await gamesMap(db, lastRows.map((m) => m.meta?.gameId ?? ''));
  const family = await familyRoomIds(db, roomRows);
  const closed = viewerId ? await blockedRooms(db, viewerId, roomRows) : new Map<string, BlockScope>();

  return roomRows.map((r) => {
    const block = closed.get(r.id) ?? null;
    // paused by the kid's adults: the room is listed, but nothing of what happens inside
    const last = block ? undefined : lastRows.find((m) => m.roomId === r.id);
    const call = block ? undefined : active.find((a) => a.roomId === r.id);
    return {
      id: r.id,
      kind: r.kind,
      /** Direct chat between a kid and one of their adults. */
      family: family.has(r.id),
      /** The whole family's group (see services/family.ts): members are managed by the server. */
      familyGroup: r.familyGroup,
      name: r.name,
      emoji: r.emoji,
      color: r.color,
      iconUrl: r.iconUrl ?? null,
      wallpaper: r.wallpaper ?? null,
      /** Caller's own override ("solo para mí"); null for parents' incognito views. */
      myWallpaper: viewerId ? (members.find((m) => m.roomId === r.id && m.userId === viewerId)?.wallpaper ?? null) : null,
      createdBy: r.createdBy,
      members: members
        .filter((m) => m.roomId === r.id)
        .map((m) => umap.get(m.userId))
        .filter((u): u is UserRow => Boolean(u))
        .map((u) => toUser(u)),
      lastMessage: last ? toMessage(last, { origin, users: umap, games: gmap }) : null,
      unreadCount: block ? 0 : (unreadMap.get(r.id) ?? 0),
      /** Why the viewer (a kid) can't use it; null = open. */
      blocked: block,
      /** where the "Mensajes no leídos" divider goes (the viewer's last read, or when they joined) */
      myLastReadAt: (() => {
        const me = viewerId ? members.find((m) => m.roomId === r.id && m.userId === viewerId) : undefined;
        return me ? (me.lastReadAt ?? me.joinedAt).toISOString() : null;
      })(),
      activeCall: call
        ? toCall(call, umap.get(call.startedBy ?? ''), parts.filter((p) => p.callId === call.id && !p.hidden && !p.leftAt).length)
        : null,
      updatedAt: r.updatedAt.toISOString(),
    };
  });
}

export async function listMessages(
  db: DB,
  roomId: string,
  opts: {
    after?: string;
    before?: string;
    limit: number;
    origin: string;
    canSeeOriginal?: (m: MessageRow) => boolean;
    // ── chat extras ──
    /** Kid views: hides messages deleted "solo para mí" and fills myVotes. */
    viewerId?: string;
    /** Parent/admin views keep deleted content and edit history. */
    parentView?: boolean;
    /** Also return `changes`: already-loaded messages edited/deleted/voted since this ISO time. */
    changedSince?: string;
  },
) {
  const serverTime = new Date().toISOString();
  const notHidden = opts.viewerId && !opts.parentView ? sql`not (${messages.hiddenFor} @> ${JSON.stringify([opts.viewerId])}::jsonb)` : undefined;
  let rows: MessageRow[];
  let nextCursor: string | null = null;
  if (opts.after) {
    const after = new Date(opts.after);
    rows = await db
      .select()
      .from(messages)
      .where(and(eq(messages.roomId, roomId), gt(messages.createdAt, after), notHidden))
      .orderBy(asc(messages.createdAt))
      .limit(opts.limit);
  } else {
    // `before` cursor = ISO timestamp of the oldest message already loaded
    const before = opts.before ? new Date(opts.before) : null;
    rows = await db
      .select()
      .from(messages)
      .where(and(eq(messages.roomId, roomId), before ? lt(messages.createdAt, before) : undefined, notHidden))
      .orderBy(desc(messages.createdAt))
      .limit(opts.limit + 1);
    const hasMore = rows.length > opts.limit;
    rows = rows.slice(0, opts.limit).reverse();
    nextCursor = hasMore && rows[0] ? rows[0].createdAt.toISOString() : null;
  }
  const changed = opts.changedSince
    ? await db
        .select()
        .from(messages)
        .where(
          and(
            eq(messages.roomId, roomId),
            gt(messages.updatedAt, new Date(opts.changedSince)),
            opts.after ? sql`${messages.createdAt} <= ${new Date(opts.after)}` : undefined,
          ),
        )
        .orderBy(asc(messages.updatedAt))
        .limit(100)
    : [];
  const all = [...rows, ...changed];
  const replies = await loadReplies(db, all);
  const umap = await usersMap(db, [...all, ...replies.values()].map((m) => m.senderId ?? ''));
  const gmap = await gamesMap(db, all.map((m) => m.meta?.gameId ?? ''));
  const polls = await loadPolls(db, all, umap);
  const ctx = { origin: opts.origin, users: umap, games: gmap, canSeeOriginal: opts.canSeeOriginal, viewerId: opts.viewerId, parentView: opts.parentView, polls, replies };
  return {
    items: rows.map((m) => toMessage(m, ctx)),
    nextCursor,
    ...(opts.changedSince ? { changes: changed.map((m) => toMessage(m, ctx)) } : {}),
    serverTime,
  };
}

export async function searchMessages(db: DB, roomId: string, viewerId: string, q: { q: string; page: number; pageSize: number; order: 'asc' | 'desc' }, origin: string) {
  const where = and(
    eq(messages.roomId, roomId),
    isNull(messages.deletedAt),
    inArray(messages.kind, ['text', 'image', 'link', 'poll', 'arcade']),
    ilike(messages.body, `%${likeEscape(q.q)}%`),
    sql`not (${messages.hiddenFor} @> ${JSON.stringify([viewerId])}::jsonb)`,
  );
  const [{ n }] = (await db.select({ n: count() }).from(messages).where(where)) as [{ n: number }];
  const rows = await db
    .select()
    .from(messages)
    .where(where)
    .orderBy(q.order === 'asc' ? asc(messages.createdAt) : desc(messages.createdAt))
    .limit(q.pageSize)
    .offset(offsetOf(q.page, q.pageSize));
  const umap = await usersMap(db, rows.map((m) => m.senderId ?? ''));
  const ctx = { origin, users: umap, games: new Map(), viewerId };
  return paged(rows.map((m) => toMessage(m, ctx)), Number(n), q.page, q.pageSize);
}
