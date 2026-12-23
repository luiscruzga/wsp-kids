/**
 * Comunicados ("drop in", like Alexa): an adult records a voice message or writes a short text in a family chat and
 * it plays out loud on every other member's phone, whatever they are doing (other app, game, call).
 *
 * Delivery: a visible push on the `announcements` channel (in case the phone can't play it) plus a data-only push
 * that wakes the app's background task, which plays it; with the app open, `/v1/sync` lists the ones still unheard
 * (last 15 min) and the app plays them right away. `heard` marks it, so the sender sees who listened.
 */
import { and, asc, eq, gt, inArray, isNull, ne, sql } from 'drizzle-orm';
import type { DB } from '../db/client.js';
import { media, messages, roomMembers, rooms, type MessageMeta, type UserRow } from '../db/schema.js';
import { badRequest, forbidden, notFound } from '../lib/errors.js';
import { newId } from '../lib/ids.js';
import { analyze } from '../moderation/index.js';
import { isFamilyRoom, roomMemberIds, usersMap } from './access.js';
import { sendPush } from './push.js';
import { formatClock, signedMediaUrl, toMessage, toUser } from './serialize.js';

/** Unheard announcements older than this are not played any more (only shown in the chat). */
export const ANNOUNCEMENT_TTL_MS = 15 * 60_000;
export const ANNOUNCEMENT_MAX_MS = 30_000;
export const ANNOUNCEMENT_TEXT_MAX = 200;

export interface AnnouncementInput {
  mediaId?: string;
  body?: string;
  clientId?: string;
}

/** What the app needs to play it (sync and the data-only push). */
export interface LiveAnnouncement {
  id: string;
  roomId: string;
  roomName: string;
  sender: { id: string; displayName: string; avatarUrl: string | null } | null;
  body: string;
  audioUrl: string | null;
  durationMs: number;
  createdAt: string;
}

export async function sendAnnouncement(db: DB, user: UserRow, roomId: string, input: AnnouncementInput, origin: string) {
  const [room] = await db.select().from(rooms).where(eq(rooms.id, roomId)).limit(1);
  if (!room) throw notFound('Sala');
  const memberIds = await roomMemberIds(db, roomId);
  if (!memberIds.includes(user.id)) throw notFound('Sala');
  if (user.role === 'child') throw forbidden('Solo los adultos pueden mandar comunicados');
  if (!(await isFamilyRoom(db, room))) throw badRequest('Los comunicados son para los chats familiares');

  const text = (input.body ?? '').trim().replace(/\s+/g, ' ');
  if (text.length > ANNOUNCEMENT_TEXT_MAX) throw badRequest(`El comunicado puede tener hasta ${ANNOUNCEMENT_TEXT_MAX} letras`);
  if (!text && !input.mediaId) throw badRequest('Graba un audio o escribe el comunicado');
  if (text && analyze(text).flagged) throw badRequest('Revisa el texto del comunicado: tiene palabras que Pandi no deja pasar');

  const meta: MessageMeta = { heardBy: [] };
  if (input.clientId) meta.clientId = input.clientId;
  if (input.mediaId) {
    const [m] = await db.select().from(media).where(eq(media.id, input.mediaId)).limit(1);
    if (!m || m.ownerId !== user.id || m.kind !== 'audio' || m.roomId !== roomId) throw notFound('Audio');
    if ((m.durationMs ?? 0) > ANNOUNCEMENT_MAX_MS + 1000) throw badRequest('El comunicado puede durar hasta 30 segundos');
    meta.mediaId = m.id;
    meta.audioDurationMs = m.durationMs ?? undefined;
  }

  const [msg] = await db
    .insert(messages)
    .values({ id: newId(), roomId, senderId: user.id, kind: 'announcement', body: text, meta })
    .returning();
  await db.update(rooms).set({ updatedAt: msg!.createdAt }).where(eq(rooms.id, roomId));

  const others = memberIds.filter((id) => id !== user.id);
  const live = toLive(msg!, room.name, user, origin);
  const title = `📢 Comunicado de ${user.displayName}`;
  const body = text || `🎤 Mensaje de voz (${formatClock(meta.audioDurationMs ?? 0)})`;
  await Promise.allSettled([
    sendPush(db, others, { title, body, data: { type: 'announcement', roomId, messageId: msg!.id }, channelId: 'announcements', priority: 'high', tag: `announcement-${msg!.id}` }),
    sendPush(db, others, { title, body, data: { type: 'announcement', roomId, dropIn: live }, priority: 'high', dataOnly: true }),
  ]);

  const umap = await usersMap(db, [user.id]);
  return { message: toMessage(msg!, { origin, users: umap, games: new Map(), viewerId: user.id }) };
}

function toLive(m: typeof messages.$inferSelect, roomName: string, sender: UserRow | undefined, origin: string): LiveAnnouncement {
  return {
    id: m.id,
    roomId: m.roomId,
    roomName,
    sender: sender ? (({ id, displayName, avatarUrl }) => ({ id, displayName, avatarUrl }))(toUser(sender)) : null,
    body: m.body,
    audioUrl: m.meta?.mediaId ? signedMediaUrl(origin, m.meta.mediaId) : null,
    durationMs: m.meta?.audioDurationMs ?? 0,
    createdAt: m.createdAt.toISOString(),
  };
}

/** Announcements in my rooms from the last 15 minutes that I haven't heard yet (oldest first). */
export async function pendingAnnouncements(db: DB, user: UserRow, roomIds: string[], origin: string): Promise<LiveAnnouncement[]> {
  if (!roomIds.length) return [];
  const rows = await db
    .select({ m: messages, roomName: rooms.name })
    .from(messages)
    .innerJoin(rooms, eq(rooms.id, messages.roomId))
    .where(
      and(
        inArray(messages.roomId, roomIds),
        eq(messages.kind, 'announcement'),
        isNull(messages.deletedAt),
        ne(messages.senderId, user.id),
        gt(messages.createdAt, new Date(Date.now() - ANNOUNCEMENT_TTL_MS)),
        sql`not coalesce(${messages.meta}->'heardBy', '[]'::jsonb) ? ${user.id}`,
      ),
    )
    .orderBy(asc(messages.createdAt))
    .limit(5);
  if (!rows.length) return [];
  const senders = await usersMap(db, rows.map((r) => r.m.senderId ?? ''));
  return rows.map((r) => toLive(r.m, r.roomName, senders.get(r.m.senderId ?? ''), origin));
}

/** "Ya lo escuché": adds me to heardBy (idempotent, atomic). */
export async function markAnnouncementHeard(db: DB, user: UserRow, roomId: string, messageId: string) {
  const [member] = await db.select({ userId: roomMembers.userId }).from(roomMembers).where(and(eq(roomMembers.roomId, roomId), eq(roomMembers.userId, user.id))).limit(1);
  if (!member) throw notFound('Sala');
  const [m] = await db.select({ id: messages.id, kind: messages.kind, senderId: messages.senderId }).from(messages).where(and(eq(messages.id, messageId), eq(messages.roomId, roomId))).limit(1);
  if (!m || m.kind !== 'announcement') throw notFound('Comunicado');
  if (m.senderId === user.id) return { ok: true };
  await db
    .update(messages)
    .set({
      meta: sql`jsonb_set(coalesce(${messages.meta}, '{}'::jsonb), '{heardBy}', coalesce(${messages.meta}->'heardBy', '[]'::jsonb) || ${JSON.stringify([user.id])}::jsonb)`,
      updatedAt: new Date(),
    })
    .where(and(eq(messages.id, m.id), sql`not coalesce(${messages.meta}->'heardBy', '[]'::jsonb) ? ${user.id}`));
  return { ok: true };
}
