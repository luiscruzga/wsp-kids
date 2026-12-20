import { and, desc, eq, gte, inArray, lt, lte, sql } from 'drizzle-orm';
import type { DB } from '../db/client.js';
import { choreTasks, timeRequests, usageDays, type ChoreTaskRow, type TimeRequestRow, type UserRow } from '../db/schema.js';
import { ApiError } from '../lib/errors.js';
import { addDays, isoDay, zonedParts } from '../lib/time.js';
import { getSettings, usersMap } from './access.js';
import { signedMediaUrl, toUser } from './serialize.js';

/** Max seconds credited per tick, and max gap between ticks that still counts as "using the app". */
export const TICK_CAP_S = 75;
export const ACTIVE_GAP_S = 120;

export const TIME_UP_MESSAGE = 'Se acabó tu tiempo de hoy ⏰. Puedes pedir más tiempo a tus papás.';

const today = (now = new Date()) => zonedParts(now).date;

async function usageRow(db: DB, childId: string, day: string) {
  const [row] = await db.select().from(usageDays).where(and(eq(usageDays.childId, childId), eq(usageDays.day, day))).limit(1);
  return row;
}

/**
 * Counts screen time from the kid's sync/heartbeat calls. Each tick adds min(elapsed, 75 s), and only if the
 * previous tick was < 2 min ago (a closed or backgrounded app never accumulates). Returns the day's row.
 */
export async function tickUsage(db: DB, childId: string, now = new Date()) {
  const day = today(now);
  const row = await usageRow(db, childId, day);
  if (!row) {
    await db.insert(usageDays).values({ childId, day, seconds: 0, lastPingAt: now }).onConflictDoNothing();
    return (await usageRow(db, childId, day))!;
  }
  const delta = (now.getTime() - row.lastPingAt.getTime()) / 1000;
  const add = delta > 0 && delta < ACTIVE_GAP_S ? Math.min(Math.round(delta), TICK_CAP_S) : 0;
  if (delta <= 0) return row; // clock skew / concurrent tick: don't move lastPingAt back
  // atomic increment; `lastPingAt < now` makes concurrent/out-of-order ticks no-ops
  const [updated] = await db
    .update(usageDays)
    .set({ seconds: sql`${usageDays.seconds} + ${add}`, lastPingAt: now })
    .where(and(eq(usageDays.childId, childId), eq(usageDays.day, day), lt(usageDays.lastPingAt, now)))
    .returning();
  return updated ?? (await usageRow(db, childId, day))!;
}

/** Adds (or removes) bonus minutes to a day (default today). Total bonus never goes below −limit. */
export async function addBonus(db: DB, childId: string, minutes: number, now = new Date()) {
  const day = today(now);
  const s = await getSettings(db, childId);
  // lastPingAt = epoch: creating the row here must not credit time on the next tick
  await db.insert(usageDays).values({ childId, day, seconds: 0, bonusMinutes: 0, lastPingAt: new Date(0) }).onConflictDoNothing();
  await db
    .update(usageDays)
    .set({ bonusMinutes: sql`greatest(${usageDays.bonusMinutes} + ${minutes}, ${-s.dailyLimitMinutes})` })
    .where(and(eq(usageDays.childId, childId), eq(usageDays.day, day)));
}

export interface Usage {
  date: string;
  limitMinutes: number;
  bonusMinutes: number;
  usedSeconds: number;
  remainingSeconds: number | null;
  blocked: boolean;
}

export async function usageToday(db: DB, childId: string, now = new Date()): Promise<Usage> {
  const date = today(now);
  const s = await getSettings(db, childId);
  const row = await usageRow(db, childId, date);
  const usedSeconds = row?.seconds ?? 0;
  const bonusMinutes = row?.bonusMinutes ?? 0;
  const limitMinutes = s.dailyLimitMinutes;
  const remainingSeconds = limitMinutes > 0 ? Math.max(0, (limitMinutes + bonusMinutes) * 60 - usedSeconds) : null;
  return { date, limitMinutes, bonusMinutes, usedSeconds, remainingSeconds, blocked: limitMinutes > 0 && remainingSeconds === 0 };
}

/** 423 time_up when the kid has no time left today. */
export async function assertTimeLeft(db: DB, user: UserRow) {
  if (user.role !== 'child') return;
  if ((await usageToday(db, user.id)).blocked) throw new ApiError(423, 'time_up', TIME_UP_MESSAGE);
}

// ───────────────────────────── DTOs ─────────────────────────────

export function toTimeRequest(r: TimeRequestRow, child?: UserRow) {
  return {
    id: r.id,
    childId: r.childId,
    ...(child ? { child: toUser(child) } : {}),
    minutes: r.minutes,
    reason: r.reason,
    status: r.status,
    grantedMinutes: r.grantedMinutes,
    taskId: r.taskId,
    createdAt: r.createdAt.toISOString(),
    resolvedAt: r.resolvedAt?.toISOString() ?? null,
  };
}

export async function toChoreTasks(db: DB, rows: ChoreTaskRow[], origin: string, withChild = false) {
  const umap = await usersMap(db, rows.flatMap((t) => [t.createdBy ?? '', withChild ? t.childId : '']));
  return rows.map((t) => {
    const creator = t.createdBy ? umap.get(t.createdBy) : undefined;
    const child = withChild ? umap.get(t.childId) : undefined;
    return {
      id: t.id,
      childId: t.childId,
      ...(child ? { child: toUser(child) } : {}),
      title: t.title,
      emoji: t.emoji,
      rewardMinutes: t.rewardMinutes,
      status: t.status,
      note: t.note,
      photoUrl: t.photoMediaId ? signedMediaUrl(origin, t.photoMediaId) : null,
      requestId: t.requestId,
      createdBy: creator ? toUser(creator) : null,
      createdAt: t.createdAt.toISOString(),
      submittedAt: t.submittedAt?.toISOString() ?? null,
      reviewedAt: t.reviewedAt?.toISOString() ?? null,
      dueOn: t.dueOn,
    };
  });
}

export async function latestPending(db: DB, childId: string) {
  const [r] = await db
    .select()
    .from(timeRequests)
    .where(and(eq(timeRequests.childId, childId), eq(timeRequests.status, 'pending')))
    .orderBy(desc(timeRequests.createdAt))
    .limit(1);
  return r;
}

/** Tasks the kid should see: open (not past due), submitted, and rejected today. Newest first, max 20. */
async function visibleTasks(db: DB, childId: string, date: string, now: Date) {
  const rows = await db
    .select()
    .from(choreTasks)
    .where(and(eq(choreTasks.childId, childId), inArray(choreTasks.status, ['open', 'submitted', 'rejected'])))
    .orderBy(desc(choreTasks.createdAt))
    .limit(60);
  return rows
    .filter((t) => {
      if (t.status === 'open') return !t.dueOn || t.dueOn >= date;
      if (t.status === 'rejected') return t.reviewedAt ? zonedParts(t.reviewedAt).date === zonedParts(now).date : false;
      return true;
    })
    .slice(0, 20);
}

export async function screenTimeStatus(db: DB, childId: string, origin: string, now = new Date()) {
  const usage = await usageToday(db, childId, now);
  const pending = await latestPending(db, childId);
  const tasks = await visibleTasks(db, childId, usage.date, now);
  return { ...usage, pendingRequest: pending ? toTimeRequest(pending) : null, tasks: await toChoreTasks(db, tasks, origin) };
}
export type ScreenTimeStatus = Awaited<ReturnType<typeof screenTimeStatus>>;

/** Last `days` days (oldest → newest), zero-filled. limitMinutes is the current setting. */
export async function screenTimeHistory(db: DB, childId: string, days: number, now = new Date()) {
  const end = today(now);
  const endDate = new Date(`${end}T00:00:00Z`);
  const start = isoDay(addDays(endDate, -(days - 1)));
  const s = await getSettings(db, childId);
  const rows = await db
    .select()
    .from(usageDays)
    .where(and(eq(usageDays.childId, childId), gte(usageDays.day, start), lte(usageDays.day, end)));
  const map = new Map(rows.map((r) => [r.day, r]));
  const out: { date: string; usedSeconds: number; limitMinutes: number; bonusMinutes: number }[] = [];
  for (let i = days - 1; i >= 0; i--) {
    const d = isoDay(addDays(endDate, -i));
    const r = map.get(d);
    out.push({ date: d, usedSeconds: r?.seconds ?? 0, limitMinutes: s.dailyLimitMinutes, bonusMinutes: r?.bonusMinutes ?? 0 });
  }
  return out;
}
