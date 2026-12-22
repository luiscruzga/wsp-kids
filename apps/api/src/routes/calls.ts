import { Hono } from 'hono';
import { and, eq, gt, isNull } from 'drizzle-orm';
import { z } from 'zod';
import type { DB } from '../db/client.js';
import { callParticipants, calls, messages, rooms, type CallRow, type UserRow } from '../db/schema.js';
import { env } from '../env.js';
import { audit } from '../lib/audit.js';
import { badRequest, disabled, notFound } from '../lib/errors.js';
import { body, param } from '../lib/http.js';
import { newId } from '../lib/ids.js';
import { livekitToken } from '../lib/livekit.js';
import { rateLimit } from '../lib/rate-limit.js';
import { getSettings, isFamilyRoom, isMember, requireParentRoomAccess, requireRoomMember, roomMemberIds, usersMap } from '../services/access.js';
import { assertKidCanUse } from '../services/messages.js';
import { sendPush } from '../services/push.js';
import { CALL_MAX_AGE_MS } from '../services/rooms.js';
import { toCall } from '../services/serialize.js';
import type { AppEnv } from '../types.js';

export const callRoutes = new Hono<AppEnv>();

async function callDto(db: DB, call: CallRow) {
  const parts = await db.select().from(callParticipants).where(eq(callParticipants.callId, call.id));
  const umap = await usersMap(db, [call.startedBy ?? '']);
  return toCall(call, umap.get(call.startedBy ?? ''), parts.filter((p) => !p.hidden && !p.leftAt).length);
}

async function tokenFor(db: DB, user: UserRow, call: CallRow, hidden: boolean, family = false) {
  let canVideo = true;
  if (user.role === 'child') canVideo = (family || (await getSettings(db, user.id)).canVideo) && call.kind === 'video';
  const token = await livekitToken({
    identity: hidden ? `observer-${user.id}` : user.id,
    name: user.displayName,
    room: call.livekitRoom,
    hidden,
    canPublishVideo: canVideo,
    metadata: JSON.stringify({ avatarUrl: user.avatarUrl, role: user.role }),
  });
  await db
    .insert(callParticipants)
    .values({ callId: call.id, userId: user.id, hidden })
    .onConflictDoUpdate({ target: [callParticipants.callId, callParticipants.userId], set: { leftAt: null, hidden } });
  return { call: await callDto(db, call), token, url: env.livekitUrl, hidden };
}

async function activeCall(db: DB, roomId: string) {
  const [call] = await db
    .select()
    .from(calls)
    .where(and(eq(calls.roomId, roomId), isNull(calls.endedAt), gt(calls.startedAt, new Date(Date.now() - CALL_MAX_AGE_MS))))
    .limit(1);
  return call;
}

/** Kids' call rules. Calls with their own adults (family chat) are always allowed, like SOS. */
async function kidCallChecks(db: DB, user: UserRow, kind: 'voice' | 'video', family: boolean) {
  if (user.role !== 'child' || family) return;
  await assertKidCanUse(db, user);
  const s = await getSettings(db, user.id);
  if (!s.canVoice && !s.canVideo) throw disabled('Tus papás desactivaron las llamadas');
  if (kind === 'video' && !s.canVideo && !s.canVoice) throw disabled('Tus papás desactivaron las videollamadas');
}

callRoutes.post('/rooms/:id/calls', rateLimit('calls', 10, 60_000), async (c) => {
  const db = c.get('db');
  const user = c.get('user');
  const room = await requireRoomMember(db, param(c, 'id'), user.id);
  const input = await body(c, z.object({ kind: z.enum(['voice', 'video']) }));
  const family = await isFamilyRoom(db, room);
  await kidCallChecks(db, user, input.kind, family);
  let call = await activeCall(db, room.id);
  if (!call) {
    const id = newId();
    [call] = await db.insert(calls).values({ id, roomId: room.id, kind: input.kind, startedBy: user.id, livekitRoom: `pandi-${room.id}-${id.slice(0, 8)}` }).returning();
    await db.insert(messages).values({
      id: newId(),
      roomId: room.id,
      senderId: user.id,
      kind: 'call',
      body: `${user.displayName} inició una ${input.kind === 'video' ? 'videollamada' : 'llamada'}`,
      meta: { callKind: input.kind, callId: id },
    });
    await db.update(rooms).set({ updatedAt: new Date() }).where(eq(rooms.id, room.id));
    const others = (await roomMemberIds(db, room.id)).filter((u) => u !== user.id);
    await sendPush(db, others, {
      title: `${input.kind === 'video' ? '📹' : '📞'} ${user.displayName} te está llamando`,
      body: `${room.emoji} ${room.name} · toca para unirte`,
      data: { type: 'call', roomId: room.id, callId: id },
      channelId: 'calls',
      priority: 'high',
    });
  }
  return c.json(await tokenFor(db, user, call!, false, family));
});

async function loadCall(db: DB, id: string) {
  const [call] = await db.select().from(calls).where(eq(calls.id, id)).limit(1);
  if (!call) throw notFound('Llamada');
  return call;
}

callRoutes.post('/calls/:id/join', async (c) => {
  const db = c.get('db');
  const user = c.get('user');
  const call = await loadCall(db, param(c, 'id'));
  if (!(await isMember(db, call.roomId, user.id))) throw notFound('Llamada');
  if (call.endedAt || call.startedAt.getTime() < Date.now() - CALL_MAX_AGE_MS) throw badRequest('La llamada ya terminó');
  const [room] = await db.select().from(rooms).where(eq(rooms.id, call.roomId)).limit(1);
  const family = !!room && (await isFamilyRoom(db, room));
  await kidCallChecks(db, user, call.kind, family);
  return c.json(await tokenFor(db, user, call, false, family));
});

callRoutes.post('/calls/:id/leave', async (c) => {
  const db = c.get('db');
  const user = c.get('user');
  const call = await loadCall(db, param(c, 'id'));
  await db.update(callParticipants).set({ leftAt: new Date() }).where(and(eq(callParticipants.callId, call.id), eq(callParticipants.userId, user.id)));
  const remaining = await db
    .select()
    .from(callParticipants)
    .where(and(eq(callParticipants.callId, call.id), isNull(callParticipants.leftAt), eq(callParticipants.hidden, false)));
  if (!remaining.length && !call.endedAt) await db.update(calls).set({ endedAt: new Date() }).where(eq(calls.id, call.id));
  return c.json({ ok: true });
});

callRoutes.post('/calls/:id/end', async (c) => {
  const db = c.get('db');
  const user = c.get('user');
  const call = await loadCall(db, param(c, 'id'));
  if (!(await isMember(db, call.roomId, user.id))) throw notFound('Llamada');
  if (!call.endedAt) {
    const now = new Date();
    await db.update(calls).set({ endedAt: now }).where(eq(calls.id, call.id));
    await db.update(callParticipants).set({ leftAt: now }).where(and(eq(callParticipants.callId, call.id), isNull(callParticipants.leftAt)));
  }
  return c.json({ ok: true });
});

/** Parent incognito listener: hidden participant that cannot publish anything. */
callRoutes.post('/parent/calls/:callId/listen', async (c) => {
  const db = c.get('db');
  const user = c.get('user');
  const call = await loadCall(db, param(c, 'callId'));
  await requireParentRoomAccess(db, user, call.roomId);
  if (call.endedAt) throw badRequest('La llamada ya terminó');
  await audit(db, user.id, 'parent.call.listen', { type: 'call', id: call.id }, { roomId: call.roomId }, c.get('ip'));
  return c.json(await tokenFor(db, user, call, true));
});
