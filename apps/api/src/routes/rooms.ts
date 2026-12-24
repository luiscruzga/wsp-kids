import { Hono } from 'hono';
import { and, desc, eq, inArray, or } from 'drizzle-orm';
import { z } from 'zod';
import { friendships, media, messages, parentChildren, roomMembers, rooms, users, type Wallpaper } from '../db/schema.js';
import { badRequest, disabled, forbidden, notFound } from '../lib/errors.js';
import { body, param, query, zId } from '../lib/http.js';
import { newId } from '../lib/ids.js';
import { assertAllowedImageUrl, ownMediaIdFromUrl } from '../lib/image-url.js';
import { rateLimit } from '../lib/rate-limit.js';
import { markAnnouncementHeard, sendAnnouncement } from '../services/announcements.js';
import { approvedFriendIds, getSettings, isParentOf, parentIdsOf, requireRoomMember, roomMemberIds, usersMap } from '../services/access.js';
import { assertFriendsOpen } from '../services/blocks.js';
import { ensureFamilyGroup, familyGroupOf, familyMembers } from '../services/family.js';
import { sendMessage } from '../services/messages.js';
import { buildRooms, listMessages, searchMessages } from '../services/rooms.js';
import { signedMediaUrl, toUser } from '../services/serialize.js';
import { assertWallpaperUnlocked } from '../services/progress.js';
import type { AppEnv } from '../types.js';

export const roomRoutes = new Hono<AppEnv>();

const COLORS = ['#FF6B3D', '#4DA8FF', '#2EC4A6', '#FF7AA8', '#7C5CFF', '#FFC83D', '#A6E22E'];
const zColor = z.string().regex(/^#[0-9a-fA-F]{6}$/);
const zEmoji = z.string().min(1).max(16);
const zIconUrl = z.string().trim().max(600).nullable();
const zWallpaper = z
  .object({ kind: z.enum(['preset', 'animated', 'photo']), value: z.string().trim().min(1).max(600) })
  .strict()
  .refine((w) => w.kind === 'photo' || /^[a-z0-9-]{1,40}$/.test(w.value), { message: 'Fondo inválido', path: ['value'] });

roomRoutes.get('/friends', async (c) => {
  const db = c.get('db');
  const user = c.get('user');
  const q = query(c, z.object({ childId: zId.optional() }));
  let childId = user.id;
  if (user.role !== 'child') {
    if (!q.childId) throw badRequest('Falta childId');
    if (user.role !== 'admin' && !(await isParentOf(db, user.id, q.childId))) throw notFound('Niño/a');
    childId = q.childId;
  }
  const rows = await db
    .select()
    .from(friendships)
    .where(and(eq(friendships.status, 'approved'), or(eq(friendships.childA, childId), eq(friendships.childB, childId))));
  const umap = await usersMap(db, rows.map((f) => (f.childA === childId ? f.childB : f.childA)));
  const items = rows
    .map((f) => {
      const u = umap.get(f.childA === childId ? f.childB : f.childA);
      return u ? { friendshipId: f.id, user: toUser(u), since: (f.decidedAt ?? f.createdAt).toISOString() } : null;
    })
    .filter(Boolean)
    .sort((a, b) => a!.user.displayName.localeCompare(b!.user.displayName));
  if (user.role !== 'child') return c.json({ items });
  // the kid's own adults appear first, "como un amigo más" (chat and calls with them are always allowed)
  const family = await db
    .select({ user: users, since: parentChildren.createdAt })
    .from(parentChildren)
    .innerJoin(users, eq(users.id, parentChildren.parentId))
    .where(and(eq(parentChildren.childId, childId), eq(users.status, 'active')));
  const familyItems = family
    .sort((a, b) => a.user.displayName.localeCompare(b.user.displayName))
    .map((f) => ({ friendshipId: `family:${f.user.id}`, user: toUser(f.user), since: f.since.toISOString(), family: true as const }));
  return c.json({ items: [...familyItems, ...items] });
});

/** The caller's family (everyone linked through parent ↔ child, never other families) and its group, if any. */
roomRoutes.get('/family', async (c) => {
  const db = c.get('db');
  const user = c.get('user');
  const { members, tooBig } = await familyMembers(db, user);
  const group = await familyGroupOf(db, user.id);
  return c.json({
    members: members.map((u) => toUser(u)),
    canCreateGroup: members.length >= 2 && !tooBig,
    group: group ? (await buildRooms(db, [group], user.id, c.get('origin')))[0] : null,
  });
});

roomRoutes.post('/family/group', rateLimit('family-group', 20, 60_000), async (c) => {
  const db = c.get('db');
  const user = c.get('user');
  const room = await ensureFamilyGroup(db, user);
  return c.json((await buildRooms(db, [room], user.id, c.get('origin')))[0]);
});

roomRoutes.get('/rooms', async (c) => {
  const db = c.get('db');
  const user = c.get('user');
  const mine = await db.select({ roomId: roomMembers.roomId }).from(roomMembers).where(eq(roomMembers.userId, user.id));
  if (!mine.length) return c.json({ items: [] });
  const rows = await db
    .select()
    .from(rooms)
    .where(inArray(rooms.id, mine.map((m) => m.roomId)))
    .orderBy(desc(rooms.updatedAt))
    .limit(200);
  return c.json({ items: await buildRooms(db, rows, user.id, c.get('origin')) });
});

roomRoutes.post('/rooms', rateLimit('rooms-create', 20, 60_000), async (c) => {
  const db = c.get('db');
  const user = c.get('user');
  const input = await body(c, z.object({ name: z.string().trim().min(1).max(40).optional(), emoji: zEmoji.optional(), color: zColor.optional(), iconUrl: zIconUrl.optional(), memberIds: z.array(zId).min(1).max(30) }));
  const memberIds = [...new Set(input.memberIds.filter((id) => id !== user.id))];
  if (!memberIds.length) throw badRequest('Elige al menos un amigo');

  // family chats: a kid with one of their adults, always one-on-one
  let family = false;
  if (user.role !== 'child') {
    // adults only open the family chat with one of their own kids (someone else's kid → 404)
    if (memberIds.length !== 1 || input.name) throw forbidden('Solo puedes abrir un chat directo con tu peque');
    if (!(await isParentOf(db, user.id, memberIds[0]!))) throw notFound('Niño/a');
    family = true;
  } else {
    const parents = new Set((await parentIdsOf(db, [user.id])).get(user.id) ?? []);
    if (memberIds.some((id) => parents.has(id))) {
      if (memberIds.length !== 1 || input.name) throw forbidden('Con tu familia se chatea de a dos 🏠');
      family = true;
    } else {
      const friends = new Set(await approvedFriendIds(db, user.id));
      if (memberIds.some((id) => !friends.has(id))) throw forbidden('Solo puedes invitar a amigos aprobados por tus papás');
      await assertFriendsOpen(db, user, memberIds);
    }
  }
  const iconUrl = input.iconUrl ? assertAllowedImageUrl(input.iconUrl, c.get('origin'), 'del ícono') : null;

  if (memberIds.length === 1 && !input.name) {
    const other = memberIds[0]!;
    const key = [user.id, other].sort().join(':');
    const [existing] = await db.select().from(rooms).where(eq(rooms.directKey, key)).limit(1);
    if (existing) {
      // re-add members if someone left
      await db.insert(roomMembers).values([user.id, other].map((userId) => ({ roomId: existing.id, userId }))).onConflictDoNothing();
      return c.json((await buildRooms(db, [existing], user.id, c.get('origin')))[0]);
    }
    const umap = await usersMap(db, [other]);
    const [room] = await db
      .insert(rooms)
      .values({ id: newId(), kind: 'direct', name: family ? 'Familia' : (umap.get(other)?.displayName ?? 'Chat'), emoji: input.emoji ?? (family ? '🏠' : '💬'), color: input.color ?? COLORS[Math.floor(Math.random() * COLORS.length)]!, iconUrl, createdBy: user.id, directKey: key })
      .returning();
    await db.insert(roomMembers).values([
      { roomId: room!.id, userId: user.id, role: 'owner' },
      { roomId: room!.id, userId: other },
    ]);
    return c.json((await buildRooms(db, [room!], user.id, c.get('origin')))[0], 201);
  }

  if (!(await getSettings(db, user.id)).canCreateRooms) throw disabled('Tus papás desactivaron la creación de salas');
  const [room] = await db
    .insert(rooms)
    .values({ id: newId(), kind: 'group', name: input.name ?? 'Nueva sala', emoji: input.emoji ?? '🎮', color: input.color ?? COLORS[Math.floor(Math.random() * COLORS.length)]!, iconUrl, createdBy: user.id })
    .returning();
  await db.insert(roomMembers).values([{ roomId: room!.id, userId: user.id, role: 'owner' as const }, ...memberIds.map((userId) => ({ roomId: room!.id, userId }))]);
  await db.insert(messages).values({ id: newId(), roomId: room!.id, senderId: null, kind: 'system', body: `${user.displayName} creó la sala ${room!.emoji} ${room!.name}` });
  return c.json((await buildRooms(db, [room!], user.id, c.get('origin')))[0], 201);
});

roomRoutes.get('/rooms/:id', async (c) => {
  const db = c.get('db');
  const room = await requireRoomMember(db, param(c, 'id'), c.get('user').id);
  return c.json((await buildRooms(db, [room], c.get('user').id, c.get('origin')))[0]);
});

roomRoutes.patch('/rooms/:id', async (c) => {
  const db = c.get('db');
  const user = c.get('user');
  const room = await requireRoomMember(db, param(c, 'id'), user.id);
  const input = await body(c, z.object({ name: z.string().trim().min(1).max(40).optional(), emoji: zEmoji.optional(), color: zColor.optional(), iconUrl: zIconUrl.optional() }).strict());
  if (room.kind === 'direct' && input.name) throw badRequest('No puedes renombrar un chat directo');
  if (input.iconUrl) assertAllowedImageUrl(input.iconUrl, c.get('origin'), 'del ícono');
  const iconChanged = input.iconUrl !== undefined && (input.iconUrl || null) !== room.iconUrl;
  const [updated] = await db
    .update(rooms)
    .set({ ...input, ...(input.iconUrl !== undefined ? { iconUrl: input.iconUrl || null } : {}), updatedAt: new Date() })
    .where(eq(rooms.id, room.id))
    .returning();
  if (input.name || input.emoji) {
    await db.insert(messages).values({ id: newId(), roomId: room.id, kind: 'system', body: `${user.displayName} cambió la sala a ${updated!.emoji} ${updated!.name}` });
  } else if (iconChanged) {
    await db.insert(messages).values({ id: newId(), roomId: room.id, kind: 'system', body: updated!.iconUrl ? `${user.displayName} cambió el ícono de la sala` : `${user.displayName} quitó el ícono de la sala` });
  }
  return c.json((await buildRooms(db, [updated!], user.id, c.get('origin')))[0]);
});

roomRoutes.post('/rooms/:id/members', async (c) => {
  const db = c.get('db');
  const user = c.get('user');
  const room = await requireRoomMember(db, param(c, 'id'), user.id);
  if (room.kind === 'direct') throw badRequest('Crea una sala grupal para invitar a más amigos');
  if (room.familyGroup) throw badRequest('En el grupo familiar están todos los de tu familia, y nadie más 🏠');
  const input = await body(c, z.object({ userIds: z.array(zId).min(1).max(30) }));
  const friends = new Set(await approvedFriendIds(db, user.id));
  if (input.userIds.some((id) => !friends.has(id))) throw forbidden('Solo puedes invitar a amigos aprobados por tus papás');
  await assertFriendsOpen(db, user, input.userIds);
  const current = new Set(await roomMemberIds(db, room.id));
  const toAdd = input.userIds.filter((id) => !current.has(id));
  if (toAdd.length) {
    await db.insert(roomMembers).values(toAdd.map((userId) => ({ roomId: room.id, userId }))).onConflictDoNothing();
    const umap = await usersMap(db, toAdd);
    await db.insert(messages).values({ id: newId(), roomId: room.id, kind: 'system', body: `${user.displayName} agregó a ${[...umap.values()].map((u) => u.displayName).join(', ')}` });
    await db.update(rooms).set({ updatedAt: new Date() }).where(eq(rooms.id, room.id));
  }
  return c.json((await buildRooms(db, [room], user.id, c.get('origin')))[0]);
});

roomRoutes.post('/rooms/:id/leave', async (c) => {
  const db = c.get('db');
  const user = c.get('user');
  const room = await requireRoomMember(db, param(c, 'id'), user.id);
  if (room.familyGroup) throw badRequest('El grupo familiar no se puede dejar: es de toda la familia 🏠');
  await db.delete(roomMembers).where(and(eq(roomMembers.roomId, room.id), eq(roomMembers.userId, user.id)));
  if (room.kind === 'group') await db.insert(messages).values({ id: newId(), roomId: room.id, kind: 'system', body: `${user.displayName} salió de la sala` });
  return c.json({ ok: true });
});

/** A photo wallpaper must be an allowlisted https image; our own media must exist and come from the caller or a room member. */
async function checkPhotoWallpaper(db: AppEnv['Variables']['db'], url: string, origin: string, roomId: string, callerId: string) {
  assertAllowedImageUrl(url, origin, 'del fondo');
  const mediaId = ownMediaIdFromUrl(url, origin);
  if (!mediaId) return;
  const [m] = await db.select({ ownerId: media.ownerId, kind: media.kind }).from(media).where(eq(media.id, mediaId)).limit(1);
  if (!m || m.kind !== 'avatar') throw notFound('Imagen');
  if (m.ownerId !== callerId && !(await roomMemberIds(db, roomId)).includes(m.ownerId)) throw notFound('Imagen');
}

roomRoutes.put('/rooms/:id/wallpaper', rateLimit('wallpaper', 30, 60_000), async (c) => {
  const db = c.get('db');
  const user = c.get('user');
  const room = await requireRoomMember(db, param(c, 'id'), user.id);
  const input = await body(c, z.object({ scope: z.enum(['room', 'me']), wallpaper: zWallpaper.nullable() }).strict());
  const wallpaper: Wallpaper | null = input.wallpaper;
  if (user.role === 'child') await assertWallpaperUnlocked(db, user.id, wallpaper); // progress: level-locked wallpapers
  if (wallpaper?.kind === 'photo') {
    if (user.role === 'child' && !(await getSettings(db, user.id)).canImages) throw disabled('Tus papás desactivaron las fotos. Elige un fondo de Pandi 🎨');
    await checkPhotoWallpaper(db, wallpaper.value, c.get('origin'), room.id, user.id);
  }
  if (input.scope === 'me') {
    await db.update(roomMembers).set({ wallpaper }).where(and(eq(roomMembers.roomId, room.id), eq(roomMembers.userId, user.id)));
    return c.json((await buildRooms(db, [room], user.id, c.get('origin')))[0]);
  }
  const [updated] = await db.update(rooms).set({ wallpaper, updatedAt: new Date() }).where(eq(rooms.id, room.id)).returning();
  await db.insert(messages).values({
    id: newId(),
    roomId: room.id,
    kind: 'system',
    body: wallpaper ? `${user.displayName} cambió el fondo de la sala 🎨` : `${user.displayName} quitó el fondo de la sala`,
  });
  return c.json((await buildRooms(db, [updated!], user.id, c.get('origin')))[0]);
});

const messagesQuery = z.object({
  after: z.iso.datetime({ offset: true }).optional(),
  before: z.iso.datetime({ offset: true }).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(40),
  changedSince: z.iso.datetime({ offset: true }).optional(),
});

roomRoutes.get('/rooms/:id/messages', async (c) => {
  const db = c.get('db');
  const room = await requireRoomMember(db, param(c, 'id'), c.get('user').id);
  const q = query(c, messagesQuery);
  return c.json(await listMessages(db, room.id, { ...q, origin: c.get('origin'), viewerId: c.get('user').id }));
});

/** Search the chat (what the viewer can see: masked text, no deleted or hidden messages), newest first. */
roomRoutes.get('/rooms/:id/messages/search', rateLimit('msg-search', 30, 60_000), async (c) => {
  const db = c.get('db');
  const user = c.get('user');
  const room = await requireRoomMember(db, param(c, 'id'), user.id);
  const q = query(
    c,
    z
      .object({
        q: z.string().trim().min(2).max(60),
        page: z.coerce.number().int().min(1).default(1),
        pageSize: z.coerce.number().int().min(1).max(50).default(20),
        sort: z.enum(['createdAt']).default('createdAt'),
        order: z.enum(['asc', 'desc']).default('desc'),
      })
      .strict(),
  );
  return c.json(await searchMessages(db, room.id, user.id, q, c.get('origin')));
});

/** Fresh signed URL of a file sent in this chat (voice notes keep working after the link in the message expires). */
roomRoutes.get('/rooms/:id/media/:mediaId', rateLimit('media-url', 120, 60_000), async (c) => {
  const db = c.get('db');
  const room = await requireRoomMember(db, param(c, 'id'), c.get('user').id);
  const [m] = await db.select({ id: media.id, roomId: media.roomId }).from(media).where(eq(media.id, param(c, 'mediaId'))).limit(1);
  if (!m || m.roomId !== room.id) throw notFound('Archivo');
  return c.json({ url: signedMediaUrl(c.get('origin'), m.id) });
});

roomRoutes.post('/rooms/:id/messages', rateLimit('send', 30, 60_000), async (c) => {
  const db = c.get('db');
  const user = c.get('user');
  const input = await body(
    c,
    z.object({
      kind: z.enum(['text', 'image', 'game', 'sticker', 'arcade', 'link', 'voice', 'gif']),
      gifId: z.string().regex(/^[A-Za-z0-9]{5,40}$/).optional(),
      gifQuery: z.string().max(50).optional(),
      replyToId: z.string().uuid().optional(),
      body: z.string().max(2000).optional(),
      mediaId: z.string().uuid().optional(),
      gameId: zId.optional(),
      arcadeId: z.string().regex(/^[a-z0-9-]{1,40}$/).optional(),
      url: z.string().url().max(600).optional(),
      sticker: z.string().max(60).optional(),
      stickerId: z.string().uuid().optional(),
      stickerPackId: z.string().uuid().optional(),
      audioMediaId: z.string().uuid().optional(),
      soundId: z.string().max(30).optional(),
      voiceEffect: z.enum(['normal', 'ardilla', 'robot', 'gigante']).optional(),
      clientId: z.string().max(64).optional(),
    }),
  );
  const res = await sendMessage(db, user, param(c, 'id'), input, c.get('origin'));
  return c.json(res, 201);
});

/** Comunicado (drop in): an adult's voice/text announcement in a family chat, played out loud on every phone. */
roomRoutes.post('/rooms/:id/announcements', rateLimit('announce', 6, 60_000), async (c) => {
  const input = await body(
    c,
    z.object({ mediaId: z.string().uuid().optional(), body: z.string().max(400).optional(), clientId: z.string().max(64).optional() }).strict(),
  );
  return c.json(await sendAnnouncement(c.get('db'), c.get('user'), param(c, 'id'), input, c.get('origin')), 201);
});

roomRoutes.post('/rooms/:id/announcements/:messageId/heard', rateLimit('announce-heard', 60, 60_000), async (c) => {
  return c.json(await markAnnouncementHeard(c.get('db'), c.get('user'), param(c, 'id'), param(c, 'messageId')));
});

roomRoutes.post('/rooms/:id/read', async (c) => {
  const db = c.get('db');
  const user = c.get('user');
  const room = await requireRoomMember(db, param(c, 'id'), user.id);
  await db.update(roomMembers).set({ lastReadAt: new Date() }).where(and(eq(roomMembers.roomId, room.id), eq(roomMembers.userId, user.id)));
  return c.json({ ok: true });
});
