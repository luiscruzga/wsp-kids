import { and, eq, inArray, sql } from 'drizzle-orm';
import { PLATFORM_LABEL, unfurl } from './links.js';
import type { DB } from '../db/client.js';
import { alerts, games, media, messages, moderationTerms, rooms, users, type MessageMeta, type MessageRow, type UserRow } from '../db/schema.js';
import { ApiError, badRequest, disabled, notFound } from '../lib/errors.js';
import { newId } from '../lib/ids.js';
import { inQuietHours } from '../lib/time.js';
import { analyze, CATEGORY_LABELS, kidWarning, setExtraTerms, severityRank, shouldNotify, type Category, type Severity } from '../moderation/index.js';
import { getSettings, isFamilyRoom, parentIdsOf, roomMemberIds, settingsMap, usersMap } from './access.js';
import { notifyUsers, sendPush } from './push.js';
import { assertTimeLeft } from './screen-time.js';
import { assertNotSpamming } from './antispam.js';
import { applyStickerToMessage } from './stickers.js';
import { toMessage } from './serialize.js';
import { bumpChallenges } from './progress.js';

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
  kind: 'text' | 'image' | 'game' | 'sticker' | 'arcade' | 'link';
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
  const preview = input.kind === 'text' ? body.slice(0, 120) : input.kind === 'image' ? '📷 Imagen' : input.kind === 'game' ? '🎮 Te recomendó un juego' : input.kind === 'arcade' ? `🕹️ ${body}` : input.kind === 'link' ? `🎬 Compartió un video de ${PLATFORM_LABEL[meta.link!.platform]}` : '✨ Sticker';
  tasks.push(sendPush(db, others, { title: `${user.displayName} · ${room.emoji} ${room.name}`, body: preview, data: { type: 'message', roomId }, channelId: 'default' }));
  // progress: "Manda un sticker a un amigo" challenges
  if (input.kind === 'sticker' && user.role === 'child' && others.length) tasks.push(bumpChallenges(db, user.id, [{ metric: 'sticker_sent', amount: 1 }]));
  await Promise.allSettled(tasks);

  const umap = new Map([[user.id, user]]);
  const gmap = meta.gameId ? new Map((await db.select().from(games).where(eq(games.id, meta.gameId))).map((g) => [g.id, g])) : new Map();
  return {
    message: toMessage(msg!, { origin, users: umap, games: gmap }),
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
