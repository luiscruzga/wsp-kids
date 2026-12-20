import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback, useEffect, useRef } from 'react';
import { AppState } from 'react-native';

import { ApiError, del, get, patch, post, put, type Query } from '@/lib/api';
import { prefs } from '@/lib/storage';
import type {
  AdminStats,
  Alert,
  AppNotification,
  AuthConfig,
  ChildSettings,
  ChildWithSettings,
  Friend,
  FriendRequest,
  Game,
  Me,
  Message,
  ModerationTerm,
  Paginated,
  PurchaseRequest,
  Room,
  Summary,
  SyncState,
  User,
} from '@/lib/api-types';
import { useAuthApi } from '@/lib/auth';

export const qk = {
  me: ['me'] as const,
  config: ['config'] as const,
  rooms: ['rooms'] as const,
  room: (id: string) => ['room', id] as const,
  messages: (id: string, parent = false) => ['messages', id, parent] as const,
  friends: (childId?: string) => ['friends', childId ?? 'me'] as const,
  sync: ['sync'] as const,
};

export function useAuthConfig() {
  return useQuery({ queryKey: qk.config, queryFn: () => get<AuthConfig>('/v1/auth/config'), staleTime: 10 * 60_000 });
}

export function useMe() {
  const auth = useAuthApi();
  return useQuery({
    queryKey: qk.me,
    queryFn: async () => {
      try {
        const me = await get<Me>('/v1/me');
        prefs.set('me-cache', JSON.stringify(me)).catch(() => {});
        return me;
      } catch (e) {
        // offline: keep the app (and the offline Arcade) usable with the last known profile
        if (!(e instanceof ApiError)) {
          const cached = await prefs.get('me-cache').catch(() => null);
          if (cached) return JSON.parse(cached) as Me;
        }
        throw e;
      }
    },
    enabled: auth.isSignedIn,
    staleTime: 60_000,
  });
}

/** Runs `fn` every `ms` while the app is in the foreground. */
export function useForegroundInterval(fn: () => void, ms: number, enabled = true) {
  const saved = useRef(fn);
  saved.current = fn;
  useEffect(() => {
    if (!enabled) return;
    let timer: ReturnType<typeof setInterval> | null = null;
    const start = () => {
      if (!timer) timer = setInterval(() => saved.current(), ms);
    };
    const stop = () => {
      if (timer) clearInterval(timer);
      timer = null;
    };
    start();
    const sub = AppState.addEventListener('change', (s) => {
      if (s === 'active') {
        saved.current();
        start();
      } else stop();
    });
    return () => {
      stop();
      sub.remove();
    };
  }, [ms, enabled]);
}

export function useSync(enabled: boolean) {
  const qc = useQueryClient();
  const last = useRef<SyncState | null>(null);
  const query = useQuery({
    queryKey: qk.sync,
    queryFn: async () => {
      const s = await get<SyncState>('/v1/sync');
      const prev = last.current;
      if (!prev || prev.unreadMessages !== s.unreadMessages || JSON.stringify(prev.rooms) !== JSON.stringify(s.rooms)) {
        qc.invalidateQueries({ queryKey: qk.rooms });
      }
      if (prev && prev.unreadNotifications !== s.unreadNotifications) qc.invalidateQueries({ queryKey: ['notifications'] });
      if (prev && JSON.stringify([prev.limits?.bonusMinutes, prev.limits?.pendingRequest, prev.limits?.limitMinutes]) !== JSON.stringify([s.limits?.bonusMinutes, s.limits?.pendingRequest, s.limits?.limitMinutes]))
        qc.invalidateQueries({ queryKey: ['screen-time'] });
      last.current = s;
      return s;
    },
    enabled,
    refetchInterval: 5000,
    refetchIntervalInBackground: false,
  });
  return query;
}

export function useRooms() {
  return useQuery({ queryKey: qk.rooms, queryFn: async () => (await get<{ items: Room[] }>('/v1/rooms')).items, staleTime: 3000 });
}

export function useRoom(id: string | undefined) {
  return useQuery({ queryKey: qk.room(id ?? ''), queryFn: () => get<Room>(`/v1/rooms/${id}`), enabled: !!id });
}

export function useFriends(childId?: string) {
  return useQuery({
    queryKey: qk.friends(childId),
    queryFn: async () => (await get<{ items: Friend[] }>('/v1/friends', { childId })).items,
  });
}

function mergeMessages(prev: Message[], incoming: Message[]): Message[] {
  const byId = new Map<string, Message>();
  for (const m of prev) byId.set(m.clientId && m.pending ? `c:${m.clientId}` : m.id, m);
  for (const m of incoming) {
    if (m.clientId) byId.delete(`c:${m.clientId}`);
    byId.set(m.id, m);
  }
  return [...byId.values()].sort((a, b) => a.createdAt.localeCompare(b.createdAt));
}

/**
 * Chat messages with near-realtime polling (`?after=`), optimistic sends and
 * "load older" through the cursor. `parent` uses the incognito parent endpoint.
 */
export function useMessages(roomId: string, opts: { parent?: boolean } = {}) {
  const qc = useQueryClient();
  const key = qk.messages(roomId, !!opts.parent);
  const base = opts.parent ? `/v1/parent/rooms/${roomId}/messages` : `/v1/rooms/${roomId}/messages`;
  const cursor = useRef<string | null>(null);

  const query = useQuery({
    queryKey: key,
    queryFn: async () => {
      const res = await get<{ items: Message[]; nextCursor: string | null }>(base, { limit: 40 });
      cursor.current = res.nextCursor;
      const existing = qc.getQueryData<Message[]>(key) ?? [];
      return mergeMessages(existing, res.items);
    },
    staleTime: Infinity,
  });

  const poll = useCallback(async () => {
    const current = qc.getQueryData<Message[]>(key) ?? [];
    const lastReal = [...current].reverse().find((m) => !m.pending);
    if (!lastReal) return;
    try {
      const res = await get<{ items: Message[] }>(base, { after: lastReal.createdAt, limit: 100 });
      if (res.items.length) qc.setQueryData<Message[]>(key, (old) => mergeMessages(old ?? [], res.items));
    } catch {
      /* transient */
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [qc, base, roomId]);

  useForegroundInterval(poll, 2500, query.isSuccess);

  const loadOlder = useCallback(async () => {
    if (!cursor.current) return false;
    const res = await get<{ items: Message[]; nextCursor: string | null }>(base, { before: cursor.current, limit: 40 });
    cursor.current = res.nextCursor;
    qc.setQueryData<Message[]>(key, (old) => mergeMessages(old ?? [], res.items));
    return !!res.nextCursor;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [qc, base]);

  return { ...query, messages: query.data ?? [], loadOlder, hasOlder: () => !!cursor.current, poll };
}

export interface SendResult {
  message: Message;
  moderation: { flagged: boolean; categories: string[]; masked: boolean; warning: string | null };
}

export function useSendMessage(roomId: string, me: User | undefined) {
  const qc = useQueryClient();
  const key = qk.messages(roomId, false);
  return useMutation({
    mutationFn: (input: { kind: 'text' | 'image' | 'game' | 'sticker'; body?: string; mediaId?: string; gameId?: string; sticker?: string; clientId: string; preview?: Partial<Message> }) => {
      const { preview: _p, ...body } = input;
      return post<SendResult>(`/v1/rooms/${roomId}/messages`, body);
    },
    onMutate: (input) => {
      const optimistic: Message = {
        id: `tmp-${input.clientId}`,
        clientId: input.clientId,
        pending: true,
        roomId,
        sender: me ?? null,
        kind: input.kind,
        body: input.body ?? '',
        meta: input.sticker ? { sticker: input.sticker } : null,
        flagged: false,
        flagCategories: [],
        createdAt: new Date().toISOString(),
        ...input.preview,
      };
      qc.setQueryData<Message[]>(key, (old) => [...(old ?? []), optimistic]);
    },
    onSuccess: (res, input) => {
      qc.setQueryData<Message[]>(key, (old) => mergeMessages(old ?? [], [{ ...res.message, clientId: input.clientId }]));
      qc.invalidateQueries({ queryKey: qk.rooms });
    },
    onError: (_e, input) => {
      qc.setQueryData<Message[]>(key, (old) => (old ?? []).filter((m) => m.clientId !== input.clientId || !m.pending));
    },
  });
}

export function useNotifications(page = 1) {
  return useQuery({
    queryKey: ['notifications', page],
    queryFn: () => get<Paginated<AppNotification>>('/v1/notifications', { page, pageSize: 30 }),
  });
}

export function useGames(q: Query) {
  return useQuery({ queryKey: ['games', q], queryFn: () => get<Paginated<Game>>('/v1/games', q), placeholderData: keepPreviousData });
}

// ---------- Parent ----------
export function useChildren() {
  return useQuery({ queryKey: ['parent', 'children'], queryFn: async () => (await get<{ items: ChildWithSettings[] }>('/v1/parent/children')).items });
}

export function useChildSummary(childId: string | undefined, from: string, to: string) {
  return useQuery({
    queryKey: ['parent', 'summary', childId, from, to],
    queryFn: () => get<Summary>(`/v1/parent/children/${childId}/summary`, { from, to }),
    enabled: !!childId,
    placeholderData: keepPreviousData,
  });
}

export function useChildRooms(childId: string | undefined) {
  return useQuery({
    queryKey: ['parent', 'child-rooms', childId],
    queryFn: async () => (await get<{ items: Room[] }>(`/v1/parent/children/${childId}/rooms`)).items,
    enabled: !!childId,
  });
}

export function useUpdateChildSettings(childId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (s: Partial<ChildSettings>) => put<ChildSettings>(`/v1/parent/children/${childId}/settings`, s),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['parent', 'children'] });
      qc.invalidateQueries({ queryKey: qk.me });
    },
  });
}

export function useAlerts(q: Query) {
  return useQuery({ queryKey: ['parent', 'alerts', q], queryFn: () => get<Paginated<Alert>>('/v1/parent/alerts', q), placeholderData: keepPreviousData });
}

export function useParentMessages(q: Query) {
  return useQuery({ queryKey: ['parent', 'messages', q], queryFn: () => get<Paginated<Message>>('/v1/parent/messages', q), placeholderData: keepPreviousData });
}

export function useFriendRequests() {
  return useQuery({ queryKey: ['parent', 'friend-requests'], queryFn: async () => (await get<{ items: FriendRequest[] }>('/v1/parent/friend-requests')).items });
}

export function usePurchaseRequests(status?: string) {
  return useQuery({
    queryKey: ['parent', 'purchases', status],
    queryFn: async () => (await get<{ items: PurchaseRequest[] }>('/v1/parent/purchase-requests', { status })).items,
  });
}

// ---------- Admin ----------
export function useAdminStats() {
  return useQuery({ queryKey: ['admin', 'stats'], queryFn: () => get<AdminStats>('/v1/admin/stats') });
}
export function useAdminUsers(q: Query) {
  return useQuery({ queryKey: ['admin', 'users', q], queryFn: () => get<Paginated<User>>('/v1/admin/users', q), placeholderData: keepPreviousData });
}
export function useAdminGames(q: Query) {
  return useQuery({ queryKey: ['admin', 'games', q], queryFn: () => get<Paginated<Game>>('/v1/admin/games', q), placeholderData: keepPreviousData });
}
export function useAdminTerms(q: Query) {
  return useQuery({ queryKey: ['admin', 'terms', q], queryFn: () => get<Paginated<ModerationTerm>>('/v1/admin/terms', q), placeholderData: keepPreviousData });
}

export { del, get, patch, post, put };
