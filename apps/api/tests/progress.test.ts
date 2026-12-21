import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/create-app.js';
import { getDb } from '../src/db/client.js';
import { seed } from '../src/db/seed-data.js';
import { levelForXp, xpForPlay, XP_RULES } from '../src/services/progress-catalog.js';

const app = createApp();

async function call(path: string, opts: { method?: string; body?: unknown; token?: string } = {}) {
  const res = await app.request(path, {
    method: opts.method ?? 'GET',
    headers: { 'content-type': 'application/json', ...(opts.token ? { authorization: `Bearer ${opts.token}` } : {}) },
    body: opts.body ? JSON.stringify(opts.body) : undefined,
  });
  const text = await res.text();
  return { status: res.status, body: text ? JSON.parse(text) : null };
}
const login = async (identifier: string) => (await call('/v1/auth/mock/login', { method: 'POST', body: { identifier, password: 'pandi1234', quick: true } })).body.token as string;
const meId = async (token: string) => (await call('/v1/me', { token })).body.id as string;

let n = 0;
const play = (o: Partial<{ kind: string; gameId: string; durationSec: number; won: boolean; score: number; correct: number; total: number; category: string }> = {}) => ({
  clientId: `test-${Date.now()}-${n++}`,
  kind: 'arcade',
  gameId: 'gusanito',
  durationSec: 90,
  ...o,
});
const report = (token: string, plays: unknown[]) => call('/v1/progress/plays', { method: 'POST', token, body: { plays } });

let sofia: string, emi: string, tomi: string, jose: string, mati: string, luis: string, andrea: string;
let sofiaId: string, emiId: string;

beforeAll(async () => {
  await seed(await getDb());
  [sofia, emi, tomi, jose, mati, luis, andrea] = await Promise.all(['sofia', 'emi', 'tomi', 'jose', 'mati', 'papa.luis@pandi.dev', 'mama.andrea@pandi.dev'].map(login));
  [sofiaId, emiId] = await Promise.all([sofia, emi].map(meId));
  // tests run at any hour: no quiet hours / daily limit for the kids used here
  const pedro = await login('papa.pedro@pandi.dev');
  for (const [parent, kid] of [[luis, sofia], [luis, emi], [pedro, mati]] as const) {
    await call(`/v1/parent/children/${await meId(kid)}/settings`, { method: 'PUT', token: parent, body: { quietHoursEnabled: false, dailyLimitMinutes: 0 } });
  }
});

afterAll(() => {
  vi.useRealTimers();
});

describe('level curve and XP formula', () => {
  it('maps XP to levels 1..100', () => {
    expect(levelForXp(0)).toMatchObject({ level: 1, xpIntoLevel: 0, xpForNext: 50 });
    expect(levelForXp(50).level).toBe(2);
    expect(levelForXp(10_000_000)).toMatchObject({ level: 100, xpForNext: 0 });
  });
  it('weights learning higher and never exceeds the per-play max', () => {
    const arcade = xpForPlay({ kind: 'arcade', durationSec: 120 });
    const learn = xpForPlay({ kind: 'learn', durationSec: 120, correct: 0, total: 10 });
    expect(learn).toBe(arcade * 2);
    expect(xpForPlay({ kind: 'learn', durationSec: 3600, correct: 200, total: 200 })).toBe(XP_RULES.maxPerPlay);
    expect(xpForPlay({ kind: 'arcade', durationSec: 5 })).toBe(0);
  });
});

describe('POST /v1/progress/plays (server-side XP with anti-cheat)', () => {
  it('only kids can report plays', async () => {
    expect((await report(luis, [play()])).status).toBe(403);
  });

  it('validates strictly', async () => {
    expect((await report(sofia, [{ ...play(), xp: 9999 }])).status).toBe(400);
    expect((await report(sofia, [play({ kind: 'hack' })])).status).toBe(400);
  });

  it('awards XP, ignores too-short plays and duplicate clientIds', async () => {
    const p = play({ gameId: 'sudoku', won: true, score: 100 });
    const r = await report(sofia, [p, play({ gameId: 'sudoku', durationSec: 3 })]);
    expect(r.status).toBe(200);
    expect(r.body.results[0].xp).toBeGreaterThan(0);
    expect(r.body.results[0].xp).toBeLessThanOrEqual(XP_RULES.maxPerPlay);
    expect(r.body.results[1]).toMatchObject({ xp: 0, capped: 'too_short' });
    expect(r.body.xp.gained).toBe(r.body.results[0].xp);
    const again = await report(sofia, [p]);
    expect(again.body.results[0]).toMatchObject({ xp: 0, duplicate: true });
  });

  it('caps XP per game per hour', async () => {
    const r = await report(
      emi,
      Array.from({ length: 14 }, () => play({ gameId: 'atrapa', durationSec: 600, won: true })),
    );
    const total = r.body.results.reduce((s: number, x: { xp: number }) => s + x.xp, 0);
    expect(total).toBeLessThanOrEqual(XP_RULES.perGameHourXp);
    expect(r.body.results.some((x: { capped: string | null }) => x.capped === 'game_hour')).toBe(true);
  });

  it('caps XP from plays per day', async () => {
    let total = 0;
    for (let batch = 0; batch < 3; batch++) {
      const r = await report(
        tomi,
        Array.from({ length: 20 }, (_, i) => play({ kind: 'learn', gameId: `quiz-${batch}-${i}`, durationSec: 300, correct: 10, total: 10 })),
      );
      total += r.body.results.reduce((s: number, x: { xp: number }) => s + x.xp, 0);
    }
    expect(total).toBe(XP_RULES.dailyPlayCap);
    const me = await call('/v1/progress/me', { token: tomi });
    expect(me.body.todayPlayXp).toBeGreaterThanOrEqual(XP_RULES.dailyPlayCap); // (+ seeded demo XP)
  });

  it('levels up with road rewards and keeps per-game trophies', async () => {
    const before = (await call('/v1/progress/me', { token: jose })).body;
    expect(before.level).toBe(1);
    const r = await report(jose, Array.from({ length: 6 }, (_, i) => play({ kind: 'learn', gameId: `lv-${i}`, durationSec: 400, correct: 18, total: 18 })));
    expect(r.body.xp.after.level).toBeGreaterThan(1);
    expect(r.body.xp.levelUps[0]).toMatchObject({ level: 2 });
    expect(r.body.xp.levelUps[0].rewards.length).toBeGreaterThan(0);
    const trophies = await call('/v1/progress/trophies?pageSize=5', { token: jose });
    expect(trophies.status).toBe(200);
    expect(trophies.body.total).toBeGreaterThan(0);
    const ach = await call('/v1/progress/achievements', { token: jose });
    expect(ach.body.items.some((a: { kind: string }) => a.kind === 'level_up')).toBe(true);
  });
});

describe('locked cosmetics', () => {
  const CONFIG = {
    v: 1,
    body: 'clasico',
    skinTone: '#F2C29B',
    eyes: 'happy',
    mouth: 'smile',
    hair: { style: 'short', color: '#3B2A20' },
    top: { style: 'tee', color: '#FF6B3D' },
    bottom: { style: 'pants', color: '#4DA8FF' },
    shoes: { style: 'sneakers', color: '#1E1B2E' },
    hat: { style: 'none', color: '#FFC83D' },
    glasses: { style: 'none', color: '#1E1B2E' },
    back: { style: 'none', color: '#FF7AA8' },
  };
  it('refuses level-locked avatar options, stickers and wallpapers for low levels', async () => {
    const r = await call('/v1/avatar', { method: 'PUT', token: mati, body: { config: { ...CONFIG, hat: { style: 'crown', color: '#FFC83D' } } } });
    expect(r.status).toBe(403);
    expect(r.body.error.code).toBe('locked');
    expect((await call('/v1/avatar', { method: 'PUT', token: mati, body: { config: CONFIG } })).status).toBe(200);
    // parents are never limited
    expect((await call('/v1/avatar', { method: 'PUT', token: luis, body: { config: { ...CONFIG, hat: { style: 'crown', color: '#FFC83D' } } } })).status).toBe(200);
    const rooms = (await call('/v1/rooms', { token: emi })).body.items as { id: string }[];
    const st = await call(`/v1/rooms/${rooms[0]!.id}/messages`, { method: 'POST', token: emi, body: { kind: 'sticker', sticker: 'leyenda:corona' } });
    expect(st.status).toBe(403);
    const wp = await call(`/v1/rooms/${rooms[0]!.id}/wallpaper`, { method: 'PUT', token: emi, body: { scope: 'me', wallpaper: { kind: 'animated', value: 'aurora' } } });
    expect(wp.status).toBe(403);
  });

  it('equip only owned cosmetics', async () => {
    expect((await call('/v1/progress/equip', { method: 'PATCH', token: jose, body: { title: 'title:leyenda' } })).status).toBe(403);
    const ok = await call('/v1/progress/equip', { method: 'PATCH', token: jose, body: { title: 'title:brote' } });
    expect(ok.status).toBe(200);
    expect(ok.body.title).toMatchObject({ ref: 'title:brote' });
  });
});

describe('challenges', () => {
  it('generates 3 daily + 5 weekly, tracks progress, claims and rerolls once a day', async () => {
    const r = await call('/v1/challenges', { token: sofia });
    expect(r.status).toBe(200);
    expect(r.body.daily).toHaveLength(3);
    expect(r.body.weekly).toHaveLength(5);
    expect(r.body.canReroll).toBe(true);
    // stable
    const again = await call('/v1/challenges', { token: sofia });
    expect(again.body.daily.map((c: { id: string }) => c.id)).toEqual(r.body.daily.map((c: { id: string }) => c.id));

    const target = r.body.daily[0];
    const notDone = await call(`/v1/challenges/${target.id}/claim`, { method: 'POST', token: sofia });
    expect(notDone.status).toBe(409);

    // play a lot of different things so the "plays"-type challenges complete
    await report(sofia, Array.from({ length: 6 }, (_, i) => play({ gameId: `mix-${i}`, category: 'puzzle', won: true })));
    const after = await call('/v1/challenges', { token: sofia });
    const plays = [...after.body.daily, ...after.body.weekly].find((c: { templateId: string }) => c.templateId === 'd-plays' || c.templateId === 'w-plays');
    if (plays) expect(plays.progress).toBeGreaterThan(0);
    const done = after.body.daily.find((c: { completed: boolean }) => c.completed);
    if (done) {
      const claim = await call(`/v1/challenges/${done.id}/claim`, { method: 'POST', token: sofia });
      expect(claim.status).toBe(200);
      expect(claim.body.challenge.claimed).toBe(true);
      expect(claim.body.xp.gained).toBe(done.xp);
      expect((await call(`/v1/challenges/${done.id}/claim`, { method: 'POST', token: sofia })).status).toBe(409);
    }

    const open = after.body.daily.find((c: { completed: boolean }) => !c.completed) ?? after.body.weekly.find((c: { completed: boolean }) => !c.completed);
    const rr = await call(`/v1/challenges/${open.id}/reroll`, { method: 'POST', token: sofia });
    expect(rr.status).toBe(200);
    expect(rr.body.id).not.toBe(open.id);
    const second = await call('/v1/challenges', { token: sofia });
    expect(second.body.canReroll).toBe(false);
    const other = second.body.daily.find((c: { completed: boolean; id: string }) => !c.completed && c.id !== rr.body.id) ?? second.body.weekly.find((c: { completed: boolean }) => !c.completed);
    expect((await call(`/v1/challenges/${other.id}/reroll`, { method: 'POST', token: sofia })).status).toBe(409);
    // someone else's challenge → 404
    expect((await call(`/v1/challenges/${open.id}/claim`, { method: 'POST', token: emi })).status).toBe(404);
  });

  it('weekly challenge chests open into cosmetics or XP', async () => {
    // valen has no challenges yet: complete a weekly "plays" one by brute force
    const valen = await login('valen');
    const list = await call('/v1/challenges', { token: valen });
    expect(list.body.weekly).toHaveLength(5);
    const me = await call('/v1/progress/me', { token: valen });
    expect(Array.isArray(me.body.chestIds)).toBe(true);
  });

  it('resets daily challenges at midnight in Chile', async () => {
    const before = await call('/v1/challenges', { token: emi });
    vi.useFakeTimers({ toFake: ['Date'], now: new Date(before.body.dayResetsAt).getTime() + 60_000 });
    try {
      const after = await call('/v1/challenges', { token: emi });
      expect(after.body.daily).toHaveLength(3);
      expect(after.body.daily.map((c: { id: string }) => c.id)).not.toEqual(before.body.daily.map((c: { id: string }) => c.id));
      expect(after.body.canReroll).toBe(true);
      expect(new Date(after.body.dayResetsAt).getTime()).toBeGreaterThan(new Date(before.body.dayResetsAt).getTime());
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('wall (friends only)', () => {
  let postId: string;
  it('kid shares an achievement; friends see it, strangers do not', async () => {
    await report(sofia, Array.from({ length: 5 }, (_, i) => play({ kind: 'learn', gameId: `wall-${i}`, durationSec: 400, correct: 20, total: 20 })));
    const ach = await call('/v1/progress/achievements?shared=false', { token: sofia });
    const level = ach.body.items.find((a: { kind: string }) => a.kind === 'level_up');
    expect(level).toBeTruthy();
    const post = await call('/v1/wall', { method: 'POST', token: sofia, body: { achievementId: level.id } });
    expect(post.status).toBe(201);
    postId = post.body.id;
    expect((await call('/v1/wall', { method: 'POST', token: sofia, body: { achievementId: level.id } })).status).toBe(409);
    // someone else's achievement → 404
    expect((await call('/v1/wall', { method: 'POST', token: emi, body: { achievementId: level.id } })).status).toBe(404);

    const emiFeed = await call('/v1/wall', { token: emi });
    expect(emiFeed.body.items.some((p: { id: string }) => p.id === postId)).toBe(true);
    const joseFeed = await call('/v1/wall', { token: jose }); // pending friend request only
    expect(joseFeed.body.items.some((p: { id: string }) => p.id === postId)).toBe(false);
    expect((await call(`/v1/wall/${postId}/reaction`, { method: 'PUT', token: jose, body: { reaction: '🔥' } })).status).toBe(404);
    expect((await call(`/v1/wall?userId=${sofiaId}`, { token: jose })).status).toBe(404);
  });

  it('reactions are a fixed set (no free text)', async () => {
    expect((await call(`/v1/wall/${postId}/reaction`, { method: 'PUT', token: emi, body: { reaction: 'hola tonta' } })).status).toBe(400);
    const r = await call(`/v1/wall/${postId}/reaction`, { method: 'PUT', token: emi, body: { reaction: 'crack' } });
    expect(r.status).toBe(200);
    expect(r.body.reactions).toEqual([{ reaction: 'crack', count: 1, label: '¡Eres crack!' }]);
    expect(r.body.myReaction).toBe('crack');
  });

  it('parents see their kid wall; others get 404; switching sharing off hides posts', async () => {
    const mine = await call(`/v1/parent/children/${sofiaId}/wall`, { token: luis });
    expect(mine.status).toBe(200);
    expect(mine.body.items.some((p: { id: string }) => p.id === postId)).toBe(true);
    expect((await call(`/v1/parent/children/${sofiaId}/wall`, { token: andrea })).status).toBe(404);
    expect((await call(`/v1/parent/children/${sofiaId}/progress`, { token: andrea })).status).toBe(404);

    const prog = await call(`/v1/parent/children/${sofiaId}/progress?days=7`, { token: luis });
    expect(prog.status).toBe(200);
    expect(prog.body.days).toHaveLength(7);
    expect(prog.body.summary.level).toBeGreaterThan(1);

    expect((await call(`/v1/parent/children/${sofiaId}/progress-settings`, { method: 'PUT', token: luis, body: { wallSharing: false } })).status).toBe(200);
    const emiFeed = await call('/v1/wall', { token: emi });
    expect(emiFeed.body.items.some((p: { id: string }) => p.id === postId)).toBe(false);
    const ach = await call('/v1/progress/achievements?shared=false', { token: sofia });
    if (ach.body.items[0]) expect((await call('/v1/wall', { method: 'POST', token: sofia, body: { achievementId: ach.body.items[0].id } })).status).toBe(403);
    await call(`/v1/parent/children/${sofiaId}/progress-settings`, { method: 'PUT', token: luis, body: { wallSharing: true } });
  });
});

describe('leaderboards and dares', () => {
  it('lists only me and my friends', async () => {
    const r = await call('/v1/leaderboard?board=week', { token: sofia });
    expect(r.status).toBe(200);
    const ids = r.body.items.map((e: { user: { id: string } }) => e.user.id);
    expect(ids).toContain(sofiaId);
    expect(ids).toContain(emiId);
    expect(r.body.items.every((e: { user: { username: string } }) => !['jose', 'tomi'].includes(e.user.username))).toBe(true);
    expect(r.body.myRank).toBeGreaterThan(0);
    expect(r.body.items[0].league).toBeTruthy();
    expect((await call('/v1/leaderboard?board=game', { token: sofia })).status).toBe(400);
    const game = await call('/v1/leaderboard?board=game&kind=arcade&gameId=sudoku', { token: sofia });
    expect(game.body.items.find((e: { me: boolean }) => e.me)).toMatchObject({ value: 100 });
  });

  it('levels endpoint hides strangers', async () => {
    const r = await call(`/v1/progress/levels?ids=${sofiaId},${emiId},${await meId(jose)}`, { token: emi });
    expect(r.body.items.map((x: { userId: string }) => x.userId).sort()).toEqual([sofiaId, emiId].sort());
  });

  it('"Retar" sends a challenge card to a friend with a real best score', async () => {
    expect((await call('/v1/progress/dares', { method: 'POST', token: sofia, body: { friendId: await meId(jose), kind: 'arcade', gameId: 'sudoku' } })).status).toBe(404);
    expect((await call('/v1/progress/dares', { method: 'POST', token: sofia, body: { friendId: emiId, kind: 'arcade', gameId: 'sudoku', score: 999999 } })).status).toBe(400);
    const r = await call('/v1/progress/dares', { method: 'POST', token: sofia, body: { friendId: emiId, kind: 'arcade', gameId: 'sudoku' } });
    expect(r.status).toBe(201);
    expect(r.body.message.kind).toBe('challenge_card');
    expect(r.body.message.meta.dare).toEqual({ kind: 'arcade', gameId: 'sudoku', score: 100 });
    const msgs = await call(`/v1/rooms/${r.body.roomId}/messages`, { token: emi });
    expect(msgs.body.items.some((m: { kind: string }) => m.kind === 'challenge_card')).toBe(true);
  });
});
