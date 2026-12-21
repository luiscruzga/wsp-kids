/**
 * Clubs: small teams (up to 8) of approved friends that add up their weekly XP and compete in a
 * league of clubs. Only the owner invites, and only their own approved friends, so every member
 * is someone the owner's parents already approved. A kid has at most one active club.
 */
import { and, asc, eq, inArray, sql } from 'drizzle-orm';
import type { DB } from '../db/client.js';
import { chests, clubMembers, clubs, type UserRow } from '../db/schema.js';
import { newId } from '../lib/ids.js';
import { addDays, isoDay } from '../lib/time.js';
import { approvedFriendIds, usersMap } from './access.js';
import { periodKeys, progressMap, weekXpMap } from './progress.js';
import { levelForXp } from './progress-catalog.js';

export const MAX_CLUB_MEMBERS = 8;
/** Active members + pending invitations. */
export const MAX_CLUB_SEATS = 12;
export const CLUB_COLORS = ['tangerine', 'sunshine', 'mint', 'sky', 'bubblegum', 'grape', 'lime'] as const;

export type ClubRow = typeof clubs.$inferSelect;
export type ClubMemberRow = typeof clubMembers.$inferSelect;

/** What club mates see of each other: no friend code, email or birthday. */
export const toClubUser = (u: UserRow | undefined, id: string) => ({ id, displayName: u?.displayName ?? 'Peque', avatarUrl: u?.avatarUrl ?? null });

/** The kid's active club (null when none). */
export async function activeClubOf(db: DB, userId: string): Promise<ClubRow | null> {
  return (await clubsOf(db, [userId])).get(userId) ?? null;
}

/** userId → active club, for many kids at once. */
export async function clubsOf(db: DB, userIds: string[]): Promise<Map<string, ClubRow>> {
  const map = new Map<string, ClubRow>();
  const ids = [...new Set(userIds)];
  if (!ids.length) return map;
  const rows = await db
    .select({ userId: clubMembers.userId, club: clubs })
    .from(clubMembers)
    .innerJoin(clubs, eq(clubs.id, clubMembers.clubId))
    .where(and(inArray(clubMembers.userId, ids), eq(clubMembers.status, 'active')));
  for (const r of rows) map.set(r.userId, r.club);
  return map;
}

export async function membersOf(db: DB, clubIds: string[]): Promise<Map<string, ClubMemberRow[]>> {
  const map = new Map<string, ClubMemberRow[]>();
  if (!clubIds.length) return map;
  const rows = await db.select().from(clubMembers).where(inArray(clubMembers.clubId, clubIds)).orderBy(asc(clubMembers.createdAt));
  for (const r of rows) map.set(r.clubId, [...(map.get(r.clubId) ?? []), r]);
  return map;
}

export interface ClubScore {
  club: ClubRow;
  activeIds: string[];
  weekXp: number;
}

/** Clubs where the kid or one of their approved friends is an active member, best weekly XP first. */
export async function circleScores(db: DB, userId: string, week: string): Promise<ClubScore[]> {
  const circle = [userId, ...(await approvedFriendIds(db, userId))];
  const byUser = await clubsOf(db, circle);
  const clubList = [...new Map([...byUser.values()].map((c) => [c.id, c])).values()];
  return scoreClubs(db, clubList, week);
}

export async function scoreClubs(db: DB, clubList: ClubRow[], week: string): Promise<ClubScore[]> {
  const members = await membersOf(db, clubList.map((c) => c.id));
  const active = new Map(clubList.map((c) => [c.id, (members.get(c.id) ?? []).filter((m) => m.status === 'active').map((m) => m.userId)]));
  const xp = await weekXpMap(db, [...new Set([...active.values()].flat())], week);
  return clubList
    .map((club) => {
      const activeIds = active.get(club.id) ?? [];
      return { club, activeIds, weekXp: activeIds.reduce((n, id) => n + (xp.get(id) ?? 0), 0) };
    })
    .sort((a, b) => b.weekXp - a.weekXp || a.club.createdAt.getTime() - b.club.createdAt.getTime() || a.club.id.localeCompare(b.club.id));
}

export const toClub = (s: ClubScore) => ({
  id: s.club.id,
  name: s.club.name,
  emoji: s.club.emoji,
  color: s.club.color,
  ownerId: s.club.ownerId,
  memberCount: s.activeIds.length,
  weekXp: s.weekXp,
  createdAt: s.club.createdAt.toISOString(),
});

/** Full club: members with level and weekly contribution, pending invitations and position in the viewer's circle. */
export async function clubDetail(db: DB, club: ClubRow, viewerId: string, rankFor = viewerId) {
  const { week } = periodKeys();
  const rows = (await membersOf(db, [club.id])).get(club.id) ?? [];
  const ids = rows.map((m) => m.userId);
  const [people, xp, progress, scores] = await Promise.all([usersMap(db, ids), weekXpMap(db, ids, week), progressMap(db, ids), circleScores(db, rankFor, week)]);
  const toMember = (m: ClubMemberRow) => ({
    user: toClubUser(people.get(m.userId), m.userId),
    role: m.role,
    status: m.status,
    level: levelForXp(progress.get(m.userId)?.xp ?? 0).level,
    weekXp: xp.get(m.userId) ?? 0,
    me: m.userId === viewerId,
    joinedAt: (m.joinedAt ?? m.createdAt).toISOString(),
  });
  const active = rows.filter((m) => m.status === 'active').map(toMember).sort((a, b) => b.weekXp - a.weekXp || a.joinedAt.localeCompare(b.joinedAt));
  const idx = scores.findIndex((s) => s.club.id === club.id);
  return {
    ...toClub({ club, activeIds: active.map((m) => m.user.id), weekXp: active.reduce((n, m) => n + m.weekXp, 0) }),
    members: active,
    invited: rows.filter((m) => m.status === 'invited').map(toMember),
    rank: idx >= 0 ? idx + 1 : null,
    clubsInLeague: scores.length,
    isOwner: club.ownerId === viewerId,
  };
}

/** Pending invitations for a kid. */
export async function invitesFor(db: DB, userId: string) {
  const rows = await db
    .select({ m: clubMembers, club: clubs })
    .from(clubMembers)
    .innerJoin(clubs, eq(clubs.id, clubMembers.clubId))
    .where(and(eq(clubMembers.userId, userId), eq(clubMembers.status, 'invited')))
    .orderBy(asc(clubMembers.createdAt));
  if (!rows.length) return [];
  const scores = new Map((await scoreClubs(db, rows.map((r) => r.club), periodKeys().week)).map((s) => [s.club.id, s]));
  const people = await usersMap(db, rows.map((r) => r.m.invitedBy).filter((x): x is string => !!x));
  return rows.map((r) => ({
    club: toClub(scores.get(r.club.id)!),
    invitedBy: r.m.invitedBy ? toClubUser(people.get(r.m.invitedBy), r.m.invitedBy) : null,
    createdAt: r.m.createdAt.toISOString(),
  }));
}

/**
 * Once per week and club (lazily, when a member opens the club): if the club was first among the
 * clubs of its members' circle last week (with XP, and at least one rival), every active member
 * gets a surprise chest. Returns the result when it was settled by this call.
 */
export async function settleClubWeek(db: DB, club: ClubRow): Promise<{ week: string; rank: number; rewarded: boolean } | null> {
  const { week } = periodKeys();
  const settled = (club.meta as { settledWeek?: string }).settledWeek;
  if (settled === week) return null;
  const moved = await db
    .update(clubs)
    .set({ meta: sql`${clubs.meta} || ${JSON.stringify({ settledWeek: week })}::jsonb` })
    .where(and(eq(clubs.id, club.id), sql`${clubs.meta}->>'settledWeek' is distinct from ${week}`))
    .returning({ id: clubs.id });
  if (!moved.length || !settled) return null;
  const last = isoDay(addDays(new Date(`${week}T00:00:00Z`), -7));
  const rows = ((await membersOf(db, [club.id])).get(club.id) ?? []).filter((m) => m.status === 'active');
  const circle = new Set<string>();
  for (const m of rows) for (const id of [m.userId, ...(await approvedFriendIds(db, m.userId))]) circle.add(id);
  const rivals = [...new Map([...(await clubsOf(db, [...circle])).values()].map((c) => [c.id, c])).values()];
  const scores = await scoreClubs(db, rivals, last);
  const rank = scores.findIndex((s) => s.club.id === club.id) + 1;
  const mine = scores[rank - 1];
  // a real race: at least one rival club that also played last week
  const rewarded = rank === 1 && !!mine && mine.weekXp > 0 && scores.some((s) => s.club.id !== club.id && s.weekXp > 0);
  // only kids who were in the club last week; at most one club chest per kid and week (chests_club_week_uq),
  // so hopping to another winning club doesn't pay twice. 04:00Z ≥ midnight in Santiago (UTC-3/-4).
  const weekStart = new Date(`${week}T04:00:00Z`).getTime();
  const winners = rows.filter((m) => m.joinedAt && m.joinedAt.getTime() < weekStart);
  if (rewarded && winners.length)
    await db
      .insert(chests)
      .values(winners.map((m) => ({ id: newId(), userId: m.userId, source: `club:${last}` })))
      .onConflictDoNothing();
  return { week: last, rank, rewarded };
}
