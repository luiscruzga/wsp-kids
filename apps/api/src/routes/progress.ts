/**
 * Progress routes: levels/XP, reward road, trophies, challenges, chests, the friends wall,
 * leaderboards and "Retar" (dare cards). Kid-only except the parent views at the bottom.
 * Wall and leaderboards only ever show the kid, their approved friends (and, for parents, their own kids).
 */
import { Hono } from 'hono';
import { and, asc, count, desc, eq, gte, inArray, isNull, sql } from 'drizzle-orm';
import { z } from 'zod';
import type { DB } from '../db/client.js';
import { achievements, gameStats, messages, plays, roomMembers, rooms, userProgress, usageDays, wallPosts, wallReactions, xpEvents, type ChallengeRow, type UserRow, type WallPostRow } from '../db/schema.js';
import { ApiError, badRequest, conflict, disabled, forbidden, notFound } from '../lib/errors.js';
import { body, param, query } from '../lib/http.js';
import { newId } from '../lib/ids.js';
import { offsetOf, paged } from '../lib/pagination.js';
import { rateLimit } from '../lib/rate-limit.js';
import { addDays, isoDay } from '../lib/time.js';
import { approvedFriendIds, childIdsOf, requireChildOf, usersMap } from '../services/access.js';
import { assertFriendsOpen, assertRoomOpen } from '../services/blocks.js';
import { assertKidCanUse } from '../services/messages.js';
import {
  activeChallenges,
  challengeText,
  claimChallenge,
  getProgress,
  openChest,
  periodKeys,
  progressMap,
  progressSummary,
  reportPlays,
  rerollChallenge,
  unlockedRefs,
  weekXpMap,
} from '../services/progress.js';
import { COSMETIC_DEFS, ROAD, leagueFor, levelForXp, rewardDef, xpForLevel } from '../services/progress-catalog.js';
import { sendPush } from '../services/push.js';
import { toMessage, toUser } from '../services/serialize.js';
import type { AppEnv } from '../types.js';

const zKind = z.enum(['arcade', 'learn', 'call', 'party']);
const zGameId = z.string().regex(/^[a-z0-9:_-]{1,60}$/);
const zCategory = z.string().regex(/^[a-z0-9_-]{1,30}$/);

/** Fixed reactions: emojis and preset cheers (no free text ⇒ nothing to moderate). */
export const WALL_EMOJIS = ['👏', '🔥', '⭐', '😮', '💪', '🎉'] as const;
export const WALL_CHEERS: Record<string, string> = {
  genial: '¡Genial!',
  crack: '¡Eres crack!',
  vamos: '¡Vamos que se puede!',
  wow: '¡Wow, qué bacán!',
  reto: '¡Te voy a alcanzar! 😜',
  felicitaciones: '¡Felicitaciones! 🎊',
};
const zReaction = z.union([z.enum(WALL_EMOJIS), z.string().refine((s) => s in WALL_CHEERS, 'Reacción inválida')]);

function requireKid(user: UserRow) {
  if (user.role !== 'child') throw forbidden('Esto es solo para peques');
}

const LEVEL_PAGE = { page: z.coerce.number().int().min(1).max(100000).default(1), pageSize: z.coerce.number().int().min(1).max(50).default(20) };

// ───────────────────────── serializers ─────────────────────────

function toChallenge(c: ChallengeRow, resetsAt: string) {
  const t = challengeText(c);
  return {
    id: c.id,
    period: c.period,
    templateId: c.templateId,
    text: t.text,
    emoji: t.emoji,
    metric: t.metric,
    param: c.param,
    target: c.target,
    progress: c.progress,
    xp: c.xp,
    chest: c.chest,
    completed: Boolean(c.completedAt),
    claimed: Boolean(c.claimedAt),
    resetsAt,
  };
}

async function serializePosts(db: DB, rows: WallPostRow[], viewerId: string) {
  const authors = await usersMap(db, rows.map((r) => r.userId));
  const prog = await progressMap(db, [...authors.keys()]);
  const ids = rows.map((r) => r.id);
  const reactions = ids.length ? await db.select().from(wallReactions).where(inArray(wallReactions.postId, ids)) : [];
  return rows.map((r) => {
    const mine = reactions.filter((x) => x.postId === r.id);
    const counts = new Map<string, number>();
    for (const x of mine) counts.set(x.reaction, (counts.get(x.reaction) ?? 0) + 1);
    const author = authors.get(r.userId);
    const p = prog.get(r.userId);
    return {
      id: r.id,
      user: author ? toUser(author) : null,
      level: p?.level ?? 1,
      frame: p?.frame ?? null,
      kind: r.kind,
      data: r.data,
      reactions: [...counts.entries()].map(([reaction, n]) => ({ reaction, count: n, label: WALL_CHEERS[reaction] ?? null })),
      myReaction: mine.find((x) => x.userId === viewerId)?.reaction ?? null,
      mine: r.userId === viewerId,
      createdAt: r.createdAt.toISOString(),
    };
  });
}

/** Kids whose wall/progress the viewer may see: self + approved friends (kids); own kids (parents). */
async function visibleKidIds(db: DB, viewer: UserRow): Promise<string[]> {
  if (viewer.role === 'child') return [viewer.id, ...(await approvedFriendIds(db, viewer.id))];
  if (viewer.role === 'parent') return childIdsOf(db, viewer.id);
  return [];
}

// ───────────────────────── routes ─────────────────────────

export const progressRoutes = new Hono<AppEnv>();

const playSchema = z
  .object({
    clientId: z.string().regex(/^[\w-]{6,64}$/),
    kind: zKind,
    gameId: zGameId,
    category: zCategory.optional(),
    score: z.number().finite().optional(),
    won: z.boolean().optional(),
    durationSec: z.number().finite().min(0).max(86_400),
    correct: z.number().int().min(0).max(1000).optional(),
    total: z.number().int().min(0).max(1000).optional(),
    playedAt: z.string().datetime().optional(),
  })
  .strict();

progressRoutes.post('/progress/plays', rateLimit('progress-plays', 30, 60_000), async (c) => {
  const user = c.get('user');
  requireKid(user);
  const input = await body(c, z.object({ plays: z.array(playSchema).min(1).max(20) }).strict());
  return c.json(await reportPlays(c.get('db'), user.id, input.plays));
});

progressRoutes.get('/progress/me', async (c) => {
  const user = c.get('user');
  requireKid(user);
  return c.json(await progressSummary(c.get('db'), user.id));
});

/** The whole reward road (static, 99 levels) with what the kid has already unlocked. */
progressRoutes.get('/progress/road', async (c) => {
  const user = c.get('user');
  const p = user.role === 'child' ? await getProgress(c.get('db'), user.id) : null;
  const level = p ? levelForXp(p.xp).level : 1;
  const items = [...ROAD.entries()].sort((a, b) => a[0] - b[0]).map(([l, rewards]) => ({ level: l, xpRequired: xpForLevel(l), rewards, reached: l <= level }));
  return c.json({ items, level, cosmetics: [...COSMETIC_DEFS.values()] });
});

progressRoutes.patch('/progress/equip', async (c) => {
  const db = c.get('db');
  const user = c.get('user');
  requireKid(user);
  const zRef = (prefix: string) => z.string().regex(new RegExp(`^${prefix}:[a-z0-9-]{1,30}$`)).nullable().optional();
  const input = await body(c, z.object({ title: zRef('title'), frame: zRef('frame'), badge: zRef('badge') }).strict());
  const p = await getProgress(db, user.id);
  const owned = await unlockedRefs(db, user.id, levelForXp(p.xp).level);
  for (const ref of [input.title, input.frame, input.badge]) {
    if (!ref) continue;
    const def = rewardDef(ref);
    if (!def) throw badRequest('Premio inválido');
    if (!owned.has(ref)) throw new ApiError(403, 'locked', `Todavía no tienes "${def.name}" 🔒`);
  }
  await db.update(userProgress).set({ ...input, updatedAt: new Date() }).where(eq(userProgress.userId, user.id));
  return c.json(await progressSummary(db, user.id));
});

/** Small level info for names in chats/friends: self, approved friends, own kids. Other ids are omitted. */
progressRoutes.get('/progress/levels', async (c) => {
  const db = c.get('db');
  const user = c.get('user');
  const q = query(c, z.object({ ids: z.string().max(4000) }).strict());
  const wanted = [...new Set(q.ids.split(',').map((s) => s.trim()).filter(Boolean))].slice(0, 200);
  const visible = new Set(await visibleKidIds(db, user));
  const ids = wanted.filter((id) => visible.has(id));
  const map = await progressMap(db, ids);
  return c.json({ items: ids.map((id) => ({ userId: id, level: map.get(id)?.level ?? 1, frame: map.get(id)?.frame ?? null })) });
});

progressRoutes.get('/progress/trophies', async (c) => {
  const db = c.get('db');
  const user = c.get('user');
  requireKid(user);
  const q = query(c, z.object({ ...LEVEL_PAGE, kind: zKind.optional(), sort: z.enum(['mastery', 'plays', 'updatedAt']).default('mastery'), order: z.enum(['asc', 'desc']).default('desc') }).strict());
  const where = and(eq(gameStats.userId, user.id), q.kind ? eq(gameStats.kind, q.kind) : undefined);
  const [{ total }] = (await db.select({ total: count() }).from(gameStats).where(where)) as [{ total: number }];
  const col = q.sort === 'plays' ? gameStats.plays : q.sort === 'updatedAt' ? gameStats.updatedAt : gameStats.mastery;
  const rows = await db
    .select()
    .from(gameStats)
    .where(where)
    .orderBy(q.order === 'asc' ? asc(col) : desc(col), desc(gameStats.plays))
    .limit(q.pageSize)
    .offset(offsetOf(q.page, q.pageSize));
  return c.json(
    paged(
      rows.map((r) => ({ kind: r.kind, gameId: r.gameId, plays: r.plays, wins: r.wins, stars3: r.stars3, best: r.best, mastery: r.mastery, updatedAt: r.updatedAt.toISOString() })),
      Number(total),
      q.page,
      q.pageSize,
    ),
  );
});

// ── challenges ──

progressRoutes.get('/challenges', async (c) => {
  const db = c.get('db');
  const user = c.get('user');
  requireKid(user);
  const rows = await activeChallenges(db, user.id);
  const keys = periodKeys();
  const p = await getProgress(db, user.id);
  return c.json({
    daily: rows.filter((r) => r.period === 'daily').map((r) => toChallenge(r, keys.dayResetsAt)),
    weekly: rows.filter((r) => r.period === 'weekly').map((r) => toChallenge(r, keys.weekResetsAt)),
    canReroll: p.rerollDay !== keys.day,
    dayResetsAt: keys.dayResetsAt,
    weekResetsAt: keys.weekResetsAt,
    streak: p.streak,
  });
});

progressRoutes.post('/challenges/:id/reroll', async (c) => {
  const user = c.get('user');
  requireKid(user);
  const row = await rerollChallenge(c.get('db'), user.id, param(c, 'id'));
  const keys = periodKeys();
  return c.json(toChallenge(row, row.period === 'daily' ? keys.dayResetsAt : keys.weekResetsAt));
});

progressRoutes.post('/challenges/:id/claim', async (c) => {
  const user = c.get('user');
  requireKid(user);
  const r = await claimChallenge(c.get('db'), user.id, param(c, 'id'));
  const keys = periodKeys();
  return c.json({ challenge: toChallenge(r.challenge, r.challenge.period === 'daily' ? keys.dayResetsAt : keys.weekResetsAt), xp: r.xp, chestId: r.chestId, sweep: r.sweep });
});

progressRoutes.post('/chests/:id/open', rateLimit('chests', 30, 60_000), async (c) => {
  const user = c.get('user');
  requireKid(user);
  const r = await openChest(c.get('db'), user.id, param(c, 'id'));
  return c.json({ id: r.chest.id, reward: r.reward, xp: r.xp });
});

// ── achievements & wall ──

progressRoutes.get('/progress/achievements', async (c) => {
  const db = c.get('db');
  const user = c.get('user');
  requireKid(user);
  const q = query(c, z.object({ ...LEVEL_PAGE, shared: z.enum(['true', 'false']).optional() }).strict());
  const where = and(eq(achievements.userId, user.id), q.shared === 'false' ? isNull(achievements.postId) : q.shared === 'true' ? sql`${achievements.postId} is not null` : undefined);
  const [{ total }] = (await db.select({ total: count() }).from(achievements).where(where)) as [{ total: number }];
  const rows = await db.select().from(achievements).where(where).orderBy(desc(achievements.createdAt)).limit(q.pageSize).offset(offsetOf(q.page, q.pageSize));
  return c.json(paged(rows.map((a) => ({ id: a.id, kind: a.kind, data: a.data, postId: a.postId, createdAt: a.createdAt.toISOString() })), Number(total), q.page, q.pageSize));
});

progressRoutes.get('/wall', async (c) => {
  const db = c.get('db');
  const user = c.get('user');
  requireKid(user);
  const q = query(c, z.object({ ...LEVEL_PAGE, userId: z.string().max(64).optional() }).strict());
  let ids = await visibleKidIds(db, user);
  if (q.userId) {
    if (!ids.includes(q.userId)) throw notFound('Muro');
    ids = [q.userId];
  }
  // posts of kids whose parents turned the wall off are hidden from everyone but themselves
  const prog = await progressMap(db, ids);
  ids = ids.filter((id) => id === user.id || prog.get(id)?.wallSharing !== false);
  const where = inArray(wallPosts.userId, ids);
  const [{ total }] = (await db.select({ total: count() }).from(wallPosts).where(where)) as [{ total: number }];
  const rows = await db.select().from(wallPosts).where(where).orderBy(desc(wallPosts.createdAt), desc(wallPosts.id)).limit(q.pageSize).offset(offsetOf(q.page, q.pageSize));
  return c.json(paged(await serializePosts(db, rows, user.id), Number(total), q.page, q.pageSize));
});

progressRoutes.post('/wall', rateLimit('wall-post', 20, 60_000), async (c) => {
  const db = c.get('db');
  const user = c.get('user');
  requireKid(user);
  const input = await body(c, z.object({ achievementId: z.string().uuid() }).strict());
  const p = await getProgress(db, user.id);
  if (!p.wallSharing) throw disabled('Tus papás desactivaron el muro por ahora 🙂');
  const [a] = await db.select().from(achievements).where(and(eq(achievements.id, input.achievementId), eq(achievements.userId, user.id))).limit(1);
  if (!a) throw notFound('Logro');
  if (a.postId) throw conflict('¡Ya compartiste este logro!');
  const id = newId();
  const inserted = await db.insert(wallPosts).values({ id, userId: user.id, achievementId: a.id, kind: a.kind, data: a.data }).onConflictDoNothing().returning();
  if (!inserted.length) throw conflict('¡Ya compartiste este logro!');
  await db.update(achievements).set({ postId: id }).where(eq(achievements.id, a.id));
  return c.json((await serializePosts(db, inserted, user.id))[0], 201);
});

progressRoutes.delete('/wall/:id', async (c) => {
  const db = c.get('db');
  const user = c.get('user');
  const [post] = await db.select().from(wallPosts).where(eq(wallPosts.id, param(c, 'id'))).limit(1);
  if (!post || post.userId !== user.id) throw notFound('Publicación');
  await db.delete(wallPosts).where(eq(wallPosts.id, post.id));
  await db.update(achievements).set({ postId: null }).where(eq(achievements.id, post.achievementId));
  return c.json({ ok: true });
});

async function loadVisiblePost(db: DB, user: UserRow, id: string) {
  const [post] = await db.select().from(wallPosts).where(eq(wallPosts.id, id)).limit(1);
  if (!post || !(await visibleKidIds(db, user)).includes(post.userId)) throw notFound('Publicación');
  if (post.userId !== user.id && (await getProgress(db, post.userId)).wallSharing === false) throw notFound('Publicación');
  return post;
}

progressRoutes.put('/wall/:id/reaction', rateLimit('wall-react', 60, 60_000), async (c) => {
  const db = c.get('db');
  const user = c.get('user');
  requireKid(user);
  const post = await loadVisiblePost(db, user, param(c, 'id'));
  const input = await body(c, z.object({ reaction: zReaction }).strict());
  await db
    .insert(wallReactions)
    .values({ postId: post.id, userId: user.id, reaction: input.reaction })
    .onConflictDoUpdate({ target: [wallReactions.postId, wallReactions.userId], set: { reaction: input.reaction, createdAt: new Date() } });
  return c.json((await serializePosts(db, [post], user.id))[0]);
});

progressRoutes.delete('/wall/:id/reaction', async (c) => {
  const db = c.get('db');
  const user = c.get('user');
  requireKid(user);
  const post = await loadVisiblePost(db, user, param(c, 'id'));
  await db.delete(wallReactions).where(and(eq(wallReactions.postId, post.id), eq(wallReactions.userId, user.id)));
  return c.json((await serializePosts(db, [post], user.id))[0]);
});

// ── leaderboards ──

progressRoutes.get('/leaderboard', async (c) => {
  const db = c.get('db');
  const user = c.get('user');
  requireKid(user);
  const q = query(c, z.object({ ...LEVEL_PAGE, board: z.enum(['week', 'level', 'stars', 'game']).default('week'), kind: zKind.optional(), gameId: zGameId.optional() }).strict());
  if (q.board === 'game' && (!q.kind || !q.gameId)) throw badRequest('Elige un juego');
  const ids = [user.id, ...(await approvedFriendIds(db, user.id))];
  const keys = periodKeys();
  const values = new Map<string, number>();
  if (q.board === 'week') for (const [id, v] of await weekXpMap(db, ids, keys.week)) values.set(id, v);
  else if (q.board === 'level') for (const [id, p] of await progressMap(db, ids)) values.set(id, p.xp);
  else if (q.board === 'stars') {
    const rows = await db
      .select({ userId: plays.userId, n: sql<number>`coalesce(sum(${plays.stars}), 0)` })
      .from(plays)
      .where(and(inArray(plays.userId, ids), eq(plays.kind, 'learn'), gte(plays.day, keys.week)))
      .groupBy(plays.userId);
    for (const r of rows) values.set(r.userId, Number(r.n));
  } else {
    const rows = await db
      .select({ userId: gameStats.userId, best: gameStats.best })
      .from(gameStats)
      .where(and(inArray(gameStats.userId, ids), eq(gameStats.kind, q.kind!), eq(gameStats.gameId, q.gameId!)));
    for (const r of rows) if (r.best !== null) values.set(r.userId, r.best);
  }
  const prog = await progressMap(db, ids);
  const umap = await usersMap(db, ids);
  // game boards only list kids who played it; the others list everyone (0 if nothing yet)
  const list = ids
    .filter((id) => umap.has(id) && (q.board !== 'game' || values.has(id)))
    .map((id) => ({ id, value: values.get(id) ?? 0 }))
    .sort((a, b) => b.value - a.value || (umap.get(a.id)!.displayName < umap.get(b.id)!.displayName ? -1 : 1));
  let rank = 0;
  let prev: number | null = null;
  const ranked = list.map((e, i) => {
    if (e.value !== prev) rank = i + 1;
    prev = e.value;
    const p = prog.get(e.id);
    return {
      rank,
      user: toUser(umap.get(e.id)!),
      value: e.value,
      level: p ? levelForXp(p.xp).level : 1,
      frame: p?.frame ?? null,
      league: q.board === 'week' ? leagueFor(e.value) : null,
      me: e.id === user.id,
    };
  });
  const page = ranked.slice(offsetOf(q.page, q.pageSize), offsetOf(q.page, q.pageSize) + q.pageSize);
  return c.json({ ...paged(page, ranked.length, q.page, q.pageSize), board: q.board, week: keys.week, resetsAt: keys.weekResetsAt, myRank: ranked.find((r) => r.me)?.rank ?? null });
});

// ── dares ("Retar") ──

progressRoutes.post('/progress/dares', rateLimit('dares', 10, 60_000), async (c) => {
  const db = c.get('db');
  const user = c.get('user');
  requireKid(user);
  const input = await body(c, z.object({ friendId: z.string().max(64), kind: zKind, gameId: zGameId, score: z.number().int().optional(), clientId: z.string().max(64).optional() }).strict());
  if (!(await approvedFriendIds(db, user.id)).includes(input.friendId)) throw notFound('Amigo');
  const [stat] = await db
    .select()
    .from(gameStats)
    .where(and(eq(gameStats.userId, user.id), eq(gameStats.kind, input.kind), eq(gameStats.gameId, input.gameId)))
    .limit(1);
  if (!stat || stat.best === null) throw notFound('Puntaje');
  const score = input.score ?? stat.best;
  if (score > stat.best) throw badRequest('Solo puedes retar con un puntaje que ya conseguiste');
  await assertKidCanUse(db, user);
  await assertFriendsOpen(db, user, [input.friendId]);
  // direct room (created like POST /rooms does for 1 friend)
  const key = [user.id, input.friendId].sort().join(':');
  let [room] = await db.select().from(rooms).where(eq(rooms.directKey, key)).limit(1);
  if (!room) {
    const friend = (await usersMap(db, [input.friendId])).get(input.friendId);
    [room] = await db
      .insert(rooms)
      .values({ id: newId(), kind: 'direct', name: friend?.displayName ?? 'Chat', emoji: '💬', color: '#FF6B3D', createdBy: user.id, directKey: key })
      .onConflictDoNothing()
      .returning();
    if (!room) [room] = await db.select().from(rooms).where(eq(rooms.directKey, key)).limit(1);
  }
  await assertRoomOpen(db, user, room!);
  await db.insert(roomMembers).values([user.id, input.friendId].map((userId) => ({ roomId: room!.id, userId }))).onConflictDoNothing();
  const [msg] = await db
    .insert(messages)
    .values({
      id: newId(),
      roomId: room!.id,
      senderId: user.id,
      kind: 'challenge_card',
      body: `¡Te reto a superar ${score} puntos! 🏆`,
      meta: { dare: { kind: input.kind, gameId: input.gameId, score }, ...(input.clientId ? { clientId: input.clientId } : {}) },
    })
    .returning();
  await db.update(rooms).set({ updatedAt: msg!.createdAt }).where(eq(rooms.id, room!.id));
  await sendPush(db, [input.friendId], { title: `${user.displayName} te retó 🏆`, body: `¿Puedes superar ${score} puntos?`, data: { type: 'message', roomId: room!.id }, channelId: 'default' }).catch(() => {});
  return c.json({ message: toMessage(msg!, { origin: c.get('origin'), users: new Map([[user.id, user]]), games: new Map() }), roomId: room!.id }, 201);
});

// ───────────────────────── parents ─────────────────────────

export const parentProgressRoutes = new Hono<AppEnv>();

/** Child's level, XP vs. screen time per day, recent plays and the wall switch. */
parentProgressRoutes.get('/children/:id/progress', async (c) => {
  const db = c.get('db');
  const child = await requireChildOf(db, c.get('user'), param(c, 'id'));
  const q = query(c, z.object({ days: z.coerce.number().int().min(1).max(31).default(14) }).strict());
  const summary = await progressSummary(db, child.id);
  const today = periodKeys().day;
  const from = isoDay(addDays(new Date(`${today}T00:00:00Z`), -(q.days - 1)));
  const xpRows = await db
    .select({ day: xpEvents.day, xp: sql<number>`coalesce(sum(${xpEvents.xp}), 0)` })
    .from(xpEvents)
    .where(and(eq(xpEvents.userId, child.id), gte(xpEvents.day, from)))
    .groupBy(xpEvents.day);
  const playRows = await db
    .select({ day: plays.day, n: sql<number>`count(*)`, sec: sql<number>`coalesce(sum(${plays.durationSec}), 0)`, learnSec: sql<number>`coalesce(sum(case when ${plays.kind} = 'learn' then ${plays.durationSec} else 0 end), 0)` })
    .from(plays)
    .where(and(eq(plays.userId, child.id), gte(plays.day, from)))
    .groupBy(plays.day);
  const usage = await db.select().from(usageDays).where(and(eq(usageDays.childId, child.id), gte(usageDays.day, from)));
  const days = Array.from({ length: q.days }, (_, i) => {
    const date = isoDay(addDays(new Date(`${from}T00:00:00Z`), i));
    const p = playRows.find((r) => r.day === date);
    return {
      date,
      xp: Number(xpRows.find((r) => r.day === date)?.xp ?? 0),
      plays: Number(p?.n ?? 0),
      playMinutes: Math.round(Number(p?.sec ?? 0) / 60),
      learnMinutes: Math.round(Number(p?.learnSec ?? 0) / 60),
      screenMinutes: Math.round((usage.find((u) => u.day === date)?.seconds ?? 0) / 60),
    };
  });
  const recent = await db.select().from(plays).where(eq(plays.userId, child.id)).orderBy(desc(plays.createdAt)).limit(20);
  return c.json({
    summary,
    days,
    recentPlays: recent.map((p) => ({ kind: p.kind, gameId: p.gameId, score: p.score, won: p.won, durationSec: p.durationSec, correct: p.correct, total: p.total, xp: p.xp, capped: p.capped, at: p.createdAt.toISOString() })),
    wallSharing: summary.wallSharing,
  });
});

parentProgressRoutes.put('/children/:id/progress-settings', async (c) => {
  const db = c.get('db');
  const child = await requireChildOf(db, c.get('user'), param(c, 'id'));
  const input = await body(c, z.object({ wallSharing: z.boolean() }).strict());
  await getProgress(db, child.id);
  await db.update(userProgress).set({ wallSharing: input.wallSharing, updatedAt: new Date() }).where(eq(userProgress.userId, child.id));
  return c.json({ wallSharing: input.wallSharing });
});

/** The child's own wall posts (with reactions), newest first. */
parentProgressRoutes.get('/children/:id/wall', async (c) => {
  const db = c.get('db');
  const user = c.get('user');
  const child = await requireChildOf(db, user, param(c, 'id'));
  const q = query(c, z.object({ ...LEVEL_PAGE }).strict());
  const where = eq(wallPosts.userId, child.id);
  const [{ total }] = (await db.select({ total: count() }).from(wallPosts).where(where)) as [{ total: number }];
  const rows = await db.select().from(wallPosts).where(where).orderBy(desc(wallPosts.createdAt)).limit(q.pageSize).offset(offsetOf(q.page, q.pageSize));
  return c.json(paged(await serializePosts(db, rows, user.id), Number(total), q.page, q.pageSize));
});
