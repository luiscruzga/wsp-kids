import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { del, get, patch, post, put } from '@/lib/api';
import type { ChildSchool, DutyAnswer, Paginated, SchoolCheck, SchoolCheckResult, SchoolDuty, SchoolGateSettings, SchoolKidStatus, SchoolLink, SchoolOverview, SchoolProfile } from '@/lib/api-types';

export const schoolKeys = {
  kid: ['school', 'kid'] as const,
  overview: ['school', 'overview'] as const,
  duties: (childId: string) => ['school', 'duties', childId] as const,
  checks: (childId: string, page: number, pending: boolean) => ['school', 'checks', childId, page, pending] as const,
  profiles: (linkId: string) => ['school', 'profiles', linkId] as const,
};

// ---------- kids ----------
export function useSchoolStatus(enabled = true) {
  return useQuery({ queryKey: schoolKeys.kid, queryFn: () => get<SchoolKidStatus>('/v1/school'), enabled, staleTime: 60_000, refetchOnWindowFocus: true });
}

export function useSchoolCheck() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (b: { game?: string; answers: { key: string; answer: DutyAnswer }[]; request?: boolean }) => post<SchoolCheckResult>('/v1/school/checks', b),
    onSuccess: (r) => qc.setQueryData(schoolKeys.kid, r.status),
  });
}

// ---------- parents ----------
export function useSchoolOverview(enabled = true) {
  return useQuery({ queryKey: schoolKeys.overview, queryFn: () => get<SchoolOverview>('/v1/parent/school'), enabled, refetchInterval: 60_000 });
}

export function useChildDuties(childId: string, enabled = true) {
  return useQuery({
    queryKey: schoolKeys.duties(childId),
    queryFn: () => get<Paginated<SchoolDuty>>(`/v1/parent/school/children/${childId}/duties`, { pageSize: 50 }),
    enabled: enabled && !!childId,
  });
}

export function useSchoolChecks(opts: { childId?: string; page?: number; pending?: boolean; pageSize?: number }) {
  const page = opts.page ?? 1;
  return useQuery({
    queryKey: [...schoolKeys.checks(opts.childId ?? '', page, !!opts.pending), opts.pageSize ?? 10],
    queryFn: () => get<Paginated<SchoolCheck>>('/v1/parent/school/checks', { childId: opts.childId, page, pageSize: opts.pageSize ?? 10, pending: opts.pending ? 'true' : undefined }),
    placeholderData: keepPreviousData,
    refetchInterval: 30_000,
  });
}

export function useLinkProfiles(linkId: string | null) {
  return useQuery({ queryKey: schoolKeys.profiles(linkId ?? ''), queryFn: () => get<{ items: SchoolProfile[] }>(`/v1/parent/school/links/${linkId}/profiles`), enabled: !!linkId, retry: false });
}

function useInvalidate() {
  const qc = useQueryClient();
  return () => qc.invalidateQueries({ queryKey: ['school'] });
}

export function useSchoolActions() {
  const inv = useInvalidate();
  return {
    link: useMutation({
      mutationFn: (b: { schoolHost: string; username: string; password: string }) => post<{ link: SchoolLink; profiles: SchoolProfile[]; autoAssigned: string[] }>('/v1/parent/school/links', b),
      onSuccess: inv,
    }),
    unlink: useMutation({ mutationFn: (linkId: string) => del<void>(`/v1/parent/school/links/${linkId}`), onSuccess: inv }),
    assign: useMutation({
      mutationFn: ({ childId, ...b }: { childId: string; linkId: string; betelProfileId: string }) => put<ChildSchool>(`/v1/parent/school/children/${childId}`, b),
      onSuccess: inv,
    }),
    unassign: useMutation({ mutationFn: (childId: string) => del<ChildSchool>(`/v1/parent/school/children/${childId}`), onSuccess: inv }),
    settings: useMutation({
      mutationFn: ({ childId, ...b }: { childId: string } & Partial<SchoolGateSettings>) => patch<ChildSchool>(`/v1/parent/school/children/${childId}/settings`, b),
      onSuccess: inv,
    }),
    sync: useMutation({ mutationFn: (childId: string) => post<ChildSchool>(`/v1/parent/school/children/${childId}/sync`), onSuccess: inv }),
    resolve: useMutation({
      mutationFn: ({ id, ...b }: { id: string; approve: boolean; message?: string }) => post<SchoolCheck>(`/v1/parent/school/checks/${id}/resolve`, b),
      onSuccess: inv,
    }),
  };
}
