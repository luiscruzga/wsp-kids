import { and, desc, eq, gt, inArray, isNull, sql } from 'drizzle-orm';
import { PLATFORM_LABEL, unfurl } from './links.js';
import type { DB } from '../db/client.js';
import { alerts, games, media, messages, moderationTerms, roomMembers, rooms, users, type MessageMeta, type MessageRow, type RoomRow, type UserRow } from '../db/schema.js';
import { ApiError, badRequest, disabled, notFound } from '../lib/errors.js';
import { newId } from '../lib/ids.js';
import { inQuietHours } from '../lib/time.js';
import { analyze, CATEGORY_LABELS, kidWarning, setExtraTerms, severityRank, shouldNotify, type Category, type Severity } from '../moderation/index.js';
import { getSettings, isFamilyRoom, parentIdsOf, roomMemberIds, settingsMap, usersMap } from './access.js';
import { notifyUsers, sendPush } from './push.js';
import { assertTimeLeft } from './screen-time.js';
import { assertNotSpamming } from './antispam.js';
import { assertGamesOpen } from './blocks.js';
import { applyStickerToMessage } from './stickers.js';
import { formatClock, previewOf, toMessage } from './serialize.js';
import { loadReplies } from './chat-extras.js';
import { bumpChallenges } from './progress.js';
import { env } from '../env.js';
import { lookupGif, normalizeGifQuery } from '../routes/gifs.js';

let termsLoadedAt = 0;
export async function refreshTerms(db: DB, force = false) {
  if (!force && Date.now() - termsLoadedAt < 60_000) return;
  termsLoadedAt = Date.now();
  try {
    const rows = await db.select().from(moderationTerms).where(eq(moderationTerms.enabled, true));
    setExtraTerms(rows.map((r) => ({ term: r.term, category: r.category as Category, severity: r.severity })));
  } catch (e) {
    console.warn('[moderation] could not load terms', e);
  }
}

export const STICKERS = ['wave', 'heart', 'lol', 'gg', 'party', 'cool', 'thumbs', 'star', 'fire', 'sleep', 'hug', 'wow'] as const;

export interface SendInput {
  kind: 'text' | 'image' | 'game' | 'sticker' | 'arcade' | 'link' | 'voice' | 'gif';
  /** 'gif': GIPHY id and the search it came from (feeds "más buscados") */
  gifId?: string;
  gifQuery?: string;
  /** reply: quoted message of the same room */
  replyToId?: string;
  /** 'link': the shared URL (allowed platforms only, see services/links.ts) */
  url?: string;
  body?: string;
  /** 'arcade': Arcade game id (format only: the catalog lives in the app) */
  arcadeId?: string;
  mediaId?: string;
  gameId?: string;
  sticker?: string;
  /** stickers: custom sticker, shared pack card, sound (see services/stickers.ts) */
  stickerId?: string;
  stickerPackId?: string;
  audioMediaId?: string;
  soundId?: string;
  voiceEffect?: 'normal' | 'ardilla' | 'robot' | 'gigante';
  clientId?: string;
}

/**
 * Enforces quiet hours and the daily limit for kids. `family`: chats and calls with their own adults are always
 * allowed (like SOS), so it only returns the settings.
 */
export async function assertKidCanUse(db: DB, user: UserRow, opts: { family?: boolean } = {}) {
  if (user.role !== 'child') return;
  const s = await getSettings(db, user.id);
  if (opts.family) return s;
  if (s.quietHoursEnabled && inQuietHours(s.quietStart, s.quietEnd)) {
    throw new ApiError(423, 'quiet_hours', `Es hora de descansar 🌙. Pandi vuelve a las ${s.quietEnd}.`);
  }
  // daily limit + bonus (approved requests / chores) → 423 time_up
  await assertTimeLeft(db, user);
  return s;
}

export async function sendMessage(db: DB, user: UserRow, roomId: string, input: SendInput, origin: string) {
  const [room] = await db.select().from(rooms).where(eq(rooms.id, roomId)).limit(1);
  if (!room) throw notFound('Sala');
  const memberIds = await roomMemberIds(db, roomId);
  if (!memberIds.includes(user.id)) throw notFound('Sala');
  const family = await isFamilyRoom(db, room);
  const settings = await assertKidCanUse(db, user, { family });
  if (input.kind === 'game' || input.kind === 'arcade') await assertGamesOpen(db, user);
  await assertNotSpamming(db, user, room, input.kind, (input.body ?? '').trim()); // chat extras: antispam (429 slow_down)

  const meta: MessageMeta = {};
  if (input.clientId) meta.clientId = input.clientId;
  let text = (input.body ?? '').trim();

  if (input.kind === 'text') {
    if (!text) throw badRequest('El mensaje está vacío');
  } else if (input.kind === 'image') {
    if (settings && !settings.canImages) throw disabled('Tus papás desactivaron el envío de imágenes');
    if (!input.mediaId) throw badRequest('Falta la imagen');
    const [m] = await db.select().from(media).where(eq(media.id, input.mediaId)).limit(1);
    if (!m || m.ownerId !== user.id || m.kind !== 'chat') throw notFound('Imagen');
    if (m.roomId && m.roomId !== roomId) throw badRequest('La imagen pertenece a otra sala');
    if (!m.roomId) await db.update(media).set({ roomId }).where(eq(media.id, m.id));
    meta.mediaId = m.id;
    if (m.width) meta.width = m.width;
    if (m.height) meta.height = m.height;
  } else if (input.kind === 'game') {
    if (!input.gameId) throw badRequest('Falta el juego');
    const [g] = await db.select().from(games).where(eq(games.id, input.gameId)).limit(1);
    if (!g) throw notFound('Juego');
    if (settings?.blockedGameIds?.includes(g.id)) throw disabled('Tus papás bloquearon este juego');
    meta.gameId = g.id;
    await db.update(games).set({ recommendCount: sql`${games.recommendCount} + 1` }).where(eq(games.id, g.id));
  } else if (input.kind === 'arcade') {
    if (!input.arcadeId || !/^[a-z0-9-]{1,40}$/.test(input.arcadeId)) throw badRequest('Falta el juego');
    meta.arcadeId = input.arcadeId;
    text = text.slice(0, 80) || '🎮 ¡Juguemos!';
  } else if (input.kind === 'link') {
    if (settings && !settings.canLinks) throw disabled('Tus papás aún no activaron compartir videos 🎬');
    const preview = input.url ? await unfurl(input.url) : null;
    if (!preview) throw badRequest('Solo se pueden compartir videos de TikTok, Instagram, YouTube, Spotify o Roblox');
    meta.link = preview;
    text = text.replace(input.url!, '').trim().slice(0, 300);
  } else if (input.kind === 'sticker') {
    await applyStickerToMessage(db, user, settings, input, meta);
  } else if (input.kind === 'voice') {
    if (settings && !settings.canVoice) throw disabled('Tus papás desactivaron los audios');
    if (!input.mediaId) throw badRequest('Falta el audio');
    const [m] = await db.select().from(media).where(eq(media.id, input.mediaId)).limit(1);
    if (!m || m.ownerId !== user.id || m.kind !== 'audio' || m.roomId !== roomId) throw notFound('Audio');
    meta.mediaId = m.id;
    meta.audioDurationMs = m.durationMs ?? undefined;
    text = '';
  } else if (input.kind === 'gif') {
    if (settings && !settings.canImages) throw disabled('Tus papás desactivaron el envío de imágenes y GIFs');
    if (!env.giphyApiKey) throw disabled('Los GIFs aún no están activados');
    const gif = input.gifId ? await lookupGif(input.gifId) : null;
    if (!gif) throw badRequest('Ese GIF no está disponible');
    meta.gif = gif;
    const q = normalizeGifQuery(input.gifQuery);
    if (q) meta.gifQuery = q;
    text = '';
  }

  let replyToId: string | null = null;
  if (input.replyToId) {
    const [q] = await db.select({ id: messages.id, deletedAt: messages.deletedAt }).from(messages).where(and(eq(messages.id, input.replyToId), eq(messages.roomId, roomId))).limit(1);
    if (!q || q.deletedAt) throw notFound('Mensaje');
    replyToId = q.id;
  }

  await refreshTerms(db);
  let mod = text ? analyze(text) : null;
  // shared videos: the title is checked too (the URL itself is not "an external link to a stranger": it's an allowed platform)
  if (meta.link?.title) {
    const t = analyze(meta.link.title);
    if (t.flagged) {
      const severity = mod?.severity && severityRank(mod.severity) > severityRank(t.severity!) ? mod.severity : t.severity;
      mod = mod
        ? { ...mod, flagged: true, categories: [...new Set([...mod.categories, ...t.categories])], severity, hits: [...mod.hits, ...t.hits] }
        : { ...t, masked: text, maskedChanged: false };
    }
  }
  let body = text;
  let bodyOriginal: string | null = null;
  const maskNeeded = mod?.flagged && (mod.categories.includes('personal_info') || (settings?.maskBadWords ?? true));
  if (mod && maskNeeded && mod.maskedChanged) {
    body = mod.masked;
    bodyOriginal = text;
  }

  const [msg] = await db
    .insert(messages)
    .values({
      id: newId(),
      roomId,
      senderId: user.id,
      kind: input.kind,
      body,
      bodyOriginal,
      replyToId,
      meta: Object.keys(meta).length ? meta : null,
      flagged: Boolean(mod?.flagged),
      flagCategories: mod?.categories ?? [],
      severity: mod?.severity ? severityRank(mod.severity) : 0,
    })
    .returning();
  await db.update(rooms).set({ updatedAt: msg!.createdAt }).where(eq(rooms.id, roomId));

  const others = memberIds.filter((id) => id !== user.id);
  const tasks: Promise<unknown>[] = [];
  if (mod?.flagged) tasks.push(createModerationAlerts(db, msg!, user, room.name, memberIds, mod.categories, mod.severity!, mod.hits.map((h) => h.term), text));
  // new-message push for the other kids (short preview, masked)
  const preview = input.kind === 'text' ? body.slice(0, 120) : input.kind === 'image' ? '📷 Imagen' : input.kind === 'game' ? '🎮 Te recomendó un juego' : input.kind === 'arcade' ? `🕹️ ${body}` : input.kind === 'link' ? `🎬 Compartió un video de ${PLATFORM_LABEL[meta.link!.platform]}` : input.kind === 'voice' ? `🎤 Audio (${formatClock(meta.audioDurationMs ?? 0)})` : input.kind === 'gif' ? '🎞️ GIF' : '✨ Sticker';
  tasks.push(notifyNewMessage(db, room, user, others, preview));
  // progress: "Manda un sticker a un amigo" challenges
  if (input.kind === 'sticker' && user.role === 'child' && others.length) tasks.push(bumpChallenges(db, user.id, [{ metric: 'sticker_sent', amount: 1 }]));
  await Promise.allSettled(tasks);

  const replies = await loadReplies(db, [msg!]);
  const umap = await usersMap(db, [user.id, ...[...replies.values()].map((q) => q.senderId ?? '')]);
  const gmap = meta.gameId ? new Map((await db.select().from(games).where(eq(games.id, meta.gameId))).map((g) => [g.id, g])) : new Map();
  return {
    message: toMessage(msg!, { origin, users: umap, games: gmap, viewerId: user.id, replies }),
    moderation: {
      flagged: Boolean(mod?.flagged),
      categories: mod?.categories ?? [],
      masked: Boolean(bodyOriginal),
      warning: mod ? kidWarning(mod.categories) : null,
    },
  };
}

const SEVERITY_ORDER: Category[] = ['self_harm', 'stranger_danger', 'sexual', 'scam', 'violence', 'personal_info', 'bullying', 'profanity'];

/** One alert per child in the room; parents get in-app notifications + push based on sensitivity. */
export async function createModerationAlerts(
  db: DB,
  msg: MessageRow,
  sender: UserRow,
  roomName: string,
  memberIds: string[],
  categories: Category[],
  severity: Severity,
  terms: string[],
  originalText: string,
) {
  // family chat: the adult is already reading it, so only the kid's own messages raise alerts (for all their adults)
  if (sender.role !== 'child') {
    const [room] = await db.select().from(rooms).where(eq(rooms.id, msg.roomId)).limit(1);
    if (room && (await isFamilyRoom(db, room))) return;
  }
  const kids = await usersMap(db, memberIds);
  const childIds = [...kids.values()].filter((u) => u.role === 'child').map((u) => u.id);
  if (!childIds.length) return;
  const category = SEVERITY_ORDER.find((c) => categories.includes(c)) ?? categories[0] ?? 'other';
  const excerpt = originalText.slice(0, 280);
  await db.insert(alerts).values(
    childIds.map((childId) => ({
      id: newId(),
      childId,
      roomId: msg.roomId,
      messageId: msg.id,
      category,
      severity,
      excerpt,
      matchedTerms: terms.slice(0, 20),
      meta: { senderId: sender.id, senderName: sender.displayName },
    })),
  );

  const parents = await parentIdsOf(db, childIds);
  const smap = await settingsMap(db, childIds);
  const toNotify = new Map<string, { push: boolean; childNames: string[] }>();
  for (const childId of childIds) {
    const s = smap.get(childId)!;
    const push = shouldNotify(severity, s.alertSensitivity);
    for (const p of parents.get(childId) ?? []) {
      const cur = toNotify.get(p) ?? { push: false, childNames: [] };
      cur.push ||= push;
      cur.childNames.push(kids.get(childId)!.displayName);
      toNotify.set(p, cur);
    }
  }
  const label = CATEGORY_LABELS[category] ?? 'Alerta';
  const emoji = severity === 'high' ? '🚨' : severity === 'medium' ? '⚠️' : '🔔';
  await Promise.allSettled(
    [...toNotify.entries()].map(([parentId, info]) =>
      notifyUsers(
        db,
        [parentId],
        {
          type: 'alert',
          title: `${emoji} ${label} en "${roomName}"`,
          body: `${sender.displayName} escribió algo que revisar (${info.childNames.join(', ')} está en la sala).`,
          data: { roomId: msg.roomId, messageId: msg.id, category, severity },
        },
        info.push,
        'alerts',
      ),
    ),
  );
}

export async function messageRowsForIds(db: DB, ids: string[]) {
  if (!ids.length) return [];
  return db.select().from(messages).where(inArray(messages.id, ids));
}

export async function senderChildMap(db: DB, ids: string[]) {
  if (!ids.length) return new Map<string, UserRow>();
  const rows = await db.select().from(users).where(and(inArray(users.id, ids)));
  return new Map(rows.map((r) => [r.id, r]));
}

/**
 * New-message push, one per chat like WhatsApp: with 2+ unread messages in the chat the notification says
 * "3 mensajes nuevos" and shows the last lines, and (same tag) replaces the previous one instead of stacking.
 */
export async function notifyNewMessage(db: DB, room: RoomRow, sender: UserRow, recipientIds: string[], preview: string) {
  if (!recipientIds.length) return;
  const base = { data: { type: 'message', roomId: room.id }, channelId: 'default' as const, tag: `room-${room.id}` };
  const single = { ...base, title: `${sender.displayName} · ${room.emoji} ${room.name}`, body: preview };
  const reads = await db.select({ userId: roomMembers.userId, lastReadAt: roomMembers.lastReadAt }).from(roomMembers).where(and(eq(roomMembers.roomId, room.id), inArray(roomMembers.userId, recipientIds)));
  const since = new Date(Math.min(...reads.map((r) => (r.lastReadAt ?? new Date(0)).getTime()), Date.now() - 2 * 86_400_000));
  const recent = await db
    .select({ senderId: messages.senderId, kind: messages.kind, body: messages.body, meta: messages.meta, createdAt: messages.createdAt })
    .from(messages)
    .where(and(eq(messages.roomId, room.id), gt(messages.createdAt, since), isNull(messages.deletedAt), inArray(messages.kind, ['text', 'image', 'game', 'sticker', 'arcade', 'link', 'voice', 'poll', 'gif', 'announcement'])))
    .orderBy(desc(messages.createdAt))
    .limit(60);
  const names = await usersMap(db, [...new Set(recent.map((m) => m.senderId ?? ''))]);
  const groups = new Map<string, string[]>();
  const payloads = new Map<string, Parameters<typeof sendPush>[2]>();
  for (const userId of recipientIds) {
    const lastRead = reads.find((r) => r.userId === userId)?.lastReadAt?.getTime() ?? 0;
    const unread = recent.filter((m) => m.senderId && m.senderId !== userId && m.createdAt.getTime() > lastRead);
    let payload = single;
    if (unread.length >= 2) {
      const lines = unread
        .slice(0, 4)
        .reverse()
        .map((m) => (room.kind === 'group' ? `${names.get(m.senderId!)?.displayName ?? ''}: ` : '') + previewOf(m).slice(0, 80));
      const n = unread.length >= 60 ? '60+' : String(unread.length);
      payload = { ...base, title: `${room.kind === 'group' ? `${room.emoji} ${room.name}` : sender.displayName} · ${n} mensajes nuevos`, body: lines.join('\n') };
    }
    const key = JSON.stringify([payload.title, payload.body]);
    groups.set(key, [...(groups.get(key) ?? []), userId]);
    payloads.set(key, payload);
  }
  await Promise.allSettled([...groups.entries()].map(([key, ids]) => sendPush(db, ids, payloads.get(key)!)));
}
