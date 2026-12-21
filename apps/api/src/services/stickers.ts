import { and, asc, count, desc, eq, inArray, sql } from 'drizzle-orm';
import type { DB } from '../db/client.js';
import {
  media,
  messages,
  roomMembers,
  stickerPackSaves,
  stickerPacks,
  stickers,
  type ChildSettingsRow,
  type MessageMeta,
  type StickerPackRow,
  type StickerRow,
  type UserRow,
} from '../db/schema.js';
import { badRequest, disabled, inappropriate, notFound } from '../lib/errors.js';
import { newId } from '../lib/ids.js';
import { analyze } from '../moderation/index.js';
import { isParentOf, usersMap } from './access.js';
import { signedMediaUrl, toUser } from './serialize.js';
import { assertStickerUnlocked } from './progress.js';

/** Original sticker ids from before the sticker library (still valid). */
export const LEGACY_STICKERS = ['wave', 'heart', 'lol', 'gg', 'party', 'cool', 'thumbs', 'star', 'fire', 'sleep', 'hug', 'wow'] as const;
/** Built-in stickers live in the app as `pack:slug` (e.g. `pandi:feliz`, `chile:bacan`). */
export const BUILTIN_STICKER_RE = /^[a-z]{2,16}:[a-z0-9-]{1,40}$/;
export const isBuiltinSticker = (id: string) => (LEGACY_STICKERS as readonly string[]).includes(id) || BUILTIN_STICKER_RE.test(id);

/** Built-in sound effects shipped with the app (assets/sounds). */
export const SOUND_IDS = ['boing', 'pop', 'tada', 'risa', 'redoble', 'silbido', 'laser', 'moneda', 'burbuja', 'ding', 'bocina', 'triste', 'aplausos', 'grillos', 'beso', 'magia'] as const;
export const VOICE_EFFECTS = ['normal', 'ardilla', 'robot', 'gigante'] as const;

export const MAX_PACKS = 20;
export const MAX_STICKERS_PER_PACK = 30;
export const MAX_FAVORITES = 50;

export function moderateStickerText(text: string | null | undefined, what = 'Ese texto') {
  const t = (text ?? '').trim();
  if (!t) return null;
  const mod = analyze(t);
  if (mod.flagged) throw inappropriate(`${what} no está permitido en Pandi 🙊`);
  return t;
}

export function toCustomSticker(s: StickerRow, origin: string) {
  return { id: s.id, packId: s.packId, imageUrl: signedMediaUrl(origin, s.mediaId), text: s.text, emoji: s.emoji, createdAt: s.createdAt.toISOString() };
}
export type CustomStickerDTO = ReturnType<typeof toCustomSticker>;

/** Packs with their stickers (≤ 30 each), owner and my relation to them. */
export async function buildPacks(db: DB, packs: StickerPackRow[], viewerId: string, origin: string) {
  if (!packs.length) return [];
  const ids = packs.map((p) => p.id);
  const rows = await db.select().from(stickers).where(inArray(stickers.packId, ids)).orderBy(asc(stickers.createdAt));
  const saves = await db
    .select({ packId: stickerPackSaves.packId })
    .from(stickerPackSaves)
    .where(and(eq(stickerPackSaves.userId, viewerId), inArray(stickerPackSaves.packId, ids)));
  const saved = new Set(saves.map((s) => s.packId));
  const owners = await usersMap(db, packs.map((p) => p.ownerId));
  return packs.map((p) => {
    const items = rows.filter((r) => r.packId === p.id).map((r) => toCustomSticker(r, origin));
    const owner = owners.get(p.ownerId);
    return {
      id: p.id,
      name: p.name,
      emoji: p.emoji,
      isDefault: p.isDefault,
      owner: owner ? toUser(owner) : null,
      mine: p.ownerId === viewerId,
      saved: saved.has(p.id),
      stickerCount: items.length,
      stickers: items,
      createdAt: p.createdAt.toISOString(),
      updatedAt: p.updatedAt.toISOString(),
    };
  });
}

export async function defaultPack(db: DB, user: UserRow): Promise<StickerPackRow> {
  const [p] = await db
    .select()
    .from(stickerPacks)
    .where(and(eq(stickerPacks.ownerId, user.id), eq(stickerPacks.isDefault, true)))
    .limit(1);
  if (p) return p;
  const [created] = await db.insert(stickerPacks).values({ id: newId(), ownerId: user.id, name: 'Mis stickers', emoji: '🎨', isDefault: true }).returning();
  return created!;
}

export async function packSize(db: DB, packId: string) {
  const [r] = await db.select({ n: count() }).from(stickers).where(eq(stickers.packId, packId));
  return Number(r?.n ?? 0);
}

/** A pack is visible to its owner, to users that saved it, to members of rooms where it was shared and to the owner's parents. */
export async function requirePackAccess(db: DB, user: UserRow, packId: string): Promise<StickerPackRow> {
  const [p] = await db.select().from(stickerPacks).where(eq(stickerPacks.id, packId)).limit(1);
  if (!p) throw notFound('Pack');
  if (p.ownerId === user.id || user.role === 'admin') return p;
  const [save] = await db
    .select()
    .from(stickerPackSaves)
    .where(and(eq(stickerPackSaves.userId, user.id), eq(stickerPackSaves.packId, p.id)))
    .limit(1);
  if (save) return p;
  if (user.role === 'parent' && (await isParentOf(db, user.id, p.ownerId))) return p;
  const [shared] = await db
    .select({ id: messages.id })
    .from(messages)
    .innerJoin(roomMembers, and(eq(roomMembers.roomId, messages.roomId), eq(roomMembers.userId, user.id)))
    .where(and(eq(messages.kind, 'sticker'), sql`${messages.meta}->>'stickerPackId' = ${p.id}`))
    .limit(1);
  if (shared) return p;
  throw notFound('Pack');
}

/** A custom sticker can be sent by whoever has it in their library (own pack or a saved pack). */
export async function requireUsableSticker(db: DB, user: UserRow, stickerId: string): Promise<StickerRow> {
  const [s] = await db.select().from(stickers).where(eq(stickers.id, stickerId)).limit(1);
  if (!s) throw notFound('Sticker');
  const [p] = await db.select().from(stickerPacks).where(eq(stickerPacks.id, s.packId)).limit(1);
  if (!p) throw notFound('Sticker');
  if (p.ownerId === user.id) return s;
  const [save] = await db
    .select()
    .from(stickerPackSaves)
    .where(and(eq(stickerPackSaves.userId, user.id), eq(stickerPackSaves.packId, p.id)))
    .limit(1);
  if (!save) throw notFound('Sticker');
  return s;
}

export interface StickerSendInput {
  sticker?: string;
  stickerId?: string;
  stickerPackId?: string;
  audioMediaId?: string;
  soundId?: string;
  voiceEffect?: (typeof VOICE_EFFECTS)[number];
}

/** Validates a `kind: 'sticker'` message and fills its meta. Called from sendMessage. */
export async function applyStickerToMessage(db: DB, user: UserRow, settings: ChildSettingsRow | undefined, input: StickerSendInput, meta: MessageMeta) {
  const chosen = [input.sticker, input.stickerId, input.stickerPackId].filter(Boolean).length;
  if (chosen !== 1) throw badRequest('Elige un sticker');
  if (input.sticker) {
    if (!isBuiltinSticker(input.sticker)) throw badRequest('Sticker inválido');
    if (user.role === 'child') await assertStickerUnlocked(db, user.id, input.sticker); // progress: level-locked packs
    meta.sticker = input.sticker;
  } else if (input.stickerId) {
    if (settings && !settings.canImages) throw disabled('Tus papás desactivaron las imágenes, así que no puedes enviar stickers creados');
    const s = await requireUsableSticker(db, user, input.stickerId);
    meta.stickerId = s.id;
    meta.mediaId = s.mediaId;
    meta.width = 512;
    meta.height = 512;
  } else if (input.stickerPackId) {
    const p = await requirePackAccess(db, user, input.stickerPackId);
    if (!(await packSize(db, p.id))) throw badRequest('El pack está vacío');
    meta.stickerPackId = p.id;
    if (input.audioMediaId || input.soundId) throw badRequest('Un pack no lleva sonido');
    return;
  }
  if (input.audioMediaId && input.soundId) throw badRequest('Elige un solo sonido');
  if (input.audioMediaId) {
    if (settings && !settings.canVoice) throw disabled('Tus papás desactivaron los audios');
    const [m] = await db.select().from(media).where(eq(media.id, input.audioMediaId)).limit(1);
    if (!m || m.ownerId !== user.id || m.kind !== 'audio') throw notFound('Audio');
    meta.audioMediaId = m.id;
    if (m.durationMs) meta.audioDurationMs = m.durationMs;
  } else if (input.soundId) {
    if (!(SOUND_IDS as readonly string[]).includes(input.soundId)) throw badRequest('Sonido inválido');
    meta.soundId = input.soundId;
  }
  if ((meta.audioMediaId || meta.soundId) && input.voiceEffect && input.voiceEffect !== 'normal') meta.voiceEffect = input.voiceEffect;
}

export const packOrder = (sort: 'createdAt' | 'name', order: 'asc' | 'desc') => {
  const col = sort === 'name' ? stickerPacks.name : stickerPacks.createdAt;
  return order === 'asc' ? asc(col) : desc(col);
};
