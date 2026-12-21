/** Queries/mutations for Aprender (kid + parent), with offline fallbacks. */
import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback, useEffect } from 'react';

import { ApiError, del, get, patch, post, type Query } from '@/lib/api';
import type { Paginated, StudyBankGenerateResult, StudyChallenge, StudyPack, StudyPackSummary, StudyProgress, StudyQuestion, StudyResultInput, StudyVocab } from '@/lib/api-types';
import { getBuiltinPack, isBuiltin } from './content/builtin';
import {
  flushQueue,
  getDownloadedPack,
  getLocalProgress,
  listDownloads,
  enqueueResult,
  getBankCache,
  recordLocalProgress,
  setBankCache,
  refreshDownload,
  removeDownload,
  saveDownload,
} from './store';

export const learnKeys = {
  all: ['learn'] as const,
  packs: ['learn', 'packs'] as const,
  pack: (id: string) => ['learn', 'pack', id] as const,
  downloads: ['learn', 'downloads'] as const,
  local: ['learn', 'local-progress'] as const,
  challenges: ['learn', 'challenges'] as const,
  parentPacks: (q: Query) => ['learn', 'parent', 'packs', q] as const,
  parentPack: (id: string) => ['learn', 'parent', 'pack', id] as const,
  childStudy: (id: string) => ['learn', 'parent', 'child', id] as const,
};

export const isOfflineError = (e: unknown) => e instanceof ApiError && e.status === 0;
export const isMissingEndpoint = (e: unknown) => e instanceof ApiError && (e.status === 404 || e.status === 405 || e.status === 501);

// ---------- Kid ----------

export function useKidPacks(enabled = true) {
  return useQuery({
    queryKey: learnKeys.packs,
    queryFn: async ({ signal }) => (await get<{ items: StudyPackSummary[] }>('/v1/study-packs', undefined, signal)).items,
    enabled,
    retry: (n, e) => !isMissingEndpoint(e) && !isOfflineError(e) && n < 2,
    staleTime: 60_000,
  });
}

export function useDownloads() {
  return useQuery({ queryKey: learnKeys.downloads, queryFn: listDownloads, staleTime: Infinity, networkMode: 'always' });
}

export function useLocalProgress() {
  return useQuery({ queryKey: learnKeys.local, queryFn: getLocalProgress, staleTime: Infinity, networkMode: 'always' });
}

export interface LoadedPack {
  pack: StudyPack;
  /** true when served from the downloaded copy because there's no connection */
  fromCache: boolean;
}

/** Full pack: built-in (generated locally), API, or the downloaded copy when offline. */
export function usePack(id: string | undefined) {
  return useQuery<LoadedPack>({
    queryKey: learnKeys.pack(id ?? ''),
    enabled: !!id,
    networkMode: 'always',
    retry: false,
    staleTime: 5 * 60_000,
    queryFn: async ({ signal }) => {
      if (isBuiltin(id)) {
        const pack = getBuiltinPack(id!);
        if (!pack) throw new ApiError(404, 'not_found', 'No encontramos este juego.');
        return { pack: withBank(pack, await loadBank(pack.id, signal)), fromCache: false };
      }
      try {
        const pack = await get<StudyPack>(`/v1/study-packs/${id}`, undefined, signal);
        refreshDownload(pack).catch(() => {});
        return { pack, fromCache: false };
      } catch (e) {
        const cached = await getDownloadedPack(id!);
        if (cached && (isOfflineError(e) || (e instanceof ApiError && e.status >= 500))) return { pack: cached, fromCache: true };
        throw e;
      }
    },
  });
}

// ---------- Shared question bank (built-in packs) ----------

/** Built-in packs that can grow with AI-made questions (not the reading stories). */
export const canGrow = (packId: string) => /^builtin:(matematicas|lenguaje|ingles|historia|ciencias|otro):[a-z0-9-]+:[1-8]$/.test(packId) && !packId.includes(':cuento-');

/** AI-made questions for a built-in pack: from the server when online, else the saved copy. */
async function loadBank(packId: string, signal?: AbortSignal): Promise<StudyQuestion[]> {
  const cached = await getBankCache(packId);
  if (!canGrow(packId)) return cached;
  try {
    const all: StudyQuestion[] = [];
    for (let page = 1; page <= 8; page++) {
      const r = await get<Paginated<StudyQuestion>>('/v1/study/bank', { packId, page, pageSize: 50 }, signal);
      all.push(...r.items);
      if (page >= r.totalPages) break;
    }
    if (all.length !== cached.length) await setBankCache(packId, all);
    return all;
  } catch {
    return cached;
  }
}

function withBank(pack: StudyPack, extra: StudyQuestion[]): StudyPack {
  if (!extra.length) return pack;
  const ids = new Set(pack.questions.map((q) => q.id));
  const questions = [...pack.questions, ...extra.filter((q) => !ids.has(q.id))];
  return { ...pack, questions, questionCount: questions.length };
}

/** Asks the server for new questions (made once with AI, then shared with every kid). Returns how many arrived. */
export async function growPack(pack: StudyPack): Promise<number> {
  if (!canGrow(pack.id)) return 0;
  const examples = [...pack.questions]
    .sort(() => Math.random() - 0.5)
    .slice(0, 12)
    .map((q) => q.prompt.slice(0, 300));
  const r = await post<StudyBankGenerateResult>('/v1/study/bank/generate', { packId: pack.id, title: pack.title, examples });
  if (r.added > 0) await setBankCache(pack.id, [...(await getBankCache(pack.id)), ...r.items]);
  return r.added;
}

export function useDownloadActions() {
  const qc = useQueryClient();
  const download = useCallback(
    async (packOrId: StudyPack | string) => {
      const pack = typeof packOrId === 'string' ? await get<StudyPack>(`/v1/study-packs/${packOrId}`) : packOrId;
      await saveDownload(pack);
      await qc.invalidateQueries({ queryKey: learnKeys.downloads });
    },
    [qc],
  );
  const remove = useCallback(
    async (id: string) => {
      await removeDownload(id);
      await qc.invalidateQueries({ queryKey: learnKeys.downloads });
    },
    [qc],
  );
  return { download, remove };
}

/** Sends results made offline; call on screens that are visited often. */
export function useFlushResults(enabled = true) {
  const qc = useQueryClient();
  useEffect(() => {
    if (!enabled) return;
    let alive = true;
    flushQueue((item) => post<StudyProgress>(`/v1/study-packs/${item.packId}/results`, item.input))
      .then((n) => {
        if (alive && n > 0) qc.invalidateQueries({ queryKey: learnKeys.packs });
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [enabled, qc]);
}

export type SaveStatus = 'saved' | 'queued' | 'local';

/** Saves a result: local progress always; POST for parent packs (queued if there's no connection). */
export function useSaveResult() {
  const qc = useQueryClient();
  return useCallback(
    async (packId: string, input: StudyResultInput, stars: 0 | 1 | 2 | 3): Promise<SaveStatus> => {
      await recordLocalProgress(packId, input.score, stars);
      qc.invalidateQueries({ queryKey: learnKeys.local });
      if (isBuiltin(packId)) {
        // best effort, so parents can see practice activity; progress itself stays on the device
        const pack = getBuiltinPack(packId);
        if (pack) post('/v1/study/builtin-results', { packId, title: pack.title.slice(0, 80), subject: pack.subject, ...input }).catch(() => {});
        return 'local';
      }
      try {
        await post<StudyProgress>(`/v1/study-packs/${packId}/results`, input);
        qc.invalidateQueries({ queryKey: learnKeys.packs });
        return 'saved';
      } catch (e) {
        if (isOfflineError(e) || (e instanceof ApiError && e.status >= 500)) {
          await enqueueResult(packId, input);
          return 'queued';
        }
        return 'local';
      }
    },
    [qc],
  );
}

export function useChallenges(enabled = true) {
  return useQuery({
    queryKey: learnKeys.challenges,
    queryFn: async ({ signal }) => (await get<{ items: StudyChallenge[] }>('/v1/study/challenges', undefined, signal)).items,
    enabled,
    retry: (n, e) => !isMissingEndpoint(e) && !isOfflineError(e) && n < 1,
    staleTime: 30_000,
  });
}

export const createChallenge = (input: { packId: string; toUserId: string; questionIds: string[]; score: number }) => post<StudyChallenge>('/v1/study/challenges', input);
export const answerChallenge = (id: string, score: number) => post<StudyChallenge>(`/v1/study/challenges/${id}/result`, { score });

// ---------- Parent ----------

export interface NewPackInput {
  title: string;
  subject: StudyPack['subject'];
  grade?: string;
  kind: 'material' | 'book';
  childIds: string[];
  mediaIds: string[];
  text?: string;
  focus?: string;
}

export interface PackPatch {
  title?: string;
  childIds?: string[];
  status?: 'draft' | 'published';
  questions?: StudyQuestion[];
  vocabulary?: StudyVocab[];
}

export function useParentPacks(q: Query) {
  return useQuery({
    queryKey: learnKeys.parentPacks(q),
    queryFn: ({ signal }) => get<Paginated<StudyPackSummary>>('/v1/parent/study-packs', q, signal),
    placeholderData: keepPreviousData,
    retry: (n, e) => !isMissingEndpoint(e) && n < 2,
    // keep polling while something is being generated
    refetchInterval: (query) => (query.state.data?.items.some((p) => p.status === 'generating') ? 5000 : false),
  });
}

export function useParentPack(id: string | undefined) {
  return useQuery({
    queryKey: learnKeys.parentPack(id ?? ''),
    queryFn: ({ signal }) => get<StudyPack>(`/v1/parent/study-packs/${id}`, undefined, signal),
    enabled: !!id,
    retry: (n, e) => !isMissingEndpoint(e) && n < 2,
    refetchInterval: (query) => (query.state.data?.status === 'generating' ? 3000 : false),
  });
}

export const createPack = (input: NewPackInput) => post<StudyPack>('/v1/parent/study-packs', input);
export const updatePack = (id: string, input: PackPatch) => patch<StudyPack>(`/v1/parent/study-packs/${id}`, input);
export const regeneratePack = (id: string, focus?: string) => post<StudyPack>(`/v1/parent/study-packs/${id}/regenerate`, focus ? { focus } : {});
export const deletePack = (id: string) => del<void>(`/v1/parent/study-packs/${id}`);

export interface ChildStudy {
  packs: (StudyPackSummary & { progress: StudyProgress | null })[];
  recent: { packId: string; game: string; score: number; correct: number; total: number; at: string }[];
}

export function useChildStudy(childId: string | undefined) {
  return useQuery({
    queryKey: learnKeys.childStudy(childId ?? ''),
    queryFn: ({ signal }) => get<ChildStudy>(`/v1/parent/children/${childId}/study`, undefined, signal),
    enabled: !!childId,
    retry: (n, e) => !isMissingEndpoint(e) && n < 1,
  });
}
