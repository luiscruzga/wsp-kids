/**
 * Clubs (kids): create a club, invite approved friends, weekly league of clubs.
 * Parents see their child's club at GET /v1/parent/children/:id/club.
 */
import { Hono } from 'hono';
import { and, asc, count, eq } from 'drizzle-orm';
import { z } from 'zod';
import { requireRole } from '../auth/middleware.js';
import type { DB } from '../db/client.js';
import { clubMembers, clubs, type UserRow } from '../db/schema.js';
import { audit } from '../lib/audit.js';
import { badRequest, conflict, forbidden, inappropriate, notFound } from '../lib/errors.js';
import { body, param, query, zId } from '../lib/http.js';
import { newId } from '../lib/ids.js';
import { paged } from '../lib/pagination.js';
import { rateLimit } from '../lib/rate-limit.js';
import { analyze } from '../moderation/index.js';
import { refreshTerms } from '../services/messages.js';
import { approvedFriendIds, requireChildOf, usersMap } from '../services/access.js';
import { CLUB_COLORS, MAX_CLUB_MEMBERS, MAX_CLUB_SEATS, activeClubOf, circleScores, clubDetail, invitesFor, settleClubWeek, toClub, toClubUser, type ClubRow } from '../services/clubs.js';
import { periodKeys } from '../services/progress.js';
import { notifyUsers } from '../services/push.js';
import type { AppEnv } from '../types.js';

const zName = z.string().trim().min(2).max(30);
/** One emoji (may be a sequence), never letters or digits. */
const zEmoji = z
  .string()
  .trim()
  .min(1)
  .max(16)
  .refine((s) => /\p{Extended_Pictographic}/u.test(s) && !/[\p{L}\p{N}\s]/u.test(s), 'Elige un emoji');
const zColor = z.enum(CLUB_COLORS);

function cleanName(name: string) {
  if (analyze(name).flagged) throw inappropriate('Ese nombre no se puede usar en Pandi. ¡Prueba con otro! 🙂');
  return name.replace(/\s+/g, ' ');
}

async function getClub(db: DB, id: string): Promise<ClubRow | null> {
  const [row] = await db.select().from(clubs).where(eq(clubs.id, id)).limit(1);
  return row ?? null;
}
async function membership(db: DB, clubId: string, userId: string) {
  const [row] = await db.select().from(clubMembers).where(and(eq(clubMembers.clubId, clubId), eq(clubMembers.userId, userId))).limit(1);
  return row ?? null;
}
/** The club, only if the user is an ACTIVE member (anything else is a 404). */
async function requireMyClub(db: DB, clubId: string, user: UserRow) {
  const club = await getClub(db, clubId);
  const m = club ? await membership(db, clubId, user.id) : null;
  if (!club || m?.status !== 'active') throw notFound('Club');
  return club;
}
async function requireOwner(db: DB, clubId: string, user: UserRow) {
  const club = await requireMyClub(db, clubId, user);
  if (club.ownerId !== user.id) throw forbidden('Solo quien creó el club puede hacer esto');
  return club;
}
const seats = async (db: DB, clubId: string, status?: 'active' | 'invited') => {
  const [row] = await db
    .select({ n: count() })
    .from(clubMembers)
    .where(status ? and(eq(clubMembers.clubId, clubId), eq(clubMembers.status, status)) : eq(clubMembers.clubId, clubId));
  return Number(row?.n ?? 0);
};

async function mine(db: DB, user: UserRow, settle: boolean) {
  const keys = periodKeys();
  const club = await activeClubOf(db, user.id);
  const reward = club && settle ? await settleClubWeek(db, club) : null;
  return {
    club: club ? await clubDetail(db, club, user.id) : null,
    invites: club ? [] : await invitesFor(db, user.id),
    week: keys.week,
    resetsAt: keys.weekResetsAt,
    maxMembers: MAX_CLUB_MEMBERS,
    /** Set only on the first visit of the week: how the club did last week. */
    lastWeek: reward,
  };
}

export const clubRoutes = new Hono<AppEnv>();
clubRoutes.use('/clubs/*', requireRole('child'));
clubRoutes.use('/clubs', requireRole('child'));

clubRoutes.get('/clubs/me', async (c) => c.json(await mine(c.get('db'), c.get('user'), true)));

clubRoutes.get('/clubs/leaderboard', async (c) => {
  const db = c.get('db');
  const user = c.get('user');
  const q = query(c, z.object({ page: z.coerce.number().int().min(1).max(100000).default(1), pageSize: z.coerce.number().int().min(1).max(50).default(20) }).strict());
  const keys = periodKeys();
  const scores = await circleScores(db, user.id, keys.week);
  const myClub = await activeClubOf(db, user.id);
  const known = new Set([user.id, ...(await approvedFriendIds(db, user.id))]);
  const slice = scores.slice((q.page - 1) * q.pageSize, q.page * q.pageSize);
  // faces: only me and my approved friends (other members are just counted)
  const faces = await usersMap(db, slice.flatMap((s) => s.activeIds.filter((id) => known.has(id))));
  const top = scores[0]?.weekXp ?? 0;
  const items = slice.map((s, i) => ({
    rank: (q.page - 1) * q.pageSize + i + 1,
    club: toClub(s),
    friends: s.activeIds.filter((id) => known.has(id)).map((id) => toClubUser(faces.get(id), id)),
    mine: s.club.id === myClub?.id,
  }));
  const myIdx = myClub ? scores.findIndex((s) => s.club.id === myClub.id) : -1;
  return c.json({ ...paged(items, scores.length, q.page, q.pageSize), week: keys.week, resetsAt: keys.weekResetsAt, myRank: myIdx >= 0 ? myIdx + 1 : null, topXp: top });
});

clubRoutes.post('/clubs', rateLimit('clubs-create', 5, 60_000), async (c) => {
  const db = c.get('db');
  const user = c.get('user');
  const input = await body(c, z.object({ name: zName, emoji: zEmoji.default('🐼'), color: zColor.default('tangerine') }).strict());
  await refreshTerms(db);
  const name = cleanName(input.name);
  if (await activeClubOf(db, user.id)) throw conflict('Ya estás en un club. Sal de ese club para crear otro.');
  const id = newId();
  await db.insert(clubs).values({ id, name, emoji: input.emoji, color: input.color, ownerId: user.id, meta: { settledWeek: periodKeys().week } });
  const joined = await db.insert(clubMembers).values({ clubId: id, userId: user.id, role: 'owner', status: 'active', joinedAt: new Date() }).onConflictDoNothing().returning({ id: clubMembers.clubId });
  if (!joined.length) {
    // another request put the kid in a club meanwhile (club_members_one_active_uq)
    await db.delete(clubs).where(eq(clubs.id, id));
    throw conflict('Ya estás en un club. Sal de ese club para crear otro.');
  }
  // joining a club clears the invitations to other clubs
  await db.delete(clubMembers).where(and(eq(clubMembers.userId, user.id), eq(clubMembers.status, 'invited')));
  await audit(db, user.id, 'club.create', { type: 'club', id }, { name }, c.get('ip'));
  return c.json(await clubDetail(db, (await getClub(db, id))!, user.id), 201);
});

clubRoutes.patch('/clubs/:id', async (c) => {
  const db = c.get('db');
  const user = c.get('user');
  const club = await requireOwner(db, param(c, 'id'), user);
  const input = await body(c, z.object({ name: zName.optional(), emoji: zEmoji.optional(), color: zColor.optional() }).strict());
  if (input.name === undefined && input.emoji === undefined && input.color === undefined) throw badRequest('Nada que cambiar');
  await db
    .update(clubs)
    .set({ ...(input.name !== undefined ? { name: (await refreshTerms(db), cleanName(input.name)) } : {}), ...(input.emoji !== undefined ? { emoji: input.emoji } : {}), ...(input.color !== undefined ? { color: input.color } : {}) })
    .where(eq(clubs.id, club.id));
  return c.json(await clubDetail(db, (await getClub(db, club.id))!, user.id));
});

clubRoutes.delete('/clubs/:id', async (c) => {
  const db = c.get('db');
  const user = c.get('user');
  const club = await requireOwner(db, param(c, 'id'), user);
  await db.delete(clubs).where(eq(clubs.id, club.id));
  await audit(db, user.id, 'club.delete', { type: 'club', id: club.id }, { name: club.name }, c.get('ip'));
  return c.body(null, 204);
});

clubRoutes.post('/clubs/:id/invite', rateLimit('clubs-invite', 20, 60_000), async (c) => {
  const db = c.get('db');
  const user = c.get('user');
  const club = await requireOwner(db, param(c, 'id'), user);
  const input = await body(c, z.object({ userId: zId }).strict());
  // only approved friends; anyone else looks like a missing user
  if (!(await approvedFriendIds(db, user.id)).includes(input.userId)) throw notFound('Amigo/a');
  const existing = await membership(db, club.id, input.userId);
  if (existing) throw conflict(existing.status === 'active' ? 'Ya está en tu club' : 'Ya tiene tu invitación');
  if ((await seats(db, club.id, 'active')) >= MAX_CLUB_MEMBERS) throw conflict(`El club ya tiene ${MAX_CLUB_MEMBERS} integrantes`);
  if ((await seats(db, club.id)) >= MAX_CLUB_SEATS) throw conflict('Hay muchas invitaciones esperando respuesta');
  await db.insert(clubMembers).values({ clubId: club.id, userId: input.userId, role: 'member', status: 'invited', invitedBy: user.id });
  // two invitations at once could both pass the check above: the late one is taken back
  if ((await seats(db, club.id)) > MAX_CLUB_SEATS) {
    await db.delete(clubMembers).where(and(eq(clubMembers.clubId, club.id), eq(clubMembers.userId, input.userId), eq(clubMembers.status, 'invited')));
    throw conflict('Hay muchas invitaciones esperando respuesta');
  }
  await notifyUsers(db, [input.userId], {
    type: 'club_invite',
    title: `${club.emoji} ¡${user.displayName} te invitó a su club!`,
    body: `Únete a "${club.name}" y sumen puntos en equipo.`,
    data: { clubId: club.id },
  });
  return c.json(await clubDetail(db, club, user.id), 201);
});

clubRoutes.post('/clubs/:id/accept', async (c) => {
  const db = c.get('db');
  const user = c.get('user');
  const club = await getClub(db, param(c, 'id'));
  const m = club ? await membership(db, club.id, user.id) : null;
  if (!club || m?.status !== 'invited') throw notFound('Invitación');
  // the invitation only holds while the owner is still an approved friend
  if (!(await approvedFriendIds(db, user.id)).includes(club.ownerId)) throw notFound('Invitación');
  if (await activeClubOf(db, user.id)) throw conflict('Ya estás en un club. Sal de ese club para unirte a otro.');
  if ((await seats(db, club.id, 'active')) >= MAX_CLUB_MEMBERS) throw conflict('Ese club ya está lleno');
  const joined = await db
    .update(clubMembers)
    .set({ status: 'active', joinedAt: new Date() })
    .where(and(eq(clubMembers.clubId, club.id), eq(clubMembers.userId, user.id), eq(clubMembers.status, 'invited')))
    .returning({ id: clubMembers.clubId })
    // club_members_one_active_uq: accepting two clubs at once leaves the kid in only one
    .catch(() => null);
  if (!joined) throw conflict('Ya estás en un club. Sal de ese club para unirte a otro.');
  if (!joined.length) throw notFound('Invitación');
  if ((await seats(db, club.id, 'active')) > MAX_CLUB_MEMBERS) {
    // several kids accepted at the same moment: the extra one goes back to "invited"
    await db.update(clubMembers).set({ status: 'invited', joinedAt: null }).where(and(eq(clubMembers.clubId, club.id), eq(clubMembers.userId, user.id)));
    throw conflict('Ese club ya está lleno');
  }
  await db.delete(clubMembers).where(and(eq(clubMembers.userId, user.id), eq(clubMembers.status, 'invited')));
  await notifyUsers(db, [club.ownerId], { type: 'club_joined', title: `${club.emoji} ¡${user.displayName} se unió a tu club!`, body: `"${club.name}" ahora tiene un integrante más.`, data: { clubId: club.id } }, false);
  return c.json(await clubDetail(db, club, user.id));
});

clubRoutes.post('/clubs/:id/decline', async (c) => {
  const db = c.get('db');
  const user = c.get('user');
  const id = param(c, 'id');
  const m = await membership(db, id, user.id);
  if (m?.status !== 'invited') throw notFound('Invitación');
  await db.delete(clubMembers).where(and(eq(clubMembers.clubId, id), eq(clubMembers.userId, user.id)));
  return c.json({ ok: true });
});

/** Leave. If the owner leaves, the oldest member becomes the owner; an empty club is deleted. */
clubRoutes.post('/clubs/:id/leave', async (c) => {
  const db = c.get('db');
  const user = c.get('user');
  const club = await requireMyClub(db, param(c, 'id'), user);
  await db.delete(clubMembers).where(and(eq(clubMembers.clubId, club.id), eq(clubMembers.userId, user.id)));
  if (club.ownerId === user.id) {
    const [next] = await db
      .select()
      .from(clubMembers)
      .where(and(eq(clubMembers.clubId, club.id), eq(clubMembers.status, 'active')))
      .orderBy(asc(clubMembers.joinedAt), asc(clubMembers.createdAt))
      .limit(1);
    if (!next) await db.delete(clubs).where(eq(clubs.id, club.id));
    else {
      await db.update(clubs).set({ ownerId: next.userId }).where(eq(clubs.id, club.id));
      await db.update(clubMembers).set({ role: 'owner' }).where(and(eq(clubMembers.clubId, club.id), eq(clubMembers.userId, next.userId)));
      // pending invitations were to the old owner's friends: the new owner invites their own
      await db.delete(clubMembers).where(and(eq(clubMembers.clubId, club.id), eq(clubMembers.status, 'invited')));
      await notifyUsers(db, [next.userId], { type: 'club_owner', title: `${club.emoji} Ahora diriges "${club.name}"`, body: `${user.displayName} salió del club y te dejó a cargo.`, data: { clubId: club.id } }, false);
    }
  }
  return c.json({ ok: true });
});

/** Owner removes a member or cancels an invitation. */
clubRoutes.delete('/clubs/:id/members/:userId', async (c) => {
  const db = c.get('db');
  const user = c.get('user');
  const club = await requireOwner(db, param(c, 'id'), user);
  const target = param(c, 'userId');
  if (target === user.id) throw badRequest('Para salir del club usa "Salir del club"');
  const m = await membership(db, club.id, target);
  if (!m) throw notFound('Integrante');
  await db.delete(clubMembers).where(and(eq(clubMembers.clubId, club.id), eq(clubMembers.userId, target)));
  return c.json(await clubDetail(db, club, user.id));
});

// ───────────────────────── parents ─────────────────────────

export const parentClubRoutes = new Hono<AppEnv>();

/** The child's club (members by first name and avatar, weekly XP) and pending invitations. Read-only. */
parentClubRoutes.get('/children/:id/club', async (c) => {
  const db = c.get('db');
  const child = await requireChildOf(db, c.get('user'), param(c, 'id'));
  const club = await activeClubOf(db, child.id);
  return c.json({ club: club ? await clubDetail(db, club, child.id) : null, invites: club ? [] : await invitesFor(db, child.id), maxMembers: MAX_CLUB_MEMBERS });
});
