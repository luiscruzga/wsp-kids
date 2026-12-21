/** Small level badge next to a name (chats, friends). Ids are batched into one /v1/progress/levels call. */
import { useQuery } from '@tanstack/react-query';

import { get } from '@/lib/api';
import type { UserLevel } from '@/lib/api-types';
import { LevelBadge } from './ui';

let pending = new Map<string, { resolve: (v: UserLevel | null) => void; reject: (e: unknown) => void }[]>();
let timer: ReturnType<typeof setTimeout> | null = null;

function flush() {
  timer = null;
  const batch = pending;
  pending = new Map();
  const ids = [...batch.keys()];
  get<{ items: UserLevel[] }>('/v1/progress/levels', { ids: ids.join(',') })
    .then((r) => {
      const map = new Map(r.items.map((i) => [i.userId, i]));
      for (const [id, waiters] of batch) for (const w of waiters) w.resolve(map.get(id) ?? null);
    })
    .catch((e) => {
      for (const waiters of batch.values()) for (const w of waiters) w.reject(e);
    });
}

function loadLevel(id: string): Promise<UserLevel | null> {
  return new Promise((resolve, reject) => {
    pending.set(id, [...(pending.get(id) ?? []), { resolve, reject }]);
    if (pending.size >= 100) flush();
    else if (!timer) timer = setTimeout(flush, 30);
  });
}

export function useUserLevel(userId: string | null | undefined) {
  return useQuery({ queryKey: ['progress', 'levels', 'one', userId ?? ''], queryFn: () => loadLevel(userId!), enabled: !!userId, staleTime: 60_000, retry: false });
}

export function UserLevelBadge({ userId }: { userId: string | null | undefined }) {
  const q = useUserLevel(userId);
  if (!q.data) return null;
  return <LevelBadge level={q.data.level} size="xs" />;
}
