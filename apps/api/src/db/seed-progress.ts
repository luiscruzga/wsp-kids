/** Demo progress (levels, weekly XP, trophies and a few wall posts) for some friends of Sofía. Idempotent. */
import { eq, inArray } from 'drizzle-orm';
import { newId } from '../lib/ids.js';
import { periodKeys } from '../services/progress.js';
import { levelForXp } from '../services/progress-catalog.js';
import type { DB } from './client.js';
import { achievements, gameStats, userProgress, users, wallPosts, wallReactions, xpEvents } from './schema.js';

export async function seedProgressDemo(db: DB) {
  const kids = await db.select().from(users).where(inArray(users.username, ['mati', 'valen', 'tomi']));
  if (kids.length < 3) return;
  const [done] = await db.select({ u: userProgress.userId }).from(userProgress).where(eq(userProgress.userId, kids[0]!.id)).limit(1);
  if (done) return;
  const by = (u: string) => kids.find((k) => k.username === u)!;
  const { day, week } = periodKeys();
  const plan = [
    { kid: by('mati'), xp: 3400, week: 420, frame: 'frame:sol', title: 'title:rayo', games: [['arcade', 'gusanito', 310, 14, 6], ['arcade', 'rompebloques', 5200, 11, 4]] },
    { kid: by('valen'), xp: 5200, week: 610, frame: 'frame:chicle', title: 'title:cerebrito', games: [['learn', 'trivia', 980, 18, 9], ['arcade', 'sudoku', 1200, 12, 7]] },
    { kid: by('tomi'), xp: 1300, week: 150, frame: null, title: 'title:brote', games: [['arcade', 'gusanito', 180, 4, 1]] },
  ] as const;
  for (const p of plan) {
    const info = levelForXp(p.xp);
    await db.insert(userProgress).values({ userId: p.kid.id, xp: p.xp, level: info.level, frame: p.frame, title: p.title, leagueSettledWeek: week }).onConflictDoNothing();
    await db.insert(xpEvents).values([
      { id: newId(), userId: p.kid.id, source: 'play', xp: p.xp - p.week, day: '2026-01-01', week: '2025-12-29' },
      { id: newId(), userId: p.kid.id, source: 'play', xp: p.week, day, week },
    ]);
    for (const [kind, gameId, best, plays, wins] of p.games) {
      await db
        .insert(gameStats)
        .values({ userId: p.kid.id, kind, gameId, plays, wins, best, bestAt: new Date(), mastery: plays >= 10 && wins >= 3 ? 2 : 1 })
        .onConflictDoNothing();
    }
    const achId = newId();
    const postId = newId();
    await db.insert(achievements).values({ id: achId, userId: p.kid.id, kind: 'level_up', data: { level: info.level, rewards: [] }, postId });
    await db.insert(wallPosts).values({ id: postId, userId: p.kid.id, achievementId: achId, kind: 'level_up', data: { level: info.level, rewards: [] }, createdAt: new Date(Date.now() - 3 * 3600_000) });
    const [g] = p.games;
    const ach2 = newId();
    const post2 = newId();
    await db.insert(achievements).values({ id: ach2, userId: p.kid.id, kind: 'top_score', data: { kind: g[0], gameId: g[1], score: g[2] }, postId: post2 });
    await db.insert(wallPosts).values({ id: post2, userId: p.kid.id, achievementId: ach2, kind: 'top_score', data: { kind: g[0], gameId: g[1], score: g[2] }, createdAt: new Date(Date.now() - 26 * 3600_000) });
    // reactions only from approved friends (mati–tomi, valen–tomi)
    const fans = p.kid.username === 'tomi' ? [by('mati'), by('valen')] : [by('tomi')];
    await db.insert(wallReactions).values(fans.map((f, i) => ({ postId, userId: f.id, reaction: i ? 'crack' : '🔥' })));
  }
}
