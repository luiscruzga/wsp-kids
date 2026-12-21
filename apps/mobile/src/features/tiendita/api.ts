/** TanStack Query hooks for "Mi tiendita" (the server owns coins, catalog and purchases). */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { useMe } from '@/hooks/queries';
import { get, patch, post } from '@/lib/api';
import type { TycoonBuyResult, TycoonCatalog, TycoonPatch, TycoonState } from '@/lib/api-types';

export const tycoonKeys = {
  catalog: ['tycoon', 'catalog'] as const,
  me: ['tycoon', 'me'] as const,
  user: (id: string) => ['tycoon', 'user', id] as const,
  child: (id: string) => ['tycoon', 'child', id] as const,
};

export function useTycoonCatalog() {
  return useQuery({ queryKey: tycoonKeys.catalog, queryFn: () => get<TycoonCatalog>('/v1/tycoon/catalog'), staleTime: 60 * 60_000 });
}

/** My shop (kids only). */
export function useTycoon() {
  const isKid = useMe().data?.role === 'child';
  return useQuery({ queryKey: tycoonKeys.me, queryFn: () => get<TycoonState>('/v1/tycoon'), enabled: isKid, staleTime: 10_000 });
}

/** A friend's shop, read-only. */
export function useUserTycoon(userId: string | undefined) {
  return useQuery({ queryKey: tycoonKeys.user(userId ?? ''), queryFn: () => get<TycoonState>(`/v1/users/${userId}/tycoon`), enabled: !!userId, retry: false });
}

/** Parents: their child's shop with the coin breakdown. */
export function useChildTycoon(childId: string) {
  return useQuery({ queryKey: tycoonKeys.child(childId), queryFn: () => get<TycoonState>(`/v1/parent/children/${childId}/tycoon`) });
}

export function useBuyTycoonItem() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (itemId: string) => post<TycoonBuyResult>('/v1/tycoon/buy', { itemId }),
    onSuccess: (r) => qc.setQueryData(tycoonKeys.me, r.state),
  });
}

export function useUpdateTycoon() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: TycoonPatch) => patch<TycoonState>('/v1/tycoon', input),
    onSuccess: (state) => qc.setQueryData(tycoonKeys.me, state),
  });
}
