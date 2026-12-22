/**
 * Report for adults about what their kid plays (Arcade, Aprender, games in calls and party games): totals, a day by day
 * chart, the most played games and a paginated list of plays. Read-only over `plays` (what the app reports after each game).
 */
import { and, count, desc, eq, gte, sql } from 'drizzle-orm';
import type { DB } from '../db/client.js';
import { plays } from '../db/schema.js';
import { offsetOf, paged } from '../lib/pagination.js';
import { addDays, isoDay } from '../lib/time.js';
import { periodKeys } from './progress.js';

export type PlayKindKey = 'arcade' | 'learn' | 'call' | 'party';

export async function playReport(db: DB, childId: string, days: number) {
  const today = periodKeys().day;
  const from = isoDay(addDays(new Date(`${today}T00:00:00Z`), -(days - 1)));
  const where = and(eq(plays.userId, childId), gte(plays.day, from));

  const [totals] = await db
    .select({
      plays: count(),
      seconds: sql<number>`coalesce(sum(${plays.durationSec}), 0)::int`,
      daysActive: sql<number>`count(distinct ${plays.day})::int`,
      xp: sql<number>`coalesce(sum(${plays.xp}), 0)::int`,
      stars: sql<number>`coalesce(sum(${plays.stars}), 0)::int`,
      wins: sql<number>`count(*) filter (where ${plays.won})::int`,
      correct: sql<number>`coalesce(sum(${plays.correct}), 0)::int`,
      total: sql<number>`coalesce(sum(${plays.total}), 0)::int`,
    })
    .from(plays)
    .where(where);

  const byKindRows = await db
    .select({ kind: plays.kind, plays: count(), seconds: sql<number>`coalesce(sum(${plays.durationSec}), 0)::int` })
    .from(plays)
    .where(where)
    .groupBy(plays.kind);

  const byDayRows = await db
    .select({ day: plays.day, kind: plays.kind, plays: count(), seconds: sql<number>`coalesce(sum(${plays.durationSec}), 0)::int` })
    .from(plays)
    .where(where)
    .groupBy(plays.day, plays.kind);

  const top = await db
    .select({
      kind: plays.kind,
      gameId: plays.gameId,
      plays: count(),
      seconds: sql<number>`coalesce(sum(${plays.durationSec}), 0)::int`,
      wins: sql<number>`count(*) filter (where ${plays.won})::int`,
      bestScore: sql<number | null>`max(${plays.score})`,
      correct: sql<number>`coalesce(sum(${plays.correct}), 0)::int`,
      total: sql<number>`coalesce(sum(${plays.total}), 0)::int`,
      lastPlayedAt: sql<string>`max(${plays.playedAt})`,
    })
    .from(plays)
    .where(where)
    .groupBy(plays.kind, plays.gameId)
    .orderBy(desc(sql`sum(${plays.durationSec})`), desc(count()))
    .limit(12);

  const kinds: PlayKindKey[] = ['arcade', 'learn', 'call', 'party'];
  const byDay = Array.from({ length: days }, (_, i) => {
    const day = isoDay(addDays(new Date(`${from}T00:00:00Z`), i));
    const rows = byDayRows.filter((r) => r.day === day);
    return {
      day,
      minutes: Object.fromEntries(kinds.map((k) => [k, Math.round((rows.find((r) => r.kind === k)?.seconds ?? 0) / 60)])) as Record<PlayKindKey, number>,
      plays: rows.reduce((a, r) => a + Number(r.plays), 0),
    };
  });

  const t = totals!;
  return {
    from,
    to: today,
    days,
    totals: {
      plays: Number(t.plays),
      minutes: Math.round(t.seconds / 60),
      daysActive: t.daysActive,
      xp: t.xp,
      stars: t.stars,
      wins: t.wins,
      /** Learn answers: % right (null if there were none). */
      accuracy: t.total ? Math.round((t.correct / t.total) * 100) : null,
    },
    byKind: kinds.map((k) => {
      const r = byKindRows.find((x) => x.kind === k);
      return { kind: k, plays: Number(r?.plays ?? 0), minutes: Math.round((r?.seconds ?? 0) / 60) };
    }),
    byDay,
    topGames: top.map((g) => ({
      kind: g.kind,
      gameId: g.gameId,
      plays: Number(g.plays),
      minutes: Math.round(g.seconds / 60),
      wins: g.wins,
      bestScore: g.bestScore === null ? null : Number(g.bestScore),
      accuracy: g.total ? Math.round((g.correct / g.total) * 100) : null,
      lastPlayedAt: new Date(g.lastPlayedAt).toISOString(),
    })),
  };
}

export async function playList(db: DB, childId: string, opts: { page: number; pageSize: number; kind?: PlayKindKey; order: 'asc' | 'desc' }) {
  const where = and(eq(plays.userId, childId), opts.kind ? eq(plays.kind, opts.kind) : undefined);
  const [{ n }] = (await db.select({ n: count() }).from(plays).where(where)) as [{ n: number }];
  const rows = await db
    .select()
    .from(plays)
    .where(where)
    .orderBy(opts.order === 'asc' ? plays.playedAt : desc(plays.playedAt))
    .limit(opts.pageSize)
    .offset(offsetOf(opts.page, opts.pageSize));
  return paged(
    rows.map((p) => ({
      id: p.id,
      kind: p.kind,
      gameId: p.gameId,
      category: p.category,
      score: p.score,
      won: p.won,
      durationSec: p.durationSec,
      correct: p.correct,
      total: p.total,
      stars: p.stars,
      playedAt: p.playedAt.toISOString(),
    })),
    Number(n),
    opts.page,
    opts.pageSize,
  );
}
