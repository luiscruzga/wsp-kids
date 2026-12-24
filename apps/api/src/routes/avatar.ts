/**
 * Avatar 3D + skins (texture atlases with Pandi's own UV layout, stored as PNG media kind 'avatar').
 * Authorization: skins are visible to their owner, the owner's parents/admin, approved friends when `shared`,
 * users that saved them and members of a room where the skin was sent. Everything else → 404.
 */
import { Hono } from 'hono';
import { and, asc, count, desc, eq, inArray, sql } from 'drizzle-orm';
import { z } from 'zod';
import type { DB } from '../db/client.js';
import { avatarProfiles, media, messages, roomMembers, rooms, skinSaves, skins, users, type SkinRow, type UserRow } from '../db/schema.js';
import { badRequest, conflict, disabled, inappropriate, notFound } from '../lib/errors.js';
import { body, param, query } from '../lib/http.js';
import { newId } from '../lib/ids.js';
import { offsetOf, paged } from '../lib/pagination.js';
import { rateLimit } from '../lib/rate-limit.js';
import { analyze } from '../moderation/index.js';
import { approvedFriendIds, getSettings, isParentOf, requireChildOf, requireRoomMember, roomMemberIds, usersMap } from '../services/access.js';
import { assertRoomOpen } from '../services/blocks.js';
import { assertKidCanUse, refreshTerms } from '../services/messages.js';
import { sendPush } from '../services/push.js';
import { avatarMediaUrl, toMessage, toUser } from '../services/serialize.js';
import type { AppEnv } from '../types.js';
import { deleteMedia } from './media.js';
import { assertAvatarUnlocked, recordAchievement } from '../services/progress.js';

export const MAX_SKINS_PER_USER = 100;

// ───────────────────────── validation ─────────────────────────

const zHex = z.string().regex(/^#[0-9a-fA-F]{6}$/);
const zOpt = z.string().regex(/^[a-z0-9-]{1,24}$/);
const part = z.object({ style: zOpt, color: zHex, color2: zHex.optional() }).strict();

export const avatarConfigSchema = z
  .object({
    v: z.literal(1),
    body: zOpt,
    skinTone: zHex,
    eyes: zOpt,
    mouth: zOpt,
    brows: zOpt.optional(),
    cheeks: z.boolean().optional(),
    eyeColor: zHex.optional(),
    hair: part,
    top: part,
    bottom: part,
    shoes: part,
    hat: part,
    glasses: part,
    back: part,
    skinId: z.string().uuid().nullable().optional(),
    faceOverSkin: z.boolean().optional(),
  })
  .strict();
export type AvatarConfig = z.infer<typeof avatarConfigSchema>;

// ───────────────────────── helpers ─────────────────────────

export function toSkin(s: SkinRow, owner: UserRow | undefined, origin: string, viewer: { id: string; saved?: boolean }) {
  return {
    id: s.id,
    owner: owner ? toUser(owner) : null,
    name: s.name,
    textureUrl: avatarMediaUrl(origin, s.mediaId),
    source: s.source,
    shared: s.shared,
    mine: s.ownerId === viewer.id,
    saved: Boolean(viewer.saved),
    createdAt: s.createdAt.toISOString(),
    updatedAt: s.updatedAt.toISOString(),
  };
}

async function serializeSkins(db: DB, rows: SkinRow[], origin: string, viewer: UserRow) {
  const owners = await usersMap(db, rows.map((r) => r.ownerId));
  const saved = rows.length
    ? new Set(
        (await db.select({ id: skinSaves.skinId }).from(skinSaves).where(and(eq(skinSaves.userId, viewer.id), inArray(skinSaves.skinId, rows.map((r) => r.id))))).map(
          (r) => r.id,
        ),
      )
    : new Set<string>();
  return rows.map((r) => toSkin(r, owners.get(r.ownerId), origin, { id: viewer.id, saved: saved.has(r.id) }));
}

/** True when `viewer` may see the skin (see file header). */
export async function canViewSkin(db: DB, viewer: UserRow, s: SkinRow): Promise<boolean> {
  if (s.ownerId === viewer.id || viewer.role === 'admin') return true;
  if (viewer.role === 'parent') return isParentOf(db, viewer.id, s.ownerId);
  const [saved] = await db.select({ u: skinSaves.userId }).from(skinSaves).where(and(eq(skinSaves.userId, viewer.id), eq(skinSaves.skinId, s.id))).limit(1);
  if (saved) return true;
  if (s.shared && (await approvedFriendIds(db, viewer.id)).includes(s.ownerId)) return true;
  const [sent] = await db
    .select({ id: messages.id })
    .from(messages)
    .innerJoin(roomMembers, and(eq(roomMembers.roomId, messages.roomId), eq(roomMembers.userId, viewer.id)))
    .where(and(eq(messages.kind, 'skin'), sql`${messages.meta}->>'skinId' = ${s.id}`))
    .limit(1);
  return Boolean(sent);
}

async function loadVisibleSkin(db: DB, viewer: UserRow, id: string) {
  const [s] = await db.select().from(skins).where(eq(skins.id, id)).limit(1);
  if (!s || !(await canViewSkin(db, viewer, s))) throw notFound('Skin');
  return s;
}

async function loadOwnSkin(db: DB, viewer: UserRow, id: string) {
  const [s] = await db.select().from(skins).where(eq(skins.id, id)).limit(1);
  if (!s || s.ownerId !== viewer.id) throw notFound('Skin');
  return s;
}

async function assertSkinMedia(db: DB, user: UserRow, mediaId: string) {
  const [m] = await db.select({ id: media.id, ownerId: media.ownerId, kind: media.kind, mime: media.mime }).from(media).where(eq(media.id, mediaId)).limit(1);
  if (!m || m.ownerId !== user.id || m.kind !== 'avatar') throw notFound('Imagen');
  if (m.mime !== 'image/png') throw badRequest('La skin debe ser una imagen PNG');
}

async function assertNameOk(db: DB, name: string) {
  await refreshTerms(db);
  if (analyze(name).flagged) throw inappropriate('Ese nombre no está permitido en Pandi. ¡Prueba con otro! 🙂');
}

/** Image-based skins (photo of a drawing / internet image) follow the child's image permission. */
async function assertImagesAllowed(db: DB, user: UserRow) {
  if (user.role !== 'child') return;
  const s = await getSettings(db, user.id);
  if (!s.canImages) throw disabled('Tus papás desactivaron las imágenes, así que no puedes usar skins hechas con fotos');
}

async function avatarOf(db: DB, target: UserRow, origin: string, viewer: UserRow) {
  const [row] = await db.select().from(avatarProfiles).where(eq(avatarProfiles.userId, target.id)).limit(1);
  const config = (row?.config ?? null) as AvatarConfig | null;
  let skin = null;
  if (config?.skinId) {
    const [s] = await db.select().from(skins).where(eq(skins.id, config.skinId)).limit(1);
    if (s) skin = (await serializeSkins(db, [s], origin, viewer))[0]!;
  }
  return { userId: target.id, config, avatarUrl: target.avatarUrl, skin, updatedAt: row?.updatedAt.toISOString() ?? null };
}

// ───────────────────────── routes ─────────────────────────

export const avatarRoutes = new Hono<AppEnv>();

avatarRoutes.get('/avatar', async (c) => c.json(await avatarOf(c.get('db'), c.get('user'), c.get('origin'), c.get('user'))));

avatarRoutes.put('/avatar', rateLimit('avatar', 30, 60_000), async (c) => {
  const db = c.get('db');
  const user = c.get('user');
  const input = await body(c, z.object({ config: avatarConfigSchema, snapshotMediaId: z.string().uuid().nullable().optional() }).strict());
  if (input.config.skinId) await loadVisibleSkin(db, user, input.config.skinId);
  if (user.role === 'child') {
    // progress: some options unlock with the level (kept if the avatar already had them)
    const [prev] = await db.select({ config: avatarProfiles.config }).from(avatarProfiles).where(eq(avatarProfiles.userId, user.id)).limit(1);
    await assertAvatarUnlocked(db, user.id, input.config as Record<string, unknown>, prev?.config ?? null);
  }
  let avatarUrl: string | undefined;
  if (input.snapshotMediaId) {
    const [m] = await db.select({ ownerId: media.ownerId, kind: media.kind }).from(media).where(eq(media.id, input.snapshotMediaId)).limit(1);
    if (!m || m.ownerId !== user.id || m.kind !== 'avatar') throw notFound('Imagen');
    avatarUrl = avatarMediaUrl(c.get('origin'), input.snapshotMediaId);
  }
  const now = new Date();
  const values = { config: input.config as Record<string, unknown>, updatedAt: now, ...(input.snapshotMediaId !== undefined ? { snapshotMediaId: input.snapshotMediaId } : {}) };
  await db
    .insert(avatarProfiles)
    .values({ userId: user.id, ...values })
    .onConflictDoUpdate({ target: avatarProfiles.userId, set: values });
  let target = user;
  if (avatarUrl) {
    const [u] = await db.update(users).set({ avatarUrl, updatedAt: now }).where(eq(users.id, user.id)).returning();
    target = u!;
  }
  return c.json(await avatarOf(db, target, c.get('origin'), user));
});

/** Another user's avatar: self, approved friend (kids), parent of the child, or admin. Else 404. */
avatarRoutes.get('/users/:id/avatar', async (c) => {
  const db = c.get('db');
  const viewer = c.get('user');
  const id = param(c, 'id');
  const [target] = await db.select().from(users).where(eq(users.id, id)).limit(1);
  if (!target) throw notFound('Usuario');
  let ok = target.id === viewer.id || viewer.role === 'admin';
  if (!ok && viewer.role === 'parent') ok = await isParentOf(db, viewer.id, target.id);
  if (!ok && viewer.role === 'child' && target.role === 'child') ok = (await approvedFriendIds(db, viewer.id)).includes(target.id);
  if (!ok && viewer.role === 'child' && target.role === 'parent') ok = await isParentOf(db, target.id, viewer.id);
  if (!ok) throw notFound('Usuario');
  return c.json(await avatarOf(db, target, c.get('origin'), viewer));
});

const listQuery = z
  .object({
    scope: z.enum(['mine', 'saved', 'friends']).default('mine'),
    page: z.coerce.number().int().min(1).max(100000).default(1),
    pageSize: z.coerce.number().int().min(1).max(50).default(20),
    sort: z.enum(['createdAt', 'name']).default('createdAt'),
    order: z.enum(['asc', 'desc']).default('desc'),
    q: z.string().trim().max(40).optional(),
  })
  .strict();

avatarRoutes.get('/skins', async (c) => {
  const db = c.get('db');
  const user = c.get('user');
  const q = query(c, listQuery);
  let where;
  if (q.scope === 'mine') where = eq(skins.ownerId, user.id);
  else if (q.scope === 'saved') {
    const ids = (await db.select({ id: skinSaves.skinId }).from(skinSaves).where(eq(skinSaves.userId, user.id))).map((r) => r.id);
    where = ids.length ? inArray(skins.id, ids) : sql`false`;
  } else {
    const friends = user.role === 'child' ? await approvedFriendIds(db, user.id) : [];
    where = friends.length ? and(eq(skins.shared, true), inArray(skins.ownerId, friends)) : sql`false`;
  }
  if (q.q) where = and(where, sql`lower(${skins.name}) like ${`%${q.q.toLowerCase().replace(/[\\%_]/g, (m) => `\\${m}`)}%`}`);
  const [{ total }] = (await db.select({ total: count() }).from(skins).where(where)) as [{ total: number }];
  const col = q.sort === 'name' ? skins.name : skins.createdAt;
  const rows = await db
    .select()
    .from(skins)
    .where(where)
    .orderBy(q.order === 'asc' ? asc(col) : desc(col), desc(skins.id))
    .limit(q.pageSize)
    .offset(offsetOf(q.page, q.pageSize));
  return c.json(paged(await serializeSkins(db, rows, c.get('origin'), user), Number(total), q.page, q.pageSize));
});

const zName = z.string().trim().min(1).max(40);

avatarRoutes.post('/skins', rateLimit('skins', 30, 60_000), async (c) => {
  const db = c.get('db');
  const user = c.get('user');
  const input = await body(c, z.object({ name: zName, mediaId: z.string().uuid(), source: z.enum(['paint', 'image', 'template']).default('paint'), shared: z.boolean().default(false) }).strict());
  if (input.source === 'image') await assertImagesAllowed(db, user);
  await assertSkinMedia(db, user, input.mediaId);
  await assertNameOk(db, input.name);
  const [{ n }] = (await db.select({ n: count() }).from(skins).where(eq(skins.ownerId, user.id))) as [{ n: number }];
  if (Number(n) >= MAX_SKINS_PER_USER) throw conflict(`Ya tienes ${MAX_SKINS_PER_USER} skins. Borra alguna para crear otra.`);
  const [row] = await db.insert(skins).values({ id: newId(), ownerId: user.id, name: input.name, mediaId: input.mediaId, source: input.source, shared: input.shared }).returning();
  if (user.role === 'child') await recordAchievement(db, user.id, 'skin', { skinId: row!.id, name: row!.name }).catch(() => {}); // shareable on the wall
  return c.json((await serializeSkins(db, [row!], c.get('origin'), user))[0], 201);
});

avatarRoutes.get('/skins/:id', async (c) => {
  const db = c.get('db');
  const user = c.get('user');
  const s = await loadVisibleSkin(db, user, param(c, 'id'));
  return c.json((await serializeSkins(db, [s], c.get('origin'), user))[0]);
});

avatarRoutes.patch('/skins/:id', async (c) => {
  const db = c.get('db');
  const user = c.get('user');
  const s = await loadOwnSkin(db, user, param(c, 'id'));
  const input = await body(c, z.object({ name: zName.optional(), shared: z.boolean().optional(), mediaId: z.string().uuid().optional() }).strict());
  if (input.name) await assertNameOk(db, input.name);
  if (input.mediaId) {
    if (s.source === 'image') await assertImagesAllowed(db, user);
    await assertSkinMedia(db, user, input.mediaId);
  }
  const [row] = await db
    .update(skins)
    .set({ ...input, updatedAt: new Date() })
    .where(eq(skins.id, s.id))
    .returning();
  // old texture is no longer used by this skin (sent cards keep pointing at it: keep it)
  return c.json((await serializeSkins(db, [row!], c.get('origin'), user))[0]);
});

avatarRoutes.delete('/skins/:id', async (c) => {
  const db = c.get('db');
  const user = c.get('user');
  const s = await loadOwnSkin(db, user, param(c, 'id'));
  await db.delete(skins).where(eq(skins.id, s.id));
  // drop the texture unless it is still the avatar snapshot or used by another skin
  const [other] = await db.select({ id: skins.id }).from(skins).where(eq(skins.mediaId, s.mediaId)).limit(1);
  if (!other) await deleteMedia(db, [s.mediaId]).catch(() => {});
  await db
    .update(avatarProfiles)
    .set({ config: sql`${avatarProfiles.config} - 'skinId'`, updatedAt: new Date() })
    .where(and(eq(avatarProfiles.userId, user.id), sql`${avatarProfiles.config}->>'skinId' = ${s.id}`));
  return c.body(null, 204);
});

avatarRoutes.post('/skins/:id/save', async (c) => {
  const db = c.get('db');
  const user = c.get('user');
  const s = await loadVisibleSkin(db, user, param(c, 'id'));
  if (s.ownerId === user.id) throw conflict('Esta skin ya es tuya');
  await db.insert(skinSaves).values({ userId: user.id, skinId: s.id }).onConflictDoNothing();
  return c.json((await serializeSkins(db, [s], c.get('origin'), user))[0]);
});

avatarRoutes.delete('/skins/:id/save', async (c) => {
  const db = c.get('db');
  const user = c.get('user');
  await db.delete(skinSaves).where(and(eq(skinSaves.userId, user.id), eq(skinSaves.skinId, param(c, 'id'))));
  return c.json({ ok: true });
});

/** Sends a skin card to a room (kind 'skin'). Room members can then see, try and save it. */
avatarRoutes.post('/skins/:id/send', rateLimit('skin-send', 20, 60_000), async (c) => {
  const db = c.get('db');
  const user = c.get('user');
  const s = await loadVisibleSkin(db, user, param(c, 'id'));
  const input = await body(c, z.object({ roomId: z.string().uuid(), clientId: z.string().max(64).optional() }).strict());
  const room = await requireRoomMember(db, input.roomId, user.id);
  await assertRoomOpen(db, user, room);
  await assertKidCanUse(db, user);
  if (s.source === 'image') await assertImagesAllowed(db, user);
  const [msg] = await db
    .insert(messages)
    .values({
      id: newId(),
      roomId: room.id,
      senderId: user.id,
      kind: 'skin',
      body: s.name,
      meta: { skinId: s.id, skinName: s.name, skinMediaId: s.mediaId, ...(input.clientId ? { clientId: input.clientId } : {}) },
    })
    .returning();
  await db.update(rooms).set({ updatedAt: msg!.createdAt }).where(eq(rooms.id, room.id));
  const others = (await roomMemberIds(db, room.id)).filter((id) => id !== user.id);
  await sendPush(db, others, { title: `${user.displayName} · ${room.emoji} ${room.name}`, body: '👕 Te compartió una skin', data: { type: 'message', roomId: room.id }, channelId: 'default' }).catch(() => {});
  return c.json({ message: toMessage(msg!, { origin: c.get('origin'), users: new Map([[user.id, user]]), games: new Map() }) }, 201);
});

// ───────────────────────── parents ─────────────────────────

export const parentAvatarRoutes = new Hono<AppEnv>();

/** Every skin a child created (including image-based ones), like the image log. */
parentAvatarRoutes.get('/children/:id/skins', async (c) => {
  const db = c.get('db');
  const user = c.get('user');
  const child = await requireChildOf(db, user, param(c, 'id'));
  const q = query(c, z.object({ page: listQuery.shape.page, pageSize: listQuery.shape.pageSize, source: z.enum(['paint', 'image', 'template']).optional() }).strict());
  const where = and(eq(skins.ownerId, child.id), q.source ? eq(skins.source, q.source) : undefined);
  const [{ total }] = (await db.select({ total: count() }).from(skins).where(where)) as [{ total: number }];
  const rows = await db.select().from(skins).where(where).orderBy(desc(skins.createdAt)).limit(q.pageSize).offset(offsetOf(q.page, q.pageSize));
  return c.json(paged(await serializeSkins(db, rows, c.get('origin'), user), Number(total), q.page, q.pageSize));
});
