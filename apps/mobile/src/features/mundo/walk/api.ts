/** TanStack Query hooks for "explorar y conquistar mundos". */
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { formatClock } from '@/features/arcade/ui/kit';
import { useMe } from '@/hooks/queries';
import { get, post } from '@/lib/api';
import type { ConquerResult, ConquestSummary, ConquestWorld, FlagState, Paginated, WorldFlag } from '@/lib/api-types';

export const conquestKeys = {
  all: ['conquest'] as const,
  worlds: (page: number, pageSize: number) => ['conquest', 'worlds', page, pageSize] as const,
  summary: ['conquest', 'summary'] as const,
  flag: (id: string) => ['conquest', 'flag', id] as const,
};

/** 01:23.4 */
export const formatRun = (ms: number) => `${formatClock(Math.floor(ms / 1000))}.${Math.floor((ms % 1000) / 100)}`;
export const holderName = (f: WorldFlag) => (f.mine ? 'ti' : (f.user?.displayName ?? 'otro peque'));

const useIsKid = () => useMe().data?.role === 'child';

export function useConquestWorlds(page = 1, pageSize = 24) {
  const isKid = useIsKid();
  return useQuery({
    queryKey: conquestKeys.worlds(page, pageSize),
    queryFn: () => get<Paginated<ConquestWorld>>('/v1/conquest/worlds', { page, pageSize }),
    enabled: isKid,
    placeholderData: keepPreviousData,
  });
}

export function useConquestSummary() {
  const isKid = useIsKid();
  return useQuery({ queryKey: conquestKeys.summary, queryFn: () => get<ConquestSummary>('/v1/conquest/summary'), enabled: isKid });
}

export function useWorldFlag(id: string | undefined, enabled = true) {
  return useQuery({ queryKey: conquestKeys.flag(id ?? ''), queryFn: () => get<FlagState>(`/v1/creations/${id}/flag`), enabled: !!id && enabled, retry: false });
}

/** The server keeps when a run started: a finished run is checked against it. */
export const startRun = (id: string) => post<{ runId: string; stars: number }>(`/v1/creations/${id}/conquer/start`);

export function useConquer() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, runId, timeMs }: { id: string; runId: string; timeMs: number }) => post<ConquerResult>(`/v1/creations/${id}/conquer`, { runId, timeMs: Math.round(timeMs) }),
    onSuccess: (res, { id }) => {
      qc.setQueryData<FlagState>(conquestKeys.flag(id), { flag: res.flag, top: res.top, myBestMs: res.myBestMs });
      void qc.invalidateQueries({ queryKey: ['conquest', 'worlds'] });
      void qc.invalidateQueries({ queryKey: conquestKeys.summary });
    },
  });
}
