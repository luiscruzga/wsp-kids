/** Per-kid "Velocidad" storage + hook (device prefs). Pure presets live in `pace.ts`. */
import { useQuery, useQueryClient } from '@tanstack/react-query';

import { useMe } from '@/hooks/queries';
import { prefs } from '@/lib/storage';
import { defaultPace, isPaceId, PACES, type PaceId } from './pace';
import { getGrade } from './store';

const key = (userId: string) => `learn:pace:${userId || 'anon'}`;

export async function getPaceId(userId: string, grade?: number | null): Promise<PaceId> {
  try {
    const raw = await prefs.get(key(userId));
    if (isPaceId(raw)) return raw;
  } catch {
    /* fall through */
  }
  return defaultPace(grade ?? (await getGrade()));
}

export async function setPaceId(userId: string, id: PaceId): Promise<void> {
  try {
    await prefs.set(key(userId), id);
  } catch {
    /* not remembered, still works */
  }
}

export const paceKey = (userId: string) => ['learn', 'pace', userId] as const;

/** Current kid's pace + setter. Falls back to the grade default while loading. */
export function usePace() {
  const me = useMe();
  const qc = useQueryClient();
  const userId = me.data?.id ?? '';
  const q = useQuery({ queryKey: paceKey(userId), queryFn: () => getPaceId(userId), staleTime: Infinity, networkMode: 'always' });
  const id: PaceId = q.data ?? 'normal';
  return {
    id,
    pace: PACES[id],
    ready: q.isSuccess,
    set: async (next: PaceId) => {
      qc.setQueryData(paceKey(userId), next);
      await setPaceId(userId, next);
    },
  };
}
