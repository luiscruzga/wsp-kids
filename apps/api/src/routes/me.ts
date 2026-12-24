import { pendingAnnouncements } from '../services/announcements.js';
import { Hono } from 'hono';
import { and, count, desc, eq, gt, inArray, isNull, ne, sql } from 'drizzle-orm';
import { z } from 'zod';
import { clerk } from '../auth/clerk.js';
import type { DB } from '../db/client.js';
import { alerts, callParticipants, calls, devices, locations, messages, notifications, parentChildren, roomMembers, rooms, users, type UserRow } from '../db/schema.js';
import { env } from '../env.js';
import { audit } from '../lib/audit.js';
import { badRequest, forbidden } from '../lib/errors.js';
import { body, query, zDay } from '../lib/http.js';
import { newId } from '../lib/ids.js';
import { offsetOf, paged } from '../lib/pagination.js';
import { inQuietHours } from '../lib/time.js';
import { deleteUserAccount, soleChildrenOf } from '../services/account.js';
import { getSettings, settingsMap, usersMap } from '../services/access.js';
import { latestPending, tickUsage, usageToday } from '../services/screen-time.js';
import { blockedRooms } from '../services/blocks.js';
import { reconcileCalls } from '../services/call-presence.js';
import { CALL_MAX_AGE_MS } from '../services/rooms.js';
import { applyProfilePatch, NAME_MAX_KID, pendingNameRequest, toProfileChange } from '../services/profile.js';
import { toCall, toSettings, toUser } from '../services/serialize.js';
import type { AppEnv } from '../types.js';

export const meRoutes = new Hono<AppEnv>();

export async function buildMe(db: DB, user: UserRow) {
  const base = { ...toUser(user, true), authMode: env.authMode };
  if (user.role === 'child') {
    const settings = await getSettings(db, user.id);
    const parentRows = await db.select().from(parentChildren).where(eq(parentChildren.childId, user.id));
    const pmap = await usersMap(db, parentRows.map((p) => p.parentId));
    const pendingName = await pendingNameRequest(db, user.id);
    return { ...base, settings: toSettings(settings), parents: [...pmap.values()].map((p) => toUser(p)), pendingNameChange: pendingName ? toProfileChange(pendingName) : null };
  }
  if (user.role === 'parent' || user.role === 'admin') {
    const links = await db.select().from(parentChildren).where(eq(parentChildren.parentId, user.id));
    const kids = await usersMap(db, links.map((l) => l.childId));
    const smap = await settingsMap(db, [...kids.keys()]);
    return {
      ...base,
      children: [...kids.values()]
        .sort((a, b) => a.displayName.localeCompare(b.displayName))
        .map((k) => ({ ...toUser(k, true), settings: toSettings(smap.get(k.id)!) })),
    };
  }
  return base;
}

meRoutes.get('/me', async (c) => c.json(await buildMe(c.get('db'), c.get('user'))));

/**
 * Deletes the signed-in adult's account and data (Google Play requirement). Children that only had this
 * adult as tutor are deleted too, so no kid is left without a parent. Kids can't delete themselves:
 * their parent does it from `DELETE /v1/parent/children/:id`.
 */
meRoutes.delete('/me', async (c) => {
  const db = c.get('db');
  const user = c.get('user');
  await body(c, z.object({ confirm: z.literal('ELIMINAR') }).strict());
  if (user.role === 'child') throw forbidden('Pídele a tu papá o mamá que elimine tu cuenta desde Pandi.');
  const kids = await soleChildrenOf(db, user.id);
  await audit(db, user.id, 'account.delete', { type: 'user', id: user.id }, { deletedChildren: kids.length }, c.get('ip'));
  for (const id of kids) await deleteUserAccount(db, id);
  await deleteUserAccount(db, user.id);
  return c.json({ ok: true, deletedChildren: kids.length });
});

const avatarUrl = z
  .string()
  .url()
  .max(500)
  .refine((u) => /^https:\/\//.test(u) || /^http:\/\/(localhost|127\.0\.0\.1)/.test(u), 'Debe ser una URL https');

meRoutes.patch('/me', async (c) => {
  const db = c.get('db');
  const user = c.get('user');
  const input = await body(c, z.object({ displayName: z.string().trim().min(2).max(60).optional(), avatarUrl: avatarUrl.nullable().optional(), birthday: zDay.nullable().optional() }).strict());
  // Kids: name changes go through moderation / parent approval (same rules as PATCH /me/profile).
  if (user.role === 'child' && input.displayName !== undefined) {
    const name = input.displayName;
    delete input.displayName;
    if (name !== user.displayName) {
      if (name.length > NAME_MAX_KID) throw badRequest(`El nombre puede tener hasta ${NAME_MAX_KID} letras`);
      await applyProfilePatch(db, user, { displayName: name });
    }
  }
  const [updated] = await db
    .update(users)
    .set({ ...input, updatedAt: new Date() })
    .where(eq(users.id, user.id))
    .returning();
  if (env.authMode === 'clerk' && user.clerkId && input.displayName) {
    const [firstName, ...rest] = input.displayName.split(' ');
    await clerk().users.updateUser(user.clerkId, { firstName, lastName: rest.join(' ') || undefined }).catch((e) => console.warn('[clerk] update name', e));
  }
  return c.json(await buildMe(db, updated!));
});

meRoutes.post('/me/location', async (c) => {
  const db = c.get('db');
  const user = c.get('user');
  const input = await body(c, z.object({ lat: z.number().min(-90).max(90), lng: z.number().min(-180).max(180), accuracy: z.number().min(0).max(100000).optional() }));
  if (user.role !== 'child') return c.json({ ok: true, stored: false });
  const s = await getSettings(db, user.id);
  if (!s.shareLocation) return c.json({ ok: true, stored: false });
  await db
    .insert(locations)
    .values({ childId: user.id, lat: input.lat, lng: input.lng, accuracy: input.accuracy ?? null, updatedAt: new Date() })
    .onConflictDoUpdate({ target: locations.childId, set: { lat: input.lat, lng: input.lng, accuracy: input.accuracy ?? null, updatedAt: new Date() } });
  return c.json({ ok: true, stored: true });
});

const webSub = z.object({ endpoint: z.string().url().max(1000), keys: z.object({ p256dh: z.string().max(200), auth: z.string().max(100) }) });

meRoutes.post('/devices', async (c) => {
  const db = c.get('db');
  const user = c.get('user');
  const input = await body(c, z.object({ platform: z.enum(['expo', 'web']), token: z.string().min(10).max(300).optional(), subscription: webSub.optional() }));
  let token: string;
  if (input.platform === 'expo') {
    if (!input.token || !/^(Expo|Exponent)PushToken\[.+\]$/.test(input.token)) throw badRequest('Token Expo inválido');
    token = input.token;
  } else {
    if (!input.subscription) throw badRequest('Falta la suscripción web push');
    token = input.subscription.endpoint;
  }
  await db
    .insert(devices)
    .values({ id: newId(), userId: user.id, platform: input.platform, token, subscription: input.subscription ?? null, lastUsedAt: new Date() })
    .onConflictDoUpdate({ target: devices.token, set: { userId: user.id, subscription: input.subscription ?? null, lastUsedAt: new Date() } });
  return c.json({ ok: true });
});

meRoutes.delete('/devices', async (c) => {
  const db = c.get('db');
  const user = c.get('user');
  const input = await body(c, z.object({ token: z.string().max(300).optional(), endpoint: z.string().max(1000).optional() }));
  const t = input.token ?? input.endpoint;
  if (t) await db.delete(devices).where(and(eq(devices.token, t), eq(devices.userId, user.id)));
  return c.json({ ok: true });
});

meRoutes.get('/notifications', async (c) => {
  const db = c.get('db');
  const user = c.get('user');
  const q = query(c, z.object({ page: z.coerce.number().int().min(1).default(1), pageSize: z.coerce.number().int().min(1).max(100).default(20), unread: z.enum(['true', 'false']).optional() }));
  const where = and(eq(notifications.userId, user.id), q.unread === 'true' ? isNull(notifications.readAt) : undefined);
  const [{ total }] = (await db.select({ total: count() }).from(notifications).where(where)) as [{ total: number }];
  const rows = await db.select().from(notifications).where(where).orderBy(desc(notifications.createdAt)).limit(q.pageSize).offset(offsetOf(q.page, q.pageSize));
  return c.json(
    paged(
      rows.map((n) => ({ id: n.id, type: n.type, title: n.title, body: n.body, data: n.data ?? null, readAt: n.readAt?.toISOString() ?? null, createdAt: n.createdAt.toISOString() })),
      Number(total),
      q.page,
      q.pageSize,
    ),
  );
});

meRoutes.post('/notifications/read', async (c) => {
  const db = c.get('db');
  const user = c.get('user');
  const input = await body(c, z.object({ ids: z.array(z.string().uuid()).max(200).optional(), all: z.boolean().optional() }));
  const now = new Date();
  if (input.all) await db.update(notifications).set({ readAt: now }).where(and(eq(notifications.userId, user.id), isNull(notifications.readAt)));
  else if (input.ids?.length) await db.update(notifications).set({ readAt: now }).where(and(eq(notifications.userId, user.id), inArray(notifications.id, input.ids)));
  return c.json({ ok: true });
});

export async function usageSecondsToday(db: DB, childId: string) {
  return (await usageToday(db, childId)).usedSeconds;
}

meRoutes.get('/sync', async (c) => {
  const db = c.get('db');
  const user = c.get('user');
  const [{ n: unreadNotifications }] = (await db
    .select({ n: count() })
    .from(notifications)
    .where(and(eq(notifications.userId, user.id), isNull(notifications.readAt)))) as [{ n: number }];

  const memberships = await db.select().from(roomMembers).where(eq(roomMembers.userId, user.id));
  const roomIds = memberships.map((m) => m.roomId);
  let roomsOut: { id: string; updatedAt: string; unreadCount: number; call: { id: string; kind: 'voice' | 'video'; participantCount: number } | null }[] = [];
  let incomingCalls: unknown[] = [];
  let unreadMessages = 0;
  if (roomIds.length) {
    const roomRows = await db.select().from(rooms).where(inArray(rooms.id, roomIds));
    const closed = user.role === 'child' ? await blockedRooms(db, user.id, roomRows) : new Map();
    const openIds = roomIds.filter((id) => !closed.has(id));
    const unread = await db
      .select({ roomId: messages.roomId, n: count() })
      .from(messages)
      .innerJoin(roomMembers, and(eq(roomMembers.roomId, messages.roomId), eq(roomMembers.userId, user.id)))
      .where(
        and(
          inArray(messages.roomId, openIds),
          sql`${messages.senderId} is distinct from ${user.id}`,
          sql`${messages.createdAt} > coalesce(${roomMembers.lastReadAt}, ${roomMembers.joinedAt})`,
        ),
      )
      .groupBy(messages.roomId);
    const umap = new Map(unread.map((u) => [u.roomId, Number(u.n)]));
    unreadMessages = [...umap.values()].reduce((a, b) => a + b, 0);
    // calls going on in my rooms (after checking with LiveKit who is really there) → "en llamada" + join
    const open = await db
      .select()
      .from(calls)
      .where(and(inArray(calls.roomId, openIds), isNull(calls.endedAt), gt(calls.startedAt, new Date(Date.now() - CALL_MAX_AGE_MS))));
    const endedNow = await reconcileCalls(db, open);
    const live = open.filter((o) => !endedNow.has(o.id));
    const liveParts = live.length
      ? await db
          .select({ callId: callParticipants.callId, n: count() })
          .from(callParticipants)
          .where(and(inArray(callParticipants.callId, live.map((l) => l.id)), isNull(callParticipants.leftAt), eq(callParticipants.hidden, false)))
          .groupBy(callParticipants.callId)
      : [];
    const callOf = (roomId: string) => {
      const l = live.find((x) => x.roomId === roomId);
      return l ? { id: l.id, kind: l.kind, participantCount: Number(liveParts.find((p) => p.callId === l.id)?.n ?? 0) } : null;
    };
    roomsOut = roomRows.map((r) => ({ id: r.id, updatedAt: r.updatedAt.toISOString(), unreadCount: umap.get(r.id) ?? 0, call: callOf(r.id) }));

    const recent = new Date(Date.now() - 10 * 60_000);
    const active = await db
      .select({ call: calls, roomName: rooms.name })
      .from(calls)
      .innerJoin(rooms, eq(rooms.id, calls.roomId))
      .where(and(inArray(calls.roomId, openIds), isNull(calls.endedAt), gt(calls.startedAt, recent), ne(calls.startedBy, user.id)));
    if (active.length) {
      const parts = await db.select().from(callParticipants).where(inArray(callParticipants.callId, active.map((a) => a.call.id)));
      const starters = await usersMap(db, active.map((a) => a.call.startedBy ?? ''));
      incomingCalls = active
        .filter((a) => !parts.some((p) => p.callId === a.call.id && p.userId === user.id))
        .map((a) => ({
          ...toCall(a.call, starters.get(a.call.startedBy ?? ''), parts.filter((p) => p.callId === a.call.id && !p.hidden && !p.leftAt).length),
          roomName: a.roomName,
        }));
    }
  }

  let limits: {
    minutesToday: number;
    limitMinutes: number;
    quietNow: boolean;
    quietStart: string;
    quietEnd: string;
    bonusMinutes: number;
    remainingSeconds: number | null;
    pendingRequest: boolean;
  } | null = null;
  let blocks: { app: boolean; chat: boolean; games: boolean; roomIds: string[]; friendIds: string[] } | null = null;
  if (user.role === 'child') {
    const s = await getSettings(db, user.id);
    blocks = { app: s.appBlocked, chat: s.chatBlocked, games: s.gamesBlocked, roomIds: s.blockedRoomIds, friendIds: s.blockedFriendIds };
    if (!s.appBlocked) await tickUsage(db, user.id); // the app polls /sync while in foreground: this is the usage tick
    const u = await usageToday(db, user.id);
    limits = {
      minutesToday: Math.floor(u.usedSeconds / 60),
      limitMinutes: s.dailyLimitMinutes,
      quietNow: s.quietHoursEnabled && inQuietHours(s.quietStart, s.quietEnd),
      quietStart: s.quietStart,
      quietEnd: s.quietEnd,
      bonusMinutes: u.bonusMinutes,
      remainingSeconds: u.remainingSeconds,
      pendingRequest: Boolean(await latestPending(db, user.id)),
    };
  }
  let unreadAlerts = 0;
  if (user.role === 'parent' || user.role === 'admin') {
    const [r] = await db
      .select({ n: count() })
      .from(alerts)
      .innerJoin(parentChildren, eq(parentChildren.childId, alerts.childId))
      .where(and(eq(parentChildren.parentId, user.id), eq(alerts.status, 'new')));
    unreadAlerts = Number(r?.n ?? 0);
  }

  return c.json({
    unreadNotifications: Number(unreadNotifications),
    unreadMessages,
    unreadAlerts,
    rooms: roomsOut,
    incomingCalls,
    announcements: await pendingAnnouncements(db, user, roomIds, c.get('origin')),
    limits,
    blocks,
    serverTime: new Date().toISOString(),
  });
});
