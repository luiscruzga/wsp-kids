/**
 * Progress tracking (XP, levels, challenges).
 *
 *   trackPlay({ kind: 'arcade', gameId: 'gusanito', score: 120, won: true, durationSec: 95 })
 *
 * Call it once when a game ends. It never throws and never blocks: the play is queued in `prefs`
 * (works offline), then sent to `POST /v1/progress/plays` in batches. The server decides the XP
 * (with anti-cheat limits). `<ProgressHost />` (mounted in the app layout) listens to the results
 * to refresh queries and show the level-up celebration.
 */
import { useQuery } from '@tanstack/react-query';

import { post, get } from '@/lib/api';
import type { PlayInput, PlayReport, ProgressSummary, XpResult } from '@/lib/api-types';
import { prefs } from '@/lib/storage';
import { useMe } from '@/hooks/queries';

export type PlayKind = 'arcade' | 'learn' | 'call' | 'party';

export interface TrackPlayInput {
  kind: PlayKind;
  gameId: string;
  score?: number;
  won?: boolean;
  durationSec: number;
  correct?: number;
  total?: number;
  /** Optional: arcade category (puzzle, cartas…) or learn subject (matematicas, ingles…). Used by challenges. */
  category?: string;
}

const QUEUE_KEY = 'progress:queue';
const MAX_QUEUE = 300;
const BATCH = 20;

export const progressKeys = {
  all: ['progress'] as const,
  me: ['progress', 'me'] as const,
  road: ['progress', 'road'] as const,
  challenges: ['progress', 'challenges'] as const,
  trophies: (page: number) => ['progress', 'trophies', page] as const,
  achievements: (shared: string, page: number) => ['progress', 'achievements', shared, page] as const,
  wall: (userId: string, page: number) => ['progress', 'wall', userId, page] as const,
  board: (board: string, gameKey: string, page: number) => ['progress', 'board', board, gameKey, page] as const,
  levels: (ids: string) => ['progress', 'levels', ids] as const,
};

// ───────────────────────── events ─────────────────────────

export type ProgressEvent = { type: 'report'; report: PlayReport } | { type: 'xp'; xp: XpResult };
const listeners = new Set<(e: ProgressEvent) => void>();

export function onProgress(fn: (e: ProgressEvent) => void) {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}

/** Lets other flows (claiming a challenge, opening a chest) trigger the same celebration. */
export function emitXp(xp: XpResult | null | undefined) {
  if (!xp || xp.gained <= 0) return;
  for (const l of listeners) l({ type: 'xp', xp });
}

// ───────────────────────── queue ─────────────────────────

async function readQueue(): Promise<PlayInput[]> {
  try {
    const raw = await prefs.get(QUEUE_KEY);
    const v = raw ? (JSON.parse(raw) as PlayInput[]) : [];
    return Array.isArray(v) ? v : [];
  } catch {
    return [];
  }
}

async function writeQueue(q: PlayInput[]) {
  try {
    await prefs.set(QUEUE_KEY, JSON.stringify(q.slice(-MAX_QUEUE)));
  } catch {
    /* storage unavailable: the play is simply not counted */
  }
}

/** Serializes queue mutations (enqueue / flush) so nothing is lost or sent twice. */
let chain: Promise<unknown> = Promise.resolve();
function serial<T>(fn: () => Promise<T>): Promise<T> {
  const next = chain.then(fn, fn);
  chain = next.catch(() => {});
  return next;
}

const newClientId = () => `p-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
const finite = (n: unknown) => (typeof n === 'number' && Number.isFinite(n) ? n : undefined);
const slug = (s: string | undefined, max: number) =>
  s
    ? s
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/[^a-z0-9:_-]+/g, '-')
        .replace(/^-+|-+$/g, '')
        .slice(0, max) || undefined
    : undefined;

let flushTimer: ReturnType<typeof setTimeout> | null = null;
let flushEnabled = true;

/** The host turns sending off for adults (their plays don't count) and back on for kids. */
export function setProgressEnabled(on: boolean) {
  flushEnabled = on;
  if (!on) void serial(() => writeQueue([]));
}

export function trackPlay(input: TrackPlayInput): void {
  try {
    const gameId = slug(input.gameId, 60);
    if (!gameId) return;
    const total = finite(input.total);
    const item: PlayInput = {
      clientId: newClientId(),
      kind: input.kind,
      gameId,
      durationSec: Math.max(0, Math.min(86_400, Math.round(finite(input.durationSec) ?? 0))),
      playedAt: new Date().toISOString(),
    };
    const category = slug(input.category, 30)?.replace(/:/g, '-');
    if (category) item.category = category;
    const score = finite(input.score);
    if (score !== undefined) item.score = Math.round(score);
    if (typeof input.won === 'boolean') item.won = input.won;
    if (total !== undefined) {
      item.total = Math.max(0, Math.min(1000, Math.round(total)));
      item.correct = Math.max(0, Math.min(item.total, Math.round(finite(input.correct) ?? 0)));
    }
    void serial(async () => writeQueue([...(await readQueue()), item]));
    scheduleFlush(600);
  } catch {
    /* never break a game because of progress */
  }
}

export function scheduleFlush(delay = 600) {
  if (flushTimer) clearTimeout(flushTimer);
  flushTimer = setTimeout(() => {
    flushTimer = null;
    void flushPlays();
  }, delay);
}

/** Sends queued plays. Network/5xx keeps them for later; other errors drop the batch. */
export function flushPlays(): Promise<PlayReport | null> {
  return serial(async () => {
    if (!flushEnabled) return null;
    let q = await readQueue();
    let merged: PlayReport | null = null;
    while (q.length) {
      const batch = q.slice(0, BATCH);
      try {
        const report = await post<PlayReport>('/v1/progress/plays', { plays: batch });
        merged = merged
          ? {
              results: [...merged.results, ...report.results],
              xp: { gained: merged.xp.gained + report.xp.gained, before: merged.xp.before, after: report.xp.after, levelUps: [...merged.xp.levelUps, ...report.xp.levelUps] },
              newBest: [...merged.newBest, ...report.newBest],
              trophies: [...merged.trophies, ...report.trophies],
              challengesCompleted: merged.challengesCompleted + report.challengesCompleted,
            }
          : report;
      } catch (e) {
        const status = (e as { status?: number })?.status ?? 0;
        if (status === 0 || status >= 500 || status === 429) break; // offline / busy: retry later
        if (status === 403) {
          q = []; // not a kid: plays don't count
          break;
        }
      }
      q = q.slice(batch.length);
    }
    await writeQueue(q);
    if (merged) for (const l of listeners) l({ type: 'report', report: merged });
    return merged;
  });
}

// ───────────────────────── hooks ─────────────────────────

/** The signed-in kid's level and XP (null for adults). */
export function useLevel() {
  const me = useMe();
  const isKid = me.data?.role === 'child';
  const q = useQuery({
    queryKey: progressKeys.me,
    queryFn: () => get<ProgressSummary>('/v1/progress/me'),
    enabled: isKid,
    staleTime: 30_000,
  });
  return {
    summary: q.data ?? null,
    level: q.data?.level ?? null,
    xp: q.data?.xp ?? 0,
    xpIntoLevel: q.data?.xpIntoLevel ?? 0,
    xpForNext: q.data?.xpForNext ?? 0,
    isKid,
    isLoading: q.isLoading,
    refetch: q.refetch,
  };
}
