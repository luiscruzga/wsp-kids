import { Hono, type Context } from 'hono';
import { and, asc, count, desc, eq, gte, ilike, inArray, isNull, lt, or, sql, type SQL } from 'drizzle-orm';
import { z } from 'zod';
import { clerk } from '../auth/clerk.js';
import { requireRole } from '../auth/middleware.js';
import type { DB } from '../db/client.js';
import {
  alerts,
  childSettings,
  coparentInvites,
  friendships,
  locations,
  messages,
  parentChildren,
  purchaseRequests,
  roomMembers,
  rooms,
  users,
  type UserRow,
} from '../db/schema.js';
import { env } from '../env.js';
import { syncFamilyGroups } from '../services/family.js';
import { audit } from '../lib/audit.js';
import { hashPassword } from '../lib/crypto.js';
import { badRequest, conflict, forbidden, notFound } from '../lib/errors.js';
import { body, param, query, zDay, zHHMM, zId } from '../lib/http.js';
import { friendCode, newId } from '../lib/ids.js';
import { likeEscape, offsetOf, paged } from '../lib/pagination.js';
import { formatRut, normalizeRut } from '../lib/rut.js';
import { seal, unseal } from '../lib/secret-box.js';
import { rateLimit } from '../lib/rate-limit.js';
import { addDays, parseDay } from '../lib/time.js';
import { childIdsOf, getSettings, isParentOf, pairOf, parentIdsOf, requireChildOf, requireParentRoomAccess, settingsMap, usersMap } from '../services/access.js';
import { notifyUsers } from '../services/push.js';
import { purchaseDtos, formatClp } from '../services/purchases.js';
import { buildRooms, listMessages } from '../services/rooms.js';
import { toAlert, toMessage, toSettings, toUser } from '../services/serialize.js';
import { dropBlockedCalls } from '../services/call-presence.js';
import { buildSummary } from '../services/summary.js';
import { playList, playReport } from '../services/play-report.js';
import { deleteUserAccount } from '../services/account.js';
import { gamesMap } from '../services/access.js';
import type { AppEnv } from '../types.js';

export const parentRoutes = new Hono<AppEnv>();
parentRoutes.use('*', requireRole('parent', 'admin'));

const DEFAULT_AVATARS = ['adventurer', 'big-smile', 'fun-emoji', 'lorelei', 'micah', 'thumbs', 'croodles', 'pixel-art'];

async function uniqueFriendCode(db: DB) {
  for (let i = 0; i < 10; i++) {
    const code = friendCode();
    const [hit] = await db.select({ id: users.id }).from(users).where(eq(users.friendCode, code)).limit(1);
    if (!hit) return code;
  }
  throw new Error('No se pudo generar un código de amistad');
}

// ---------- Children ----------
parentRoutes.get('/children', async (c) => {
  const db = c.get('db');
  const user = c.get('user');
  const ids = await childIdsOf(db, user.id);
  if (!ids.length) return c.json({ items: [] });
  const kids = await usersMap(db, ids);
  const smap = await settingsMap(db, ids);
  const unread = await db
    .select({ childId: alerts.childId, n: count() })
    .from(alerts)
    .where(and(inArray(alerts.childId, ids), eq(alerts.status, 'new')))
    .groupBy(alerts.childId);
  const locs = await db.select().from(locations).where(inArray(locations.childId, ids));
  const guardians = await parentIdsOf(db, ids);
  const items = ids
    .map((id) => kids.get(id))
    .filter((k): k is UserRow => Boolean(k))
    .sort((a, b) => a.displayName.localeCompare(b.displayName))
    .map((k) => {
      const loc = locs.find((l) => l.childId === k.id);
      return {
        ...toUser(k, true),
        settings: toSettings(smap.get(k.id)!),
        unreadAlerts: Number(unread.find((u) => u.childId === k.id)?.n ?? 0),
        guardianCount: guardians.get(k.id)?.length ?? 1,
        rut: childRut(k),
        lastLocation: loc ? { lat: loc.lat, lng: loc.lng, accuracy: loc.accuracy, updatedAt: loc.updatedAt.toISOString() } : null,
      };
    });
  return c.json({ items });
});

const zUsername = z
  .string()
  .trim()
  .toLowerCase()
  .regex(/^[a-z0-9_.]{3,24}$/, 'Usa 3-24 letras, números, punto o guion bajo');
const zRut = z
  .string()
  .trim()
  .max(14)
  .transform((s, ctx) => {
    const rut = normalizeRut(s);
    if (!rut) {
      ctx.addIssue({ code: 'custom', message: 'RUT inválido: revisa el número y el dígito verificador' });
      return z.NEVER;
    }
    return rut;
  });

/** The kid's RUT for their linked adults ("12.345.678-5"), or null. */
export const childRut = (u: Pick<UserRow, 'rutEnc'>) => {
  const rut = unseal(u.rutEnc);
  return rut ? formatRut(rut) : null;
};

const zAvatar = z.string().url().max(500).refine((u) => u.startsWith('https://') || /^http:\/\/(localhost|127\.0\.0\.1)/.test(u), 'Debe ser https');

/** Usernames already taken among `candidates`, in Pandi and (with Clerk) in the Clerk instance. */
async function takenUsernames(db: DB, candidates: string[]): Promise<Set<string>> {
  const taken = new Set<string>();
  const local = await db
    .select({ u: users.username })
    .from(users)
    .where(inArray(sql`lower(${users.username})`, candidates));
  for (const r of local) if (r.u) taken.add(r.u.toLowerCase());
  if (env.authMode === 'clerk') {
    try {
      const res = await clerk().users.getUserList({ username: candidates, limit: candidates.length });
      for (const u of res.data) if (u.username) taken.add(u.username.toLowerCase());
    } catch (e) {
      console.error('[clerk] username lookup failed', e);
    }
  }
  return taken;
}

/** Username candidates from a display name: "Amanda Cruz" → amanda, amanda.cruz, amanda_cruz, amanda7… (4–20 chars). */
export function usernameCandidates(name: string, random: () => number = Math.random): string[] {
  const words = name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9 ]/g, ' ')
    .split(/\s+/)
    .filter(Boolean);
  const first = (words[0] ?? 'peque').slice(0, 14);
  const pad = (s: string) => (s.length >= 4 ? s : `${s}${'1234'.slice(0, 4 - s.length)}`);
  const out = new Set<string>([pad(first)]);
  if (words[1]) {
    out.add(`${first}.${words[1]}`.slice(0, 20));
    out.add(`${first}_${words[1]}`.slice(0, 20));
  }
  for (let i = 0; i < 6; i++) out.add(`${first}${Math.floor(random() * (i < 3 ? 90 : 900)) + (i < 3 ? 10 : 100)}`.slice(0, 20));
  return [...out].filter((u) => /^[a-z0-9_.]{4,20}$/.test(u));
}

parentRoutes.get('/username-suggestion', rateLimit('username-suggestion', 60, 60_000), async (c) => {
  const { name } = query(c, z.object({ name: z.string().trim().min(1).max(40) }).strict());
  const candidates = usernameCandidates(name);
  const taken = await takenUsernames(c.get('db'), candidates);
  return c.json({ username: candidates.find((u) => !taken.has(u)) ?? null });
});

parentRoutes.post('/children', rateLimit('children-create', 10, 60_000), async (c) => {
  const db = c.get('db');
  const user = c.get('user');
  const input = await body(
    c,
    z.object({ displayName: z.string().trim().min(2).max(40), username: zUsername, password: z.string().min(8).max(100), birthday: zDay.nullable().optional(), avatarUrl: zAvatar.optional(), rut: zRut.nullable().optional() }),
  );
  if ((await takenUsernames(db, [input.username])).size) throw conflict('Ese nombre de usuario ya existe, prueba otro');
  const avatarUrl =
    input.avatarUrl ?? `https://api.dicebear.com/9.x/${DEFAULT_AVATARS[Math.floor(Math.random() * DEFAULT_AVATARS.length)]}/png?seed=${encodeURIComponent(input.username)}&size=128`;

  let clerkId: string | null = null;
  if (env.authMode === 'clerk') {
    const [firstName, ...rest] = input.displayName.split(' ');
    try {
      const cu = await clerk().users.createUser({
        username: input.username,
        password: input.password,
        firstName,
        lastName: rest.join(' ') || undefined,
        publicMetadata: { role: 'child', parentIds: [user.id] },
        skipPasswordChecks: true,
      });
      clerkId = cu.id;
    } catch (e) {
      const msg = (e as { errors?: { code?: string; longMessage?: string; message?: string; meta?: { paramName?: string } }[] }).errors?.[0];
      const about = `${msg?.meta?.paramName ?? ''} ${msg?.longMessage ?? msg?.message ?? ''}`;
      console.error('[clerk] createUser for a child failed', msg?.code, about);
      // Clerk instance misconfigured for kids (they sign in with username only): explain instead of echoing Clerk's English text
      if (/email_address|phone_number|user requirements/i.test(about))
        throw badRequest('Por ahora no se pueden crear cuentas de peques: falta permitir cuentas sin correo en la configuración de inicio de sesión. Avísale a la administración de Pandi.');
      if (/username/i.test(about) && /taken|exists/i.test(about)) throw conflict('Ese nombre de usuario ya existe, prueba otro');
      throw badRequest(msg?.longMessage ?? msg?.message ?? 'No pudimos crear la cuenta. Intenta de nuevo en un rato.');
    }
  }
  const [child] = await db
    .insert(users)
    .values({
      id: newId(),
      clerkId,
      role: 'child',
      username: input.username,
      displayName: input.displayName,
      avatarUrl,
      birthday: input.birthday ?? null,
      rutEnc: input.rut ? seal(input.rut) : null,
      friendCode: await uniqueFriendCode(db),
      passwordHash: env.authMode === 'mock' ? await hashPassword(input.password) : null,
    })
    .returning();
  await db.insert(parentChildren).values({ parentId: user.id, childId: child!.id });
  await syncFamilyGroups(db, [user.id]); // the new kid joins the family group, if there is one
  const settings = await getSettings(db, child!.id);
  await audit(db, user.id, 'child.create', { type: 'user', id: child!.id }, undefined, c.get('ip'));
  return c.json({ ...toUser(child!, true), settings: toSettings(settings), unreadAlerts: 0, guardianCount: 1, rut: childRut(child!), lastLocation: null }, 201);
});

parentRoutes.patch('/children/:id', async (c) => {
  const db = c.get('db');
  const user = c.get('user');
  const child = await requireChildOf(db, user, param(c, 'id'));
  const input = await body(
    c,
    z.object({ displayName: z.string().trim().min(2).max(40).optional(), avatarUrl: zAvatar.nullable().optional(), birthday: zDay.nullable().optional(), password: z.string().min(8).max(100).optional(), rut: zRut.nullable().optional() }).strict(),
  );
  const { password, rut, ...rest } = input;
  const patch: Partial<UserRow> = { ...rest, updatedAt: new Date() };
  if (rut !== undefined) patch.rutEnc = rut ? seal(rut) : null;
  if (password) {
    if (env.authMode === 'clerk' && child.clerkId) await clerk().users.updateUser(child.clerkId, { password, skipPasswordChecks: true });
    else patch.passwordHash = await hashPassword(password);
  }
  if (env.authMode === 'clerk' && child.clerkId && input.displayName) {
    const [firstName, ...r] = input.displayName.split(' ');
    await clerk().users.updateUser(child.clerkId, { firstName, lastName: r.join(' ') || undefined }).catch(() => undefined);
  }
  const [updated] = await db.update(users).set(patch).where(eq(users.id, child.id)).returning();
  if (password) await audit(db, user.id, 'child.password', { type: 'user', id: child.id }, undefined, c.get('ip'));
  if (rut !== undefined) await audit(db, user.id, 'child.rut', { type: 'user', id: child.id }, { set: !!rut }, c.get('ip'));
  return c.json({ ...toUser(updated!, true), settings: toSettings(await getSettings(db, child.id)), rut: childRut(updated!) });
});

/** Permanently deletes a child's account and data. Any of the child's linked adults can do it; a foreign child → 404. */
parentRoutes.delete('/children/:id', async (c) => {
  const db = c.get('db');
  const user = c.get('user');
  const child = await requireChildOf(db, user, param(c, 'id'));
  await body(c, z.object({ confirm: z.literal('ELIMINAR') }).strict());
  await audit(db, user.id, 'child.delete', { type: 'user', id: child.id }, undefined, c.get('ip'));
  await deleteUserAccount(db, child.id);
  return c.json({ ok: true });
});

parentRoutes.get('/children/:id/settings', async (c) => {
  const db = c.get('db');
  const child = await requireChildOf(db, c.get('user'), param(c, 'id'));
  return c.json(toSettings(await getSettings(db, child.id)));
});

parentRoutes.put('/children/:id/settings', async (c) => {
  const db = c.get('db');
  const user = c.get('user');
  const child = await requireChildOf(db, user, param(c, 'id'));
  const input = await body(
    c,
    z
      .object({
        canVideo: z.boolean(),
        canVoice: z.boolean(),
        canImages: z.boolean(),
        canCreateRooms: z.boolean(),
        quietHoursEnabled: z.boolean(),
        quietStart: zHHMM,
        quietEnd: zHHMM,
        dailyLimitMinutes: z.number().int().min(0).max(24 * 60),
        shareLocation: z.boolean(),
        alertSensitivity: z.enum(['low', 'medium', 'high']),
        maskBadWords: z.boolean(),
        monthlyBudgetClp: z.number().int().min(0).max(10_000_000),
        blockedGameIds: z.array(zId).max(500),
        canChangeName: z.boolean(),
        shareActivity: z.boolean(),
        canBuzz: z.boolean(),
        canLinks: z.boolean(),
        blockedRoomIds: z.array(zId).max(200),
        blockedFriendIds: z.array(zId).max(200),
        chatBlocked: z.boolean(),
        gamesBlocked: z.boolean(),
        appBlocked: z.boolean(),
        // read-only, echoed back by clients that send the whole settings object: ignored
        childId: z.string().optional(),
      })
      .partial()
      .strict(),
  );
  const { childId: _ignored, ...changes } = input;
  await getSettings(db, child.id);
  const [s] = await db.update(childSettings).set({ ...changes, updatedAt: new Date() }).where(eq(childSettings.childId, child.id)).returning();
  await audit(db, user.id, 'child.settings', { type: 'user', id: child.id }, changes as Record<string, unknown>, c.get('ip'));
  if (changes.appBlocked || changes.chatBlocked || changes.blockedRoomIds?.length || changes.blockedFriendIds?.length) await dropBlockedCalls(db, child.id);
  return c.json(toSettings(s!));
});

parentRoutes.post('/children/:id/coparent-invite', rateLimit('coparent', 10, 60_000), async (c) => {
  const db = c.get('db');
  const user = c.get('user');
  const child = await requireChildOf(db, user, param(c, 'id'));
  const code = `${friendCode(4)}-${friendCode(4)}`;
  const expiresAt = new Date(Date.now() + 48 * 3600_000);
  await db.insert(coparentInvites).values({ code, parentId: user.id, childId: child.id, expiresAt });
  return c.json({ code, expiresAt: expiresAt.toISOString() }, 201);
});

parentRoutes.post('/coparent/accept', rateLimit('coparent-accept', 10, 60_000), async (c) => {
  const db = c.get('db');
  const user = c.get('user');
  const input = await body(c, z.object({ code: z.string().trim().toUpperCase().regex(/^[A-Z0-9]{4}-[A-Z0-9]{4}$/) }));
  const [inv] = await db.select().from(coparentInvites).where(eq(coparentInvites.code, input.code)).limit(1);
  if (!inv || inv.usedAt || inv.expiresAt < new Date()) throw badRequest('Código inválido o expirado');
  if (inv.parentId === user.id) throw badRequest('No puedes aceptar tu propia invitación');
  const [child] = await db.select().from(users).where(eq(users.id, inv.childId)).limit(1);
  if (!child) throw badRequest('Código inválido o expirado');
  // already following this kid: keep the code unused so it can still go to someone else
  if (await isParentOf(db, user.id, inv.childId)) throw conflict(`Ya acompañas a ${child.displayName}`);
  const others = (await parentIdsOf(db, [inv.childId])).get(inv.childId) ?? [];
  await db.insert(parentChildren).values({ parentId: user.id, childId: inv.childId }).onConflictDoNothing();
  await syncFamilyGroups(db, [user.id, inv.childId]);
  await db.update(coparentInvites).set({ usedAt: new Date(), usedBy: user.id }).where(eq(coparentInvites.code, inv.code));
  await notifyUsers(db, others, { type: 'coparent', title: '👨‍👩‍👧 Nuevo tutor agregado', body: `${user.displayName} ahora también acompaña a ${child.displayName}.` });
  await audit(db, user.id, 'coparent.accept', { type: 'user', id: inv.childId }, undefined, c.get('ip'));
  return c.json({ ok: true, child: { ...toUser(child, true), settings: toSettings(await getSettings(db, child.id)) } });
});

/** Adults linked to a child (for "who else follows this kid"). Only for adults linked to that child. */
parentRoutes.get('/children/:id/guardians', async (c) => {
  const db = c.get('db');
  const user = c.get('user');
  const child = await requireChildOf(db, user, param(c, 'id'));
  const rows = await db
    .select({ id: users.id, displayName: users.displayName, avatarUrl: users.avatarUrl, since: parentChildren.createdAt })
    .from(parentChildren)
    .innerJoin(users, eq(users.id, parentChildren.parentId))
    .where(eq(parentChildren.childId, child.id))
    .orderBy(asc(parentChildren.createdAt))
    .limit(20);
  return c.json({ items: rows.map((r) => ({ id: r.id, displayName: r.displayName, avatarUrl: r.avatarUrl, since: r.since.toISOString(), isMe: r.id === user.id })) });
});

/** Stop following a child yourself. The last adult cannot leave (delete the account instead). */
parentRoutes.delete('/children/:id/guardians/me', async (c) => {
  const db = c.get('db');
  const user = c.get('user');
  const childId = param(c, 'id');
  if (!(await isParentOf(db, user.id, childId))) throw notFound('Niño/a');
  const others = ((await parentIdsOf(db, [childId])).get(childId) ?? []).filter((id) => id !== user.id);
  if (!others.length) throw conflict('Eres el único adulto de este peque. Si ya no usará Pandi, elimina su cuenta.');
  await db.delete(parentChildren).where(and(eq(parentChildren.parentId, user.id), eq(parentChildren.childId, childId)));
  // they also leave the family chat with that kid (it stops being a family chat)
  const [familyRoom] = await db.select({ id: rooms.id }).from(rooms).where(eq(rooms.directKey, [user.id, childId].sort().join(':'))).limit(1);
  if (familyRoom) await db.delete(roomMembers).where(eq(roomMembers.roomId, familyRoom.id));
  await syncFamilyGroups(db, [user.id, childId]); // and from the family group if they no longer belong to that family
  const [child] = await db.select({ displayName: users.displayName }).from(users).where(eq(users.id, childId)).limit(1);
  await notifyUsers(db, others, { type: 'coparent', title: '👨‍👩‍👧 Cambio de tutores', body: `${user.displayName} dejó de acompañar a ${child?.displayName ?? 'tu peque'}.` });
  await audit(db, user.id, 'coparent.leave', { type: 'user', id: childId }, undefined, c.get('ip'));
  return c.json({ ok: true });
});

parentRoutes.get('/children/:id/summary', async (c) => {
  const db = c.get('db');
  const child = await requireChildOf(db, c.get('user'), param(c, 'id'));
  const q = query(c, z.object({ from: zDay.optional(), to: zDay.optional() }));
  const today = new Date(new Date().toISOString().slice(0, 10) + 'T00:00:00Z');
  const to = parseDay(q.to, today);
  let from = parseDay(q.from, addDays(to, -6));
  if (from > to) throw badRequest('El rango de fechas es inválido');
  if ((to.getTime() - from.getTime()) / 86_400_000 > 92) from = addDays(to, -92);
  return c.json(await buildSummary(db, child, from, to));
});

parentRoutes.get('/children/:id/rooms', async (c) => {
  const db = c.get('db');
  const child = await requireChildOf(db, c.get('user'), param(c, 'id'));
  const mine = await db.select({ roomId: roomMembers.roomId }).from(roomMembers).where(eq(roomMembers.userId, child.id));
  if (!mine.length) return c.json({ items: [] });
  const rows = await db.select().from(rooms).where(inArray(rooms.id, mine.map((m) => m.roomId))).orderBy(desc(rooms.updatedAt));
  // unread computed from the child's perspective is not meaningful for parents → null viewer
  return c.json({ items: await buildRooms(db, rows, null, c.get('origin')) });
});

parentRoutes.get('/children/:id/location', async (c) => {
  const db = c.get('db');
  const child = await requireChildOf(db, c.get('user'), param(c, 'id'));
  const [loc] = await db.select().from(locations).where(eq(locations.childId, child.id)).limit(1);
  await audit(db, c.get('user').id, 'parent.location.view', { type: 'user', id: child.id }, undefined, c.get('ip'));
  return c.json(loc ? { lat: loc.lat, lng: loc.lng, accuracy: loc.accuracy, updatedAt: loc.updatedAt.toISOString() } : null);
});

// ---------- Incognito room view ----------
async function originalVisibility(db: DB, viewer: UserRow) {
  if (viewer.role === 'admin') return () => true;
  const kids = new Set(await childIdsOf(db, viewer.id));
  return (m: { senderId: string | null }) => Boolean(m.senderId && kids.has(m.senderId));
}

parentRoutes.get('/rooms/:roomId/messages', async (c) => {
  const db = c.get('db');
  const user = c.get('user');
  const room = await requireParentRoomAccess(db, user, param(c, 'roomId'));
  const q = query(
    c,
    z.object({
      after: z.iso.datetime({ offset: true }).optional(),
      before: z.iso.datetime({ offset: true }).optional(),
      limit: z.coerce.number().int().min(1).max(100).default(40),
      changedSince: z.iso.datetime({ offset: true }).optional(),
    }),
  );
  if (!q.after) await audit(db, user.id, 'parent.room.view', { type: 'room', id: room.id }, undefined, c.get('ip'));
  return c.json(await listMessages(db, room.id, { ...q, origin: c.get('origin'), canSeeOriginal: await originalVisibility(db, user), parentView: true }));
});

const NOTICE_PRESETS: Record<string, string> = {
  no_bad_words: 'En Pandi no usamos malas palabras. ¡Hablemos con cariño! 💛',
  mature_topic: 'Este tema no es apropiado para su edad. Cambiemos de conversación, por favor. 🙏',
  be_kind: 'Recuerden tratarse con respeto: todos merecemos amigos buena onda. 🤝',
  bedtime: 'Ya es hora de descansar. ¡Mañana siguen jugando! 🌙',
  personal_info: 'No compartan datos personales (dirección, teléfono, colegio ni contraseñas). 🔒',
};

parentRoutes.post('/rooms/:roomId/notice', rateLimit('notice', 10, 60_000), async (c) => {
  const db = c.get('db');
  const user = c.get('user');
  const room = await requireParentRoomAccess(db, user, param(c, 'roomId'));
  const input = await body(
    c,
    z.object({ preset: z.enum(['no_bad_words', 'mature_topic', 'be_kind', 'bedtime', 'personal_info', 'custom']).default('custom'), text: z.string().trim().min(3).max(300).optional() }),
  );
  const text = input.preset === 'custom' ? input.text : (input.text ?? NOTICE_PRESETS[input.preset]);
  if (!text) throw badRequest('Escribe el aviso');
  const [msg] = await db
    .insert(messages)
    .values({ id: newId(), roomId: room.id, senderId: null, kind: 'parent_notice', body: text, meta: { noticePreset: input.preset } })
    .returning();
  await db.update(rooms).set({ updatedAt: new Date() }).where(eq(rooms.id, room.id));
  await audit(db, user.id, 'parent.notice', { type: 'room', id: room.id }, { preset: input.preset }, c.get('ip'));
  return c.json(toMessage(msg!, { origin: c.get('origin'), users: new Map(), games: new Map() }), 201);
});

// ---------- Alerts ----------
const ALERT_CATEGORIES = ['profanity', 'bullying', 'personal_info', 'stranger_danger', 'sexual', 'violence', 'self_harm', 'scam', 'sos', 'purchase', 'other'] as const;

async function scopeChildIds(db: DB, user: UserRow, childId?: string) {
  if (childId) {
    await requireChildOf(db, user, childId);
    return [childId];
  }
  return childIdsOf(db, user.id);
}

parentRoutes.get('/alerts', async (c) => {
  const db = c.get('db');
  const user = c.get('user');
  const q = query(
    c,
    z.object({
      childId: zId.optional(),
      status: z.enum(['new', 'seen', 'resolved']).optional(),
      category: z.enum(ALERT_CATEGORIES).optional(),
      severity: z.enum(['low', 'medium', 'high']).optional(),
      from: zDay.optional(),
      to: zDay.optional(),
      q: z.string().trim().max(80).optional(),
      page: z.coerce.number().int().min(1).default(1),
      pageSize: z.coerce.number().int().min(1).max(100).default(20),
      sort: z.enum(['createdAt', 'severity', 'category', 'status']).default('createdAt'),
      order: z.enum(['asc', 'desc']).default('desc'),
    }),
  );
  const ids = await scopeChildIds(db, user, q.childId);
  if (!ids.length) return c.json(paged([], 0, q.page, q.pageSize));
  const conds: SQL[] = [inArray(alerts.childId, ids)];
  if (q.status) conds.push(eq(alerts.status, q.status));
  if (q.category) conds.push(eq(alerts.category, q.category));
  if (q.severity) conds.push(eq(alerts.severity, q.severity));
  if (q.from) conds.push(gte(alerts.createdAt, parseDay(q.from, new Date(0))));
  if (q.to) conds.push(lt(alerts.createdAt, addDays(parseDay(q.to, new Date()), 1)));
  if (q.q) conds.push(ilike(alerts.excerpt, likeEscape(q.q)));
  const where = and(...conds);
  const sevOrder = sql`case ${alerts.severity} when 'high' then 3 when 'medium' then 2 else 1 end`;
  const col = { createdAt: alerts.createdAt, severity: sevOrder, category: alerts.category, status: alerts.status }[q.sort];
  const [{ total }] = (await db.select({ total: count() }).from(alerts).where(where)) as [{ total: number }];
  const rows = await db
    .select()
    .from(alerts)
    .where(where)
    .orderBy(q.order === 'asc' ? asc(col) : desc(col), desc(alerts.createdAt))
    .limit(q.pageSize)
    .offset(offsetOf(q.page, q.pageSize));
  const umap = await usersMap(db, rows.map((r) => r.childId));
  const roomIds = [...new Set(rows.map((r) => r.roomId).filter((x): x is string => Boolean(x)))];
  const roomRows = roomIds.length ? await db.select({ id: rooms.id, name: rooms.name }).from(rooms).where(inArray(rooms.id, roomIds)) : [];
  const rmap = new Map(roomRows.map((r) => [r.id, r.name]));
  return c.json(paged(rows.map((a) => toAlert(a, umap.get(a.childId), a.roomId ? (rmap.get(a.roomId) ?? null) : null)), Number(total), q.page, q.pageSize));
});

parentRoutes.patch('/alerts/:id', async (c) => {
  const db = c.get('db');
  const user = c.get('user');
  const input = await body(c, z.object({ status: z.enum(['new', 'seen', 'resolved']) }));
  const [a] = await db.select().from(alerts).where(eq(alerts.id, param(c, 'id'))).limit(1);
  if (!a) throw notFound('Alerta');
  await requireChildOf(db, user, a.childId);
  const [updated] = await db
    .update(alerts)
    .set({ status: input.status, resolvedBy: input.status === 'resolved' ? user.id : null, resolvedAt: input.status === 'resolved' ? new Date() : null })
    .where(eq(alerts.id, a.id))
    .returning();
  const umap = await usersMap(db, [a.childId]);
  const [room] = a.roomId ? await db.select({ name: rooms.name }).from(rooms).where(eq(rooms.id, a.roomId)).limit(1) : [];
  return c.json(toAlert(updated!, umap.get(a.childId), room?.name ?? null));
});

parentRoutes.post('/alerts/mark-all-seen', async (c) => {
  const db = c.get('db');
  const user = c.get('user');
  const input = await body(c, z.object({ childId: zId.optional() }));
  const ids = await scopeChildIds(db, user, input.childId);
  if (ids.length) await db.update(alerts).set({ status: 'seen' }).where(and(inArray(alerts.childId, ids), eq(alerts.status, 'new')));
  return c.json({ ok: true });
});

// ---------- Message log (table) ----------
parentRoutes.get('/messages', async (c) => {
  const db = c.get('db');
  const user = c.get('user');
  const q = query(
    c,
    z.object({
      childId: zId.optional(),
      roomId: zId.optional(),
      flagged: z.enum(['true', 'false']).optional(),
      from: zDay.optional(),
      to: zDay.optional(),
      q: z.string().trim().max(80).optional(),
      page: z.coerce.number().int().min(1).default(1),
      pageSize: z.coerce.number().int().min(1).max(100).default(20),
      sort: z.enum(['createdAt', 'kind', 'room', 'sender']).default('createdAt'),
      order: z.enum(['asc', 'desc']).default('desc'),
    }),
  );
  const kids = await scopeChildIds(db, user, q.childId);
  if (!kids.length) return c.json(paged([], 0, q.page, q.pageSize));
  const kidRooms = await db.select({ roomId: roomMembers.roomId }).from(roomMembers).where(inArray(roomMembers.userId, kids));
  let roomIds = [...new Set(kidRooms.map((r) => r.roomId))];
  if (q.roomId) {
    if (!roomIds.includes(q.roomId)) throw notFound('Sala');
    roomIds = [q.roomId];
  }
  if (!roomIds.length) return c.json(paged([], 0, q.page, q.pageSize));
  const conds: SQL[] = [inArray(messages.roomId, roomIds)];
  if (q.flagged) conds.push(eq(messages.flagged, q.flagged === 'true'));
  if (q.from) conds.push(gte(messages.createdAt, parseDay(q.from, new Date(0))));
  if (q.to) conds.push(lt(messages.createdAt, addDays(parseDay(q.to, new Date()), 1)));
  if (q.q) conds.push(or(ilike(messages.body, likeEscape(q.q)), ilike(users.displayName, likeEscape(q.q)))!);
  const where = and(...conds);
  const col = { createdAt: messages.createdAt, kind: messages.kind, room: rooms.name, sender: users.displayName }[q.sort];
  const [{ total }] = (await db
    .select({ total: count() })
    .from(messages)
    .leftJoin(users, eq(users.id, messages.senderId))
    .innerJoin(rooms, eq(rooms.id, messages.roomId))
    .where(where)) as [{ total: number }];
  const rows = await db
    .select({ m: messages, roomName: rooms.name })
    .from(messages)
    .leftJoin(users, eq(users.id, messages.senderId))
    .innerJoin(rooms, eq(rooms.id, messages.roomId))
    .where(where)
    .orderBy(q.order === 'asc' ? asc(col) : desc(col), desc(messages.createdAt))
    .limit(q.pageSize)
    .offset(offsetOf(q.page, q.pageSize));
  const umap = await usersMap(db, rows.map((r) => r.m.senderId ?? ''));
  const gmap = await gamesMap(db, rows.map((r) => r.m.meta?.gameId ?? ''));
  const canSee = await originalVisibility(db, user);
  await audit(db, user.id, 'parent.messages.list', { type: 'child', id: q.childId ?? 'all' }, { page: q.page }, c.get('ip'));
  return c.json(
    paged(
      rows.map((r) => ({ ...toMessage(r.m, { origin: c.get('origin'), users: umap, games: gmap, canSeeOriginal: canSee, parentView: true }), roomName: r.roomName })),
      Number(total),
      q.page,
      q.pageSize,
    ),
  );
});

// ---------- Friend requests ----------
async function friendRequestDtos(db: DB, rows: (typeof friendships.$inferSelect)[], myKids: Set<string>) {
  const umap = await usersMap(db, rows.flatMap((r) => [r.requesterId, r.targetId, r.requestedByParentId ?? '']));
  return rows
    .filter((r) => umap.get(r.requesterId) && umap.get(r.targetId))
    .map((r) => ({
      id: r.id,
      status: r.status,
      requester: toUser(umap.get(r.requesterId)!),
      target: toUser(umap.get(r.targetId)!),
      requestedByParent: r.requestedByParentId && umap.get(r.requestedByParentId) ? toUser(umap.get(r.requestedByParentId)!) : null,
      createdAt: r.createdAt.toISOString(),
      direction: myKids.has(r.targetId) && !myKids.has(r.requesterId) ? 'incoming' : 'outgoing',
    }));
}

parentRoutes.get('/friend-requests', async (c) => {
  const db = c.get('db');
  const user = c.get('user');
  const kids = await childIdsOf(db, user.id);
  if (!kids.length) return c.json({ items: [] });
  const rows = await db
    .select()
    .from(friendships)
    .where(and(or(inArray(friendships.requesterId, kids), inArray(friendships.targetId, kids)), eq(friendships.status, 'pending')))
    .orderBy(desc(friendships.createdAt))
    .limit(200);
  return c.json({ items: await friendRequestDtos(db, rows, new Set(kids)) });
});

parentRoutes.post('/friend-requests', rateLimit('friend-request', 20, 60_000), async (c) => {
  const db = c.get('db');
  const user = c.get('user');
  const input = await body(c, z.object({ childId: zId, friendCode: z.string().trim().toUpperCase().regex(/^[A-Z0-9]{6}$/, 'El código tiene 6 caracteres') }));
  const child = await requireChildOf(db, user, input.childId);
  const [target] = await db.select().from(users).where(and(eq(users.friendCode, input.friendCode), eq(users.role, 'child'))).limit(1);
  if (!target || target.status !== 'active') throw notFound('Código de amistad');
  if (target.id === child.id) throw badRequest('¡Ese es el código de tu propio hijo/a!');
  const [a, b] = pairOf(child.id, target.id);
  const [existing] = await db.select().from(friendships).where(and(eq(friendships.childA, a), eq(friendships.childB, b))).limit(1);
  const myKids = new Set(await childIdsOf(db, user.id));
  const targetParents = (await parentIdsOf(db, [target.id])).get(target.id) ?? [];
  // If I'm also a parent of the target (siblings), auto-approve.
  const autoApprove = targetParents.includes(user.id);
  let row = existing;
  if (existing) {
    if (existing.status === 'approved') throw conflict('Ya son amigos');
    if (existing.status === 'pending' && existing.requesterId === target.id) {
      // the other family already asked → this acts as approval
      [row] = await db.update(friendships).set({ status: 'approved', approvedByParentId: user.id, decidedAt: new Date() }).where(eq(friendships.id, existing.id)).returning();
    } else {
      [row] = await db
        .update(friendships)
        .set({ status: autoApprove ? 'approved' : 'pending', requesterId: child.id, targetId: target.id, requestedByParentId: user.id, createdAt: new Date(), decidedAt: autoApprove ? new Date() : null })
        .where(eq(friendships.id, existing.id))
        .returning();
    }
  } else {
    [row] = await db
      .insert(friendships)
      .values({
        id: newId(),
        childA: a,
        childB: b,
        requesterId: child.id,
        targetId: target.id,
        requestedByParentId: user.id,
        status: autoApprove ? 'approved' : 'pending',
        approvedByParentId: autoApprove ? user.id : null,
        decidedAt: autoApprove ? new Date() : null,
      })
      .returning();
  }
  if (row!.status === 'pending') {
    await notifyUsers(db, targetParents, {
      type: 'friend_request',
      title: '🤝 Nueva solicitud de amistad',
      body: `${user.displayName} quiere que ${child.displayName} sea amigo/a de ${target.displayName}.`,
      data: { friendRequestId: row!.id },
    });
  } else {
    await notifyUsers(db, [child.id, target.id], { type: 'friend_added', title: '🎉 ¡Nuevo amigo!', body: `${child.displayName} y ${target.displayName} ya pueden chatear.` });
  }
  return c.json((await friendRequestDtos(db, [row!], myKids))[0], 201);
});

async function decide(c: Context<AppEnv>, status: 'approved' | 'rejected') {
  const db = c.get('db');
  const user = c.get('user');
  const [fr] = await db.select().from(friendships).where(eq(friendships.id, param(c, 'id'))).limit(1);
  if (!fr || fr.status !== 'pending') throw notFound('Solicitud');
  const kids = new Set(await childIdsOf(db, user.id));
  if (!kids.has(fr.targetId)) throw forbidden('Solo los papás del niño/a invitado pueden responder');
  const [row] = await db.update(friendships).set({ status, approvedByParentId: user.id, decidedAt: new Date() }).where(eq(friendships.id, fr.id)).returning();
  const umap = await usersMap(db, [fr.requesterId, fr.targetId]);
  const requesterParents = (await parentIdsOf(db, [fr.requesterId])).get(fr.requesterId) ?? [];
  const reqName = umap.get(fr.requesterId)?.displayName ?? '';
  const tgtName = umap.get(fr.targetId)?.displayName ?? '';
  if (status === 'approved') {
    await notifyUsers(db, requesterParents, { type: 'friend_approved', title: '✅ Amistad aprobada', body: `${reqName} y ${tgtName} ya pueden chatear.` });
    await notifyUsers(db, [fr.requesterId, fr.targetId], { type: 'friend_added', title: '🎉 ¡Nuevo amigo!', body: `${reqName} y ${tgtName} ya pueden chatear.` });
  } else {
    await notifyUsers(db, requesterParents, { type: 'friend_rejected', title: 'Solicitud no aprobada', body: `La familia de ${tgtName} no aprobó la amistad por ahora.` }, false);
  }
  await audit(db, user.id, `friendship.${status}`, { type: 'friendship', id: fr.id }, undefined, c.get('ip'));
  return c.json((await friendRequestDtos(db, [row!], kids))[0]);
}

parentRoutes.post('/friend-requests/:id/approve', (c) => decide(c, 'approved'));
parentRoutes.post('/friend-requests/:id/reject', (c) => decide(c, 'rejected'));

parentRoutes.delete('/friendships/:id', async (c) => {
  const db = c.get('db');
  const user = c.get('user');
  const [fr] = await db.select().from(friendships).where(eq(friendships.id, param(c, 'id'))).limit(1);
  if (!fr) throw notFound('Amistad');
  const kids = new Set(await childIdsOf(db, user.id));
  if (user.role !== 'admin' && !kids.has(fr.childA) && !kids.has(fr.childB)) throw notFound('Amistad');
  await db.delete(friendships).where(eq(friendships.id, fr.id));
  // remove the shared direct room membership
  const key = [fr.childA, fr.childB].sort().join(':');
  const [direct] = await db.select().from(rooms).where(eq(rooms.directKey, key)).limit(1);
  if (direct) await db.delete(rooms).where(eq(rooms.id, direct.id));
  await audit(db, user.id, 'friendship.remove', { type: 'friendship', id: fr.id }, undefined, c.get('ip'));
  return c.json({ ok: true });
});

// ---------- Purchases ----------
parentRoutes.get('/purchase-requests', async (c) => {
  const db = c.get('db');
  const user = c.get('user');
  const q = query(c, z.object({ status: z.enum(['pending', 'approved', 'rejected']).optional() }));
  const kids = await childIdsOf(db, user.id);
  if (!kids.length) return c.json({ items: [] });
  const rows = await db
    .select()
    .from(purchaseRequests)
    .where(and(inArray(purchaseRequests.childId, kids), q.status ? eq(purchaseRequests.status, q.status) : undefined))
    .orderBy(desc(purchaseRequests.createdAt))
    .limit(200);
  return c.json({ items: await purchaseDtos(db, rows) });
});

parentRoutes.patch('/purchase-requests/:id', async (c) => {
  const db = c.get('db');
  const user = c.get('user');
  const input = await body(c, z.object({ status: z.enum(['approved', 'rejected']), note: z.string().trim().max(300).optional() }));
  const [pr] = await db.select().from(purchaseRequests).where(eq(purchaseRequests.id, param(c, 'id'))).limit(1);
  if (!pr) throw notFound('Solicitud');
  await requireChildOf(db, user, pr.childId);
  const [row] = await db
    .update(purchaseRequests)
    .set({ status: input.status, decisionNote: input.note ?? null, decidedBy: user.id, decidedAt: new Date() })
    .where(and(eq(purchaseRequests.id, pr.id), isNull(purchaseRequests.decidedAt)))
    .returning();
  if (!row) throw conflict('Esta solicitud ya fue respondida');
  await notifyUsers(db, [pr.childId], {
    type: 'purchase_decision',
    title: input.status === 'approved' ? '🎉 ¡Compra aprobada!' : '🙅 Compra no aprobada',
    body: `${pr.item} · ${formatClp(pr.amountClp)}${input.note ? ` — "${input.note}"` : ''}`,
  });
  return c.json((await purchaseDtos(db, [row]))[0]);
});

/** What the kid plays (Arcade, Aprender, calls, party): totals, per day and top games for the last 7/30 days. */
parentRoutes.get('/children/:id/plays/report', async (c) => {
  const db = c.get('db');
  const child = await requireChildOf(db, c.get('user'), param(c, 'id'));
  const q = query(c, z.object({ days: z.enum(['7', '30']).default('7') }).strict());
  return c.json(await playReport(db, child.id, Number(q.days)));
});

/** Each play, newest first (paginated). */
parentRoutes.get('/children/:id/plays', async (c) => {
  const db = c.get('db');
  const child = await requireChildOf(db, c.get('user'), param(c, 'id'));
  const q = query(
    c,
    z
      .object({
        page: z.coerce.number().int().min(1).default(1),
        pageSize: z.coerce.number().int().min(1).max(50).default(20),
        sort: z.enum(['playedAt']).default('playedAt'),
        order: z.enum(['asc', 'desc']).default('desc'),
        kind: z.enum(['arcade', 'learn', 'call', 'party']).optional(),
      })
      .strict(),
  );
  return c.json(await playList(db, child.id, q));
});
