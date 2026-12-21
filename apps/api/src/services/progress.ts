/**
 * Progress: XP and levels, reward road unlocks, per-game mastery, daily/weekly challenges, chests,
 * achievements and the weekly league. XP is always computed here (the client only reports plays)
 * and passes sanity limits (see XP_RULES).
 */
import { and, desc, eq, gte, inArray, isNull, sql } from 'drizzle-orm';
import type { DB } from '../db/client.js';
import {
  achievements,
  challenges,
  chests,
  gameStats,
  plays,
  unlocks,
  userProgress,
  xpEvents,
  type ChallengeRow,
  type UserProgressRow,
} from '../db/schema.js';
import { ApiError } from '../lib/errors.js';
import { newId } from '../lib/ids.js';
import { addDays, isoDay, zonedParts } from '../lib/time.js';
import { approvedFriendIds } from './access.js';
import {
  ARCADE_CATEGORIES,
  AVATAR_LOCKS,
  CHALLENGE_TEMPLATES,
  CHEST_POOL,
  DAILY_COUNT,
  ROAD,
  STICKER_LOCKS,
  SUBJECTS,
  UNLOCK_LEVEL,
  WALLPAPER_LOCKS,
  WEEKLY_COUNT,
  XP_RULES,
  leagueFor,
  levelForXp,
  masteryFor,
  rewardDef,
  starsFor,
  xpForPlay,
  type ChallengeMetric,
  type ChallengeTemplate,
  type RewardDef,
} from './progress-catalog.js';

export type PlayKind = 'arcade' | 'learn' | 'call' | 'party';
export interface PlayInput {
  clientId: string;
  kind: PlayKind;
  gameId: string;
  category?: string;
  score?: number;
  won?: boolean;
  durationSec: number;
  correct?: number;
  total?: number;
  playedAt?: string;
}

// ───────────────────────── time ─────────────────────────

/** Day and week (Monday) keys in APP_TZ, plus when they reset. */
export function periodKeys(d = new Date()) {
  const z = zonedParts(d);
  const week = isoDay(addDays(new Date(`${z.date}T00:00:00Z`), -z.weekday));
  const msToMidnight = (1440 - z.minutes) * 60_000 - d.getUTCSeconds() * 1000;
  const dayResetsAt = new Date(d.getTime() + msToMidnight);
  const weekResetsAt = new Date(dayResetsAt.getTime() + (6 - z.weekday) * 86_400_000);
  return { day: z.date, week, dayResetsAt: dayResetsAt.toISOString(), weekResetsAt: weekResetsAt.toISOString() };
}

const prevWeek = (week: string) => isoDay(addDays(new Date(`${week}T00:00:00Z`), -7));

// ───────────────────────── rows ─────────────────────────

export async function getProgress(db: DB, userId: string): Promise<UserProgressRow> {
  const [row] = await db.select().from(userProgress).where(eq(userProgress.userId, userId)).limit(1);
  if (row) return row;
  await db.insert(userProgress).values({ userId, leagueSettledWeek: periodKeys().week }).onConflictDoNothing();
  const [again] = await db.select().from(userProgress).where(eq(userProgress.userId, userId)).limit(1);
  return again!;
}

export async function progressMap(db: DB, userIds: string[]) {
  const map = new Map<string, UserProgressRow>();
  if (!userIds.length) return map;
  for (const r of await db.select().from(userProgress).where(inArray(userProgress.userId, userIds))) map.set(r.userId, r);
  return map;
}

// ───────────────────────── unlocks ─────────────────────────

/** Every cosmetic ref the kid owns: road rewards up to their level + chest unlocks. */
export async function unlockedRefs(db: DB, userId: string, level: number): Promise<Set<string>> {
  const set = new Set<string>();
  for (const [ref, l] of UNLOCK_LEVEL) if (l <= level) set.add(ref);
  for (const r of await db.select({ ref: unlocks.ref }).from(unlocks).where(eq(unlocks.userId, userId))) set.add(r.ref);
  return set;
}

const lockedError = (name: string, level: number) =>
  new ApiError(403, 'locked', `${name} se desbloquea en el nivel ${level} 🔒 ¡Sigue jugando para conseguirlo!`, { level });

/** Avatar options above the kid's level are refused, unless the avatar already had them (kept). */
export async function assertAvatarUnlocked(db: DB, userId: string, config: Record<string, unknown>, previous: Record<string, unknown> | null) {
  const p = await getProgress(db, userId);
  const styleOf = (c: Record<string, unknown> | null, slot: string) => {
    const v = c?.[slot];
    return typeof v === 'string' ? v : ((v as { style?: string } | undefined)?.style ?? null);
  };
  for (const lock of AVATAR_LOCKS) {
    if (lock.level <= p.level) continue;
    if (styleOf(config, lock.slot) !== lock.style) continue;
    if (styleOf(previous, lock.slot) === lock.style) continue;
    const owned = await unlockedRefs(db, userId, p.level);
    if (!owned.has(`avatar:${lock.slot}:${lock.style}`)) throw lockedError(lock.name, lock.level);
  }
}

export async function assertStickerUnlocked(db: DB, userId: string, stickerId: string) {
  const pack = stickerId.split(':')[0];
  const lock = STICKER_LOCKS.find((s) => s.pack === pack);
  if (!lock) return;
  const p = await getProgress(db, userId);
  if (p.level >= lock.level) return;
  throw lockedError(lock.name, lock.level);
}

export async function assertWallpaperUnlocked(db: DB, userId: string, wallpaper: { kind: string; value: string } | null) {
  if (!wallpaper || wallpaper.kind === 'photo') return;
  const lock = WALLPAPER_LOCKS.find((w) => w.id === wallpaper.value);
  if (!lock) return;
  const p = await getProgress(db, userId);
  if (p.level >= lock.level) return;
  throw lockedError(lock.name, lock.level);
}

// ───────────────────────── XP ─────────────────────────

export interface LevelInfo {
  level: number;
  xp: number;
  xpIntoLevel: number;
  xpForNext: number;
  maxLevel: number;
}
export interface XpResult {
  gained: number;
  before: LevelInfo;
  after: LevelInfo;
  levelUps: { level: number; rewards: RewardDef[] }[];
}

/** Adds XP (positive), recomputes the level, grants road chests and records the level-up achievement. */
export async function grantXp(db: DB, userId: string, source: 'play' | 'challenge' | 'chest' | 'chore' | 'homework' | 'league', refId: string | null, xp: number): Promise<XpResult> {
  const prev = await getProgress(db, userId);
  const before = levelForXp(prev.xp);
  if (xp <= 0) return { gained: 0, before, after: before, levelUps: [] };
  const { day, week } = periodKeys();
  // one-time rewards are guarded by a unique index: the request that loses the race grants nothing
  const added = await db.insert(xpEvents).values({ id: newId(), userId, source, refId, xp, day, week }).onConflictDoNothing().returning({ id: xpEvents.id });
  if (!added.length) return { gained: 0, before, after: before, levelUps: [] };
  const [row] = await db
    .update(userProgress)
    .set({ xp: sql`${userProgress.xp} + ${xp}`, updatedAt: new Date() })
    .where(eq(userProgress.userId, userId))
    .returning();
  const after = levelForXp(row!.xp);
  const levelUps: XpResult['levelUps'] = [];
  if (after.level > row!.level) {
    // only the request that moves `level` forward grants the road (guards concurrent reports)
    const moved = await db
      .update(userProgress)
      .set({ level: after.level })
      .where(and(eq(userProgress.userId, userId), eq(userProgress.level, row!.level)))
      .returning({ level: userProgress.level });
    if (moved.length) {
      for (let l = row!.level + 1; l <= after.level; l++) {
        const rewards = ROAD.get(l) ?? [];
        levelUps.push({ level: l, rewards });
        for (const r of rewards) if (r.ref === 'chest') await db.insert(chests).values({ id: newId(), userId, source: `level:${l}` });
      }
      await recordAchievement(db, userId, 'level_up', { level: after.level, rewards: levelUps.flatMap((u) => u.rewards.filter((r) => r.ref !== 'chest').map((r) => r.ref)) });
    }
  }
  await bumpChallenges(db, userId, [{ metric: 'xp', amount: xp }]);
  return { gained: xp, before, after, levelUps };
}

const mergeXp = (a: XpResult | null, b: XpResult): XpResult =>
  a ? { gained: a.gained + b.gained, before: a.before, after: b.after, levelUps: [...a.levelUps, ...b.levelUps] } : b;

/** Good behavior (chores approved by a parent, homework confirmed before playing). Server-side only. */
export async function awardBehaviorXp(db: DB, childId: string, kind: 'chore' | 'homework', refId: string | null) {
  const rule = XP_RULES.behavior[kind];
  const { day } = periodKeys();
  const [{ n }] = (await db
    .select({ n: sql<number>`count(*)` })
    .from(xpEvents)
    .where(and(eq(xpEvents.userId, childId), eq(xpEvents.day, day), eq(xpEvents.source, kind)))) as [{ n: number }];
  if (kind === 'chore') await bumpChallenges(db, childId, [{ metric: 'chore_approved', amount: 1 }]);
  if (Number(n) >= rule.perDay) return null;
  return grantXp(db, childId, kind, refId, rule.xp);
}

// ───────────────────────── plays ─────────────────────────

export interface PlayReport {
  results: { clientId: string; xp: number; capped: string | null; duplicate?: boolean }[];
  xp: XpResult;
  newBest: { kind: PlayKind; gameId: string; score: number }[];
  trophies: { kind: PlayKind; gameId: string; mastery: number }[];
  challengesCompleted: number;
}

const clampInt = (v: number | undefined, min: number, max: number) => (v === undefined || !Number.isFinite(v) ? undefined : Math.max(min, Math.min(max, Math.round(v))));

export async function reportPlays(db: DB, userId: string, input: PlayInput[]): Promise<PlayReport> {
  await getProgress(db, userId);
  await ensureChallenges(db, userId);
  const now = new Date();
  const { day } = periodKeys(now);
  const results: PlayReport['results'] = [];
  const newBest: PlayReport['newBest'] = [];
  const trophies: PlayReport['trophies'] = [];
  let xpTotal: XpResult | null = null;
  let completed = 0;

  // today's totals (server day), recomputed incrementally
  const [today] = (await db
    .select({ n: sql<number>`count(*)`, xp: sql<number>`coalesce(sum(${plays.xp}), 0)`, dur: sql<number>`coalesce(sum(${plays.durationSec}), 0)` })
    .from(plays)
    .where(and(eq(plays.userId, userId), eq(plays.day, day)))) as [{ n: number; xp: number; dur: number }];
  let dayCount = Number(today.n);
  let dayXp = Number(today.xp);
  let dayDur = Number(today.dur);

  for (const raw of input.slice(0, XP_RULES.maxPlaysPerReport)) {
    if (dayCount >= XP_RULES.maxPlaysPerDay) {
      results.push({ clientId: raw.clientId, xp: 0, capped: 'daily_plays' });
      continue;
    }
    const durationSec = clampInt(raw.durationSec, 0, XP_RULES.maxDurationSec)!;
    const total = clampInt(raw.total, 0, 200);
    const correct = total === undefined ? undefined : clampInt(raw.correct, 0, total);
    const score = clampInt(raw.score, -1_000_000, 10_000_000);
    const stars = raw.kind === 'learn' ? starsFor(correct, total) : 0;
    let playedAt = raw.playedAt ? new Date(raw.playedAt) : now;
    if (Number.isNaN(playedAt.getTime()) || playedAt.getTime() > now.getTime() + 5 * 60_000 || playedAt.getTime() < now.getTime() - 7 * 86_400_000) playedAt = now;

    // XP formula + anti-cheat caps
    let xp = xpForPlay({ kind: raw.kind, durationSec, won: raw.won, correct, total });
    let capped: string | null = null;
    if (durationSec < XP_RULES.minDurationSec) capped = 'too_short';
    if (xp > 0 && dayDur + durationSec > XP_RULES.dailyDurationBudget) {
      xp = 0;
      capped = 'budget';
    }
    if (xp > 0) {
      const hourAgo = new Date(now.getTime() - 3600_000);
      const [h] = (await db
        .select({ n: sql<number>`count(*)`, xp: sql<number>`coalesce(sum(${plays.xp}), 0)` })
        .from(plays)
        .where(and(eq(plays.userId, userId), eq(plays.kind, raw.kind), eq(plays.gameId, raw.gameId), gte(plays.createdAt, hourAgo), sql`${plays.xp} > 0`))) as [{ n: number; xp: number }];
      const room = XP_RULES.perGameHourXp - Number(h.xp);
      if (Number(h.n) >= XP_RULES.perGameHourPlays || room <= 0) {
        xp = 0;
        capped = 'game_hour';
      } else if (xp > room) {
        xp = room;
        capped = 'game_hour';
      }
    }
    if (xp > 0) {
      const room = XP_RULES.dailyPlayCap - dayXp;
      if (room <= 0) {
        xp = 0;
        capped = 'daily_cap';
      } else if (xp > room) {
        xp = room;
        capped = 'daily_cap';
      }
    }

    const inserted = await db
      .insert(plays)
      .values({
        id: newId(),
        userId,
        clientId: raw.clientId,
        kind: raw.kind,
        gameId: raw.gameId,
        category: raw.category ?? null,
        score: score ?? null,
        won: raw.won ?? null,
        durationSec,
        correct: correct ?? null,
        total: total ?? null,
        stars,
        xp,
        capped,
        day,
        playedAt,
      })
      .onConflictDoNothing()
      .returning({ id: plays.id });
    if (!inserted.length) {
      results.push({ clientId: raw.clientId, xp: 0, capped: null, duplicate: true });
      continue;
    }
    dayCount++;
    dayXp += xp;
    dayDur += durationSec;
    results.push({ clientId: raw.clientId, xp, capped });

    // per-game stats (only plays long enough count, so tapping "finish" doesn't farm trophies)
    if (capped !== 'too_short') {
      const key = { userId, kind: raw.kind, gameId: raw.gameId };
      const [prev] = await db.select().from(gameStats).where(and(eq(gameStats.userId, userId), eq(gameStats.kind, raw.kind), eq(gameStats.gameId, raw.gameId))).limit(1);
      const next = {
        plays: (prev?.plays ?? 0) + 1,
        wins: (prev?.wins ?? 0) + (raw.won ? 1 : 0),
        stars3: (prev?.stars3 ?? 0) + (stars === 3 ? 1 : 0),
      };
      const isBest = score !== undefined && (prev?.best === null || prev?.best === undefined || score > prev.best);
      const mastery = Math.max(prev?.mastery ?? 0, masteryFor(next));
      const values = { ...next, mastery, updatedAt: now, ...(isBest ? { best: score, bestAt: now } : {}) };
      await db.insert(gameStats).values({ ...key, ...values }).onConflictDoUpdate({ target: [gameStats.userId, gameStats.kind, gameStats.gameId], set: values });
      if (isBest && prev && prev.plays >= 2 && score! > 0) {
        newBest.push({ kind: raw.kind, gameId: raw.gameId, score: score! });
        await recordAchievement(db, userId, 'top_score', { kind: raw.kind, gameId: raw.gameId, score }, { dedupeDay: `${raw.kind}:${raw.gameId}` });
      }
      if (mastery > (prev?.mastery ?? 0)) {
        trophies.push({ kind: raw.kind, gameId: raw.gameId, mastery });
        if (mastery >= 2) await recordAchievement(db, userId, 'trophy', { kind: raw.kind, gameId: raw.gameId, mastery });
      }
      completed += await bumpChallenges(db, userId, playEvents({ ...raw, durationSec, correct, stars }));
    }
    if (xp > 0) xpTotal = mergeXp(xpTotal, await grantXp(db, userId, 'play', inserted[0]!.id, xp));
  }
  const p = await getProgress(db, userId);
  const info = levelForXp(p.xp);
  return { results, xp: xpTotal ?? { gained: 0, before: info, after: info, levelUps: [] }, newBest, trophies, challengesCompleted: completed };
}

// ───────────────────────── challenges ─────────────────────────

type ChallengeEvent = { metric: ChallengeMetric; amount: number; kind?: PlayKind; category?: string; gameKey?: string };

function playEvents(p: { kind: PlayKind; gameId: string; category?: string; won?: boolean; durationSec: number; correct?: number; stars: number }): ChallengeEvent[] {
  const base = { kind: p.kind, category: p.category };
  const ev: ChallengeEvent[] = [{ metric: 'plays', amount: 1, ...base }, { metric: 'distinct_games', amount: 1, ...base, gameKey: `${p.kind}:${p.gameId}` }];
  if (p.won) ev.push({ metric: 'wins', amount: 1, ...base });
  if (p.kind === 'learn') {
    if (p.correct) ev.push({ metric: 'correct', amount: p.correct, ...base });
    if (p.stars === 3) ev.push({ metric: 'stars3', amount: 1, ...base });
    if (p.durationSec >= 30) ev.push({ metric: 'learn_minutes', amount: Math.max(1, Math.round(p.durationSec / 60)), ...base });
  }
  return ev;
}

const templateById = new Map(CHALLENGE_TEMPLATES.map((t) => [t.id, t]));

function matches(t: ChallengeTemplate, c: ChallengeRow, e: ChallengeEvent) {
  if (t.metric !== e.metric) return false;
  if (t.kind) {
    if (t.kind === 'friends' ? e.kind !== 'call' && e.kind !== 'party' : e.kind !== t.kind) return false;
  }
  if (t.param && c.param && e.category !== c.param) return false;
  return true;
}

/** Applies events to the kid's active challenges. Returns how many got completed. */
export async function bumpChallenges(db: DB, userId: string, events: ChallengeEvent[]): Promise<number> {
  if (!events.length) return 0;
  const { day, week } = periodKeys();
  const active = await db
    .select()
    .from(challenges)
    .where(
      and(
        eq(challenges.userId, userId),
        isNull(challenges.completedAt),
        isNull(challenges.replacedAt),
        sql`((${challenges.period} = 'daily' and ${challenges.periodKey} = ${day}) or (${challenges.period} = 'weekly' and ${challenges.periodKey} = ${week}))`,
      ),
    );
  let done = 0;
  for (const c of active) {
    const t = templateById.get(c.templateId);
    if (!t) continue;
    let progress = c.progress;
    let seen = c.seen;
    for (const e of events) {
      if (!matches(t, c, e)) continue;
      if (t.metric === 'distinct_games') {
        if (!e.gameKey || seen.includes(e.gameKey)) continue;
        seen = [...seen, e.gameKey];
        progress++;
      } else progress += e.amount;
    }
    if (progress === c.progress) continue;
    progress = Math.min(progress, c.target);
    const complete = progress >= c.target;
    await db
      .update(challenges)
      .set({ progress, seen, ...(complete ? { completedAt: new Date() } : {}) })
      .where(eq(challenges.id, c.id));
    if (complete) done++;
  }
  return done;
}

function seededRandom(seed: string) {
  let h = 1779033703 ^ seed.length;
  for (let i = 0; i < seed.length; i++) {
    h = Math.imul(h ^ seed.charCodeAt(i), 3432918353);
    h = (h << 13) | (h >>> 19);
  }
  let a = h >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function buildChallenge(t: ChallengeTemplate, rnd: () => number) {
  const target = t.targets[Math.floor(rnd() * t.targets.length)]!;
  let param: string | null = null;
  if (t.param === 'arcadeCategory') {
    const keys = Object.keys(ARCADE_CATEGORIES);
    param = keys[Math.floor(rnd() * keys.length)]!;
  } else if (t.param === 'subject') {
    const keys = Object.keys(SUBJECTS);
    param = keys[Math.floor(rnd() * keys.length)]!;
  }
  // bigger targets give a bit more XP
  const xp = Math.round(t.xp * (1 + (t.targets.indexOf(target) * 0.15)));
  return { templateId: t.id, target, param, xp, chest: t.period === 'weekly' };
}

function pickTemplates(period: 'daily' | 'weekly', count: number, seed: string, exclude: string[] = []) {
  const rnd = seededRandom(seed);
  const pool = CHALLENGE_TEMPLATES.filter((t) => t.period === period && !exclude.includes(t.id));
  const chosen: ChallengeTemplate[] = [];
  while (chosen.length < count && pool.length) chosen.push(pool.splice(Math.floor(rnd() * pool.length), 1)[0]!);
  return chosen.map((t) => buildChallenge(t, rnd));
}

/** Creates today's 3 daily and this week's 5 weekly challenges if missing (deterministic per kid + period). */
export async function ensureChallenges(db: DB, userId: string) {
  const { day, week } = periodKeys();
  for (const [period, key, count] of [
    ['daily', day, DAILY_COUNT],
    ['weekly', week, WEEKLY_COUNT],
  ] as const) {
    const existing = await db
      .select({ slot: challenges.slot })
      .from(challenges)
      .where(and(eq(challenges.userId, userId), eq(challenges.period, period), eq(challenges.periodKey, key), gte(challenges.slot, 0)));
    if (existing.length >= count) continue;
    const picks = pickTemplates(period, count, `${userId}:${period}:${key}`);
    const have = new Set(existing.map((e) => e.slot));
    const rows = picks.map((p, slot) => ({ id: newId(), userId, period, periodKey: key, slot, ...p })).filter((r) => !have.has(r.slot));
    if (rows.length) await db.insert(challenges).values(rows).onConflictDoNothing();
  }
}

export async function activeChallenges(db: DB, userId: string) {
  await ensureChallenges(db, userId);
  const { day, week } = periodKeys();
  return db
    .select()
    .from(challenges)
    .where(
      and(
        eq(challenges.userId, userId),
        gte(challenges.slot, 0),
        sql`((${challenges.period} = 'daily' and ${challenges.periodKey} = ${day}) or (${challenges.period} = 'weekly' and ${challenges.periodKey} = ${week}))`,
      ),
    )
    .orderBy(challenges.period, challenges.slot);
}

export function challengeText(c: Pick<ChallengeRow, 'templateId' | 'target' | 'param'>) {
  const t = templateById.get(c.templateId);
  if (!t) return { text: 'Desafío', emoji: '⭐', metric: 'plays' as ChallengeMetric };
  const paramLabel = c.param ? (t.param === 'subject' ? (SUBJECTS[c.param] ?? c.param) : (ARCADE_CATEGORIES[c.param] ?? c.param)) : '';
  const text = t.text.replaceAll('{n}', String(c.target)).replaceAll('{s}', c.target > 1 ? 's' : '').replaceAll('{param}', paramLabel);
  return { text, emoji: t.emoji, metric: t.metric };
}

export async function rerollChallenge(db: DB, userId: string, id: string) {
  const p = await getProgress(db, userId);
  const { day, week } = periodKeys();
  const [c] = await db.select().from(challenges).where(and(eq(challenges.id, id), eq(challenges.userId, userId))).limit(1);
  const current = c && c.slot >= 0 && ((c.period === 'daily' && c.periodKey === day) || (c.period === 'weekly' && c.periodKey === week));
  if (!c || !current) throw new ApiError(404, 'not_found', 'Desafío no encontrado');
  if (c.completedAt) throw new ApiError(409, 'conflict', '¡Ese desafío ya está listo! Reclama tu premio 🎁');
  if (p.rerollDay === day) throw new ApiError(409, 'conflict', 'Ya cambiaste un desafío hoy. ¡Mañana puedes cambiar otro! 🔄');
  const siblings = await db
    .select({ templateId: challenges.templateId })
    .from(challenges)
    .where(and(eq(challenges.userId, userId), eq(challenges.period, c.period), eq(challenges.periodKey, c.periodKey)));
  const [pick] = pickTemplates(c.period, 1, `${userId}:${c.id}:reroll`, siblings.map((s) => s.templateId));
  if (!pick) throw new ApiError(409, 'conflict', 'No hay otro desafío disponible ahora');
  const marked = await db
    .update(userProgress)
    .set({ rerollDay: day })
    .where(and(eq(userProgress.userId, userId), sql`${userProgress.rerollDay} is distinct from ${day}`))
    .returning({ u: userProgress.userId });
  if (!marked.length) throw new ApiError(409, 'conflict', 'Ya cambiaste un desafío hoy. ¡Mañana puedes cambiar otro! 🔄');
  await db.update(challenges).set({ replacedAt: new Date(), slot: -1 - (Date.now() % 1_000_000_000) }).where(eq(challenges.id, c.id));
  const [row] = await db.insert(challenges).values({ id: newId(), userId, period: c.period, periodKey: c.periodKey, slot: c.slot, ...pick }).returning();
  return row!;
}

export async function claimChallenge(db: DB, userId: string, id: string) {
  const { day, week } = periodKeys();
  const [c] = await db.select().from(challenges).where(and(eq(challenges.id, id), eq(challenges.userId, userId))).limit(1);
  const current = c && c.slot >= 0 && ((c.period === 'daily' && c.periodKey === day) || (c.period === 'weekly' && c.periodKey === week));
  if (!c || !current) throw new ApiError(404, 'not_found', 'Desafío no encontrado');
  if (!c.completedAt) throw new ApiError(409, 'conflict', 'Todavía te falta un poquito 💪');
  const claimed = await db
    .update(challenges)
    .set({ claimedAt: new Date() })
    .where(and(eq(challenges.id, c.id), isNull(challenges.claimedAt)))
    .returning();
  if (!claimed.length) throw new ApiError(409, 'conflict', 'Ya reclamaste este premio');
  let chestId: string | null = null;
  if (c.chest) {
    chestId = newId();
    await db.insert(chests).values({ id: chestId, userId, source: `challenge:${c.templateId}` });
  }
  const xp = await grantXp(db, userId, 'challenge', c.id, c.xp);
  let sweep = false;
  if (c.period === 'daily') {
    const today = await db
      .select({ claimedAt: challenges.claimedAt })
      .from(challenges)
      .where(and(eq(challenges.userId, userId), eq(challenges.period, 'daily'), eq(challenges.periodKey, day), gte(challenges.slot, 0)));
    if (today.length >= DAILY_COUNT && today.every((r) => r.claimedAt)) {
      const p = await getProgress(db, userId);
      if (p.lastSweepDay !== day) {
        const yesterday = isoDay(addDays(new Date(`${day}T00:00:00Z`), -1));
        const streak = p.lastSweepDay === yesterday ? p.streak + 1 : 1;
        const moved = await db
          .update(userProgress)
          .set({ streak, lastSweepDay: day })
          .where(and(eq(userProgress.userId, userId), sql`${userProgress.lastSweepDay} is distinct from ${day}`))
          .returning();
        if (moved.length) {
          sweep = true;
          chestId = newId();
          await db.insert(chests).values({ id: chestId, userId, source: 'daily_sweep' });
          await recordAchievement(db, userId, 'challenge_streak', { streak });
          await bumpChallenges(db, userId, [{ metric: 'daily_sweep', amount: 1 }]);
        }
      }
    }
  }
  const [fresh] = await db.select().from(challenges).where(eq(challenges.id, c.id)).limit(1);
  return { challenge: fresh!, xp, chestId, sweep };
}

// ───────────────────────── chests ─────────────────────────

/** Opens a chest: a cosmetic from the chest pool the kid doesn't own yet (45%) or bonus XP. */
export async function openChest(db: DB, userId: string, id: string, rnd: () => number = Math.random) {
  const [chest] = await db.select().from(chests).where(and(eq(chests.id, id), eq(chests.userId, userId))).limit(1);
  if (!chest) throw new ApiError(404, 'not_found', 'Cofre no encontrado');
  if (chest.openedAt) throw new ApiError(409, 'conflict', 'Este cofre ya está abierto');
  const owned = new Set((await db.select({ ref: unlocks.ref }).from(unlocks).where(eq(unlocks.userId, userId))).map((r) => r.ref));
  const fresh = CHEST_POOL.filter((r) => !owned.has(r.ref));
  let ref: string | null = null;
  let xp = 0;
  if (fresh.length && rnd() < 0.45) ref = fresh[Math.floor(rnd() * fresh.length)]!.ref;
  else xp = [20, 25, 30, 40, 50, 60][Math.floor(rnd() * 6)]!;
  const opened = await db
    .update(chests)
    .set({ openedAt: new Date(), reward: { ref, xp } })
    .where(and(eq(chests.id, id), isNull(chests.openedAt)))
    .returning();
  if (!opened.length) throw new ApiError(409, 'conflict', 'Este cofre ya está abierto');
  if (ref) {
    await db.insert(unlocks).values({ userId, ref, source: `chest:${id}` }).onConflictDoNothing();
    await recordAchievement(db, userId, 'chest', { ref });
  }
  const result = xp ? await grantXp(db, userId, 'chest', id, xp) : null;
  return { chest: opened[0]!, reward: { ref, def: ref ? rewardDef(ref) : null, xp }, xp: result };
}

// ───────────────────────── achievements ─────────────────────────

export async function recordAchievement(db: DB, userId: string, kind: 'level_up' | 'trophy' | 'top_score' | 'challenge_streak' | 'skin' | 'league' | 'chest', data: Record<string, unknown>, opts: { dedupeDay?: string } = {}) {
  if (opts.dedupeDay) {
    const since = new Date(Date.now() - 20 * 3600_000);
    const [dup] = await db
      .select({ id: achievements.id })
      .from(achievements)
      .where(and(eq(achievements.userId, userId), eq(achievements.kind, kind), gte(achievements.createdAt, since), sql`${achievements.data}->>'gameId' = ${String(data.gameId ?? '')}`))
      .limit(1);
    if (dup) {
      await db.update(achievements).set({ data, createdAt: new Date() }).where(and(eq(achievements.id, dup.id), isNull(achievements.postId)));
      return dup.id;
    }
  }
  const id = newId();
  await db.insert(achievements).values({ id, userId, kind, data });
  return id;
}

// ───────────────────────── league ─────────────────────────

export async function weekXpMap(db: DB, userIds: string[], week: string) {
  const map = new Map<string, number>();
  if (!userIds.length) return map;
  const rows = await db
    .select({ userId: xpEvents.userId, xp: sql<number>`coalesce(sum(${xpEvents.xp}), 0)` })
    .from(xpEvents)
    .where(and(inArray(xpEvents.userId, userIds), eq(xpEvents.week, week)))
    .groupBy(xpEvents.userId);
  for (const r of rows) map.set(r.userId, Number(r.xp));
  return map;
}

/** Once per week (lazily): top 3 among friends last week earn a chest + achievement. */
export async function settleLeague(db: DB, userId: string) {
  const p = await getProgress(db, userId);
  const { week } = periodKeys();
  if (p.leagueSettledWeek === week) return null;
  const moved = await db
    .update(userProgress)
    .set({ leagueSettledWeek: week })
    .where(and(eq(userProgress.userId, userId), sql`${userProgress.leagueSettledWeek} is distinct from ${week}`))
    .returning();
  if (!moved.length || !p.leagueSettledWeek) return null;
  const last = prevWeek(week);
  const friends = await approvedFriendIds(db, userId);
  if (!friends.length) return null;
  const xp = await weekXpMap(db, [userId, ...friends], last);
  const mine = xp.get(userId) ?? 0;
  if (mine <= 0) return null;
  const rank = 1 + [...xp.entries()].filter(([id, v]) => id !== userId && v > mine).length;
  if (rank > 3) return null;
  await db.insert(chests).values({ id: newId(), userId, source: `league:${last}` });
  const league = leagueFor(mine);
  await recordAchievement(db, userId, 'league', { rank, league: league.id, leagueName: league.name, week: last });
  return { rank, league };
}

// ───────────────────────── summary ─────────────────────────

export async function progressSummary(db: DB, userId: string) {
  await settleLeague(db, userId);
  const p = await getProgress(db, userId);
  const info = levelForXp(p.xp);
  const { day, week } = periodKeys();
  const [todayRow] = (await db
    .select({ all: sql<number>`coalesce(sum(${xpEvents.xp}), 0)`, play: sql<number>`coalesce(sum(case when ${xpEvents.source} = 'play' then ${xpEvents.xp} else 0 end), 0)` })
    .from(xpEvents)
    .where(and(eq(xpEvents.userId, userId), eq(xpEvents.day, day)))) as [{ all: number; play: number }];
  const weekXp = (await weekXpMap(db, [userId], week)).get(userId) ?? 0;
  const [trophyRow] = (await db.select({ n: sql<number>`coalesce(sum(${gameStats.mastery}), 0)` }).from(gameStats).where(eq(gameStats.userId, userId))) as [{ n: number }];
  const chestRows = await db.select({ id: chests.id }).from(chests).where(and(eq(chests.userId, userId), isNull(chests.openedAt))).orderBy(desc(chests.createdAt)).limit(50);
  const owned = await unlockedRefs(db, userId, info.level);
  let nextReward: { level: number; rewards: RewardDef[] } | null = null;
  for (let l = info.level + 1; l <= 100; l++) {
    const r = (ROAD.get(l) ?? []).filter((x) => x.ref !== 'chest');
    if (r.length) {
      nextReward = { level: l, rewards: r };
      break;
    }
  }
  return {
    userId,
    ...info,
    todayXp: Number(todayRow.all),
    todayPlayXp: Number(todayRow.play),
    dailyPlayCap: XP_RULES.dailyPlayCap,
    weekXp,
    league: leagueFor(weekXp),
    title: p.title ? rewardDef(p.title) : null,
    frame: p.frame,
    badge: p.badge ? rewardDef(p.badge) : null,
    trophies: Number(trophyRow.n),
    streak: p.lastSweepDay && p.lastSweepDay >= isoDay(addDays(new Date(`${day}T00:00:00Z`), -1)) ? p.streak : 0,
    chestIds: chestRows.map((c) => c.id),
    unlocked: [...owned].sort(),
    nextReward,
    wallSharing: p.wallSharing,
  };
}
