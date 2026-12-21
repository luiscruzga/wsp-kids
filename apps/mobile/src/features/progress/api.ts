/** TanStack Query hooks for progress (levels, challenges, chests, wall, leaderboards). */
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { useMe } from '@/hooks/queries';
import { del, get, patch, post, put } from '@/lib/api';
import type {
  Achievement,
  ChallengesState,
  Challenge,
  ChestOpenResult,
  ChildProgress,
  ClaimResult,
  Leaderboard,
  LeaderboardBoard,
  Message,
  Paginated,
  PlayKind,
  ProgressSummary,
  RewardRoad,
  Trophy,
  UserLevel,
  WallPost,
} from '@/lib/api-types';
import { emitXp, progressKeys } from './track';

const useIsKid = () => useMe().data?.role === 'child';

export function useRoad() {
  return useQuery({ queryKey: progressKeys.road, queryFn: () => get<RewardRoad>('/v1/progress/road'), staleTime: 5 * 60_000 });
}

export function useChallenges() {
  const isKid = useIsKid();
  return useQuery({ queryKey: progressKeys.challenges, queryFn: () => get<ChallengesState>('/v1/challenges'), enabled: isKid, staleTime: 15_000 });
}

export function useTrophies(page = 1, pageSize = 24) {
  const isKid = useIsKid();
  return useQuery({
    queryKey: progressKeys.trophies(page),
    queryFn: () => get<Paginated<Trophy>>('/v1/progress/trophies', { page, pageSize }),
    enabled: isKid,
    placeholderData: keepPreviousData,
  });
}

export function useAchievements(shared: 'true' | 'false' | 'all' = 'false', page = 1, pageSize = 20) {
  const isKid = useIsKid();
  return useQuery({
    queryKey: progressKeys.achievements(shared, page),
    queryFn: () => get<Paginated<Achievement>>('/v1/progress/achievements', { page, pageSize, shared: shared === 'all' ? undefined : shared }),
    enabled: isKid,
    placeholderData: keepPreviousData,
  });
}

export function useWall(page = 1, userId?: string, pageSize = 15) {
  const isKid = useIsKid();
  return useQuery({
    queryKey: progressKeys.wall(userId ?? 'all', page),
    queryFn: () => get<Paginated<WallPost>>('/v1/wall', { page, pageSize, userId }),
    enabled: isKid,
    placeholderData: keepPreviousData,
  });
}

export function useLeaderboard(board: LeaderboardBoard, game?: { kind: PlayKind; gameId: string } | null, page = 1, pageSize = 30) {
  const isKid = useIsKid();
  const key = game ? `${game.kind}:${game.gameId}` : '';
  return useQuery({
    queryKey: progressKeys.board(board, key, page),
    queryFn: () => get<Leaderboard>('/v1/leaderboard', { board, page, pageSize, kind: game?.kind, gameId: game?.gameId }),
    enabled: isKid && (board !== 'game' || !!game),
    placeholderData: keepPreviousData,
  });
}

/** Levels for a list of users (only friends/self/own kids come back). */
export function useLevels(ids: string[]) {
  const key = [...new Set(ids.filter(Boolean))].sort().join(',');
  return useQuery({
    queryKey: progressKeys.levels(key),
    queryFn: async () => {
      const r = await get<{ items: UserLevel[] }>('/v1/progress/levels', { ids: key });
      return new Map(r.items.map((i) => [i.userId, i]));
    },
    enabled: key.length > 0,
    staleTime: 60_000,
  });
}

function useInvalidate() {
  const qc = useQueryClient();
  return () => qc.invalidateQueries({ queryKey: progressKeys.all });
}

export function useClaimChallenge() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: (id: string) => post<ClaimResult>(`/v1/challenges/${id}/claim`),
    onSuccess: (r) => {
      emitXp(r.xp);
      invalidate();
    },
  });
}

export function useRerollChallenge() {
  const invalidate = useInvalidate();
  return useMutation({ mutationFn: (id: string) => post<Challenge>(`/v1/challenges/${id}/reroll`), onSuccess: () => invalidate() });
}

export function useOpenChest() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: (id: string) => post<ChestOpenResult>(`/v1/chests/${id}/open`),
    onSuccess: () => invalidate(),
  });
}

export function useEquip() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: { title?: string | null; frame?: string | null; badge?: string | null }) => patch<ProgressSummary>('/v1/progress/equip', input),
    onSuccess: (s) => {
      qc.setQueryData(progressKeys.me, s);
      qc.invalidateQueries({ queryKey: ['progress', 'levels'] });
    },
  });
}

export function useShareAchievement() {
  const invalidate = useInvalidate();
  return useMutation({ mutationFn: (achievementId: string) => post<WallPost>('/v1/wall', { achievementId }), onSuccess: () => invalidate() });
}

export function useDeletePost() {
  const invalidate = useInvalidate();
  return useMutation({ mutationFn: (id: string) => del<{ ok: true }>(`/v1/wall/${id}`), onSuccess: () => invalidate() });
}

export function useReact() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ postId, reaction }: { postId: string; reaction: string | null }) =>
      reaction ? put<WallPost>(`/v1/wall/${postId}/reaction`, { reaction }) : del<WallPost>(`/v1/wall/${postId}/reaction`),
    onSuccess: (post) => {
      // patch every cached wall page that has this post
      const patchPage = (page: Paginated<WallPost>) => ({ ...page, items: page.items.map((p) => (p.id === post.id ? post : p)) });
      qc.setQueriesData<Paginated<WallPost> | { pages: Paginated<WallPost>[]; pageParams: unknown[] }>({ queryKey: ['progress', 'wall'] }, (old) => {
        if (!old) return old;
        if ('pages' in old) return { ...old, pages: old.pages.map(patchPage) };
        return patchPage(old);
      });
    },
  });
}

export function useDare() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: { friendId: string; kind: PlayKind; gameId: string; score?: number }) => post<{ message: Message; roomId: string }>('/v1/progress/dares', input),
    onSuccess: (r) => qc.invalidateQueries({ queryKey: ['messages', r.roomId] }),
  });
}

// ── parents ──

export function useChildProgress(childId: string, days = 14) {
  return useQuery({ queryKey: ['progress', 'child', childId, days], queryFn: () => get<ChildProgress>(`/v1/parent/children/${childId}/progress`, { days }), enabled: !!childId });
}

export function useChildWall(childId: string, page = 1) {
  return useQuery({
    queryKey: ['progress', 'child-wall', childId, page],
    queryFn: () => get<Paginated<WallPost>>(`/v1/parent/children/${childId}/wall`, { page, pageSize: 10 }),
    enabled: !!childId,
    placeholderData: keepPreviousData,
  });
}

export function useSetWallSharing(childId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (wallSharing: boolean) => put<{ wallSharing: boolean }>(`/v1/parent/children/${childId}/progress-settings`, { wallSharing }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['progress', 'child', childId] }),
  });
}
