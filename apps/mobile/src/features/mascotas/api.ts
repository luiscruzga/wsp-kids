/** TanStack Query hooks for Mascotas (eggs, collection, swaps). */
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { useMe } from '@/hooks/queries';
import { get, patch, post } from '@/lib/api';
import type { ChildPets, EggId, EggResult, Paginated, ParentPetTrade, Pet, PetSummary, PetTrade, PetTradeStatus } from '@/lib/api-types';

export const petKeys = {
  all: ['pets'] as const,
  mine: ['pets', 'mine'] as const,
  summary: ['pets', 'summary'] as const,
  friend: (id: string) => ['pets', 'friend', id] as const,
  trades: (status: string) => ['pets', 'trades', status] as const,
  parentTrades: (status: string, page: number) => ['pets', 'parent-trades', status, page] as const,
  child: (id: string) => ['pets', 'child', id] as const,
};

const useIsKid = () => useMe().data?.role === 'child';

/** One pet per species, so a single page of 50 holds the whole collection. */
export function useMyPets() {
  const isKid = useIsKid();
  return useQuery({ queryKey: petKeys.mine, queryFn: () => get<Paginated<Pet>>('/v1/pets', { page: 1, pageSize: 50, sort: 'createdAt', order: 'desc' }), enabled: isKid });
}

export function usePetSummary() {
  const isKid = useIsKid();
  return useQuery({ queryKey: petKeys.summary, queryFn: () => get<PetSummary>('/v1/pets/summary'), enabled: isKid, staleTime: 15_000 });
}

export function useFriendPets(userId: string | undefined) {
  return useQuery({ queryKey: petKeys.friend(userId ?? ''), queryFn: () => get<Paginated<Pet>>(`/v1/users/${userId}/pets`, { page: 1, pageSize: 50, sort: 'rarity', order: 'desc' }), enabled: !!userId });
}

export function useOpenEgg() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (egg: EggId) => post<EggResult>('/v1/pets/eggs/open', { egg }),
    onSuccess: (r) => {
      qc.setQueryData(petKeys.summary, r.summary);
      qc.invalidateQueries({ queryKey: petKeys.mine });
    },
  });
}

export function usePatchPet() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, ...body }: { id: string; name?: string | null; favorite?: boolean }) => patch<Pet>(`/v1/pets/${id}`, body),
    onSuccess: () => qc.invalidateQueries({ queryKey: petKeys.mine }),
  });
}

export function usePetTrades(status: PetTradeStatus | 'all' = 'all') {
  const isKid = useIsKid();
  return useQuery({
    queryKey: petKeys.trades(status),
    queryFn: () => get<Paginated<PetTrade>>('/v1/pets/trades', { page: 1, pageSize: 30, status: status === 'all' ? undefined : status }),
    enabled: isKid,
    refetchInterval: 30_000,
  });
}

export function useProposeTrade() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: { toUserId: string; offerPetId: string; wantPetId: string }) => post<PetTrade>('/v1/pets/trades', input),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['pets', 'trades'] }),
  });
}

export function useTradeAction() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, action }: { id: string; action: 'accept' | 'reject' | 'cancel' }) => post<PetTrade>(`/v1/pets/trades/${id}/${action}`),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['pets', 'trades'] }),
  });
}

// ───────────── parents ─────────────

export function useParentPetTrades(status: PetTradeStatus, page = 1, pageSize = 20) {
  return useQuery({
    queryKey: petKeys.parentTrades(status, page),
    queryFn: () => get<Paginated<ParentPetTrade>>('/v1/parent/pet-trades', { page, pageSize, status }),
    placeholderData: keepPreviousData,
  });
}

export function useParentTradeDecision() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, action }: { id: string; action: 'approve' | 'reject' }) => post<ParentPetTrade>(`/v1/parent/pet-trades/${id}/${action}`),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['pets', 'parent-trades'] }),
  });
}

export function useChildPets(childId: string | undefined) {
  return useQuery({ queryKey: petKeys.child(childId ?? ''), queryFn: () => get<ChildPets>(`/v1/parent/children/${childId}/pets`, { page: 1, pageSize: 50 }), enabled: !!childId });
}
