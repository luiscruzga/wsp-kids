import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useLayoutEffect, useRef } from 'react';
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
  FamilyInfo,
  Friend,
  FriendRequest,
  Game,
  Me,
  Message,
  ModerationTerm,
  TermPack,
  Paginated,
  PurchaseRequest,
  Room,
  Summary,
  SyncState,
  User,
  GenerateGameInput,
  GenerateGameResult,
} from '@/lib/api-types';
import type { DeleteAccountResult, Presence, ProfileChange, ProfilePatch } from '@/lib/api-types';
import type { MessagesPage, KidPlayReport, PlayKind, PlayRow, ReactionKind, SlowDownDetails } from '@/lib/api-types';
import type { VoiceEffect } from '@/lib/api-types';
import { useAuthApi } from '@/lib/auth';

export const qk = {
  me: ['me'] as const,
  config: ['config'] as const,
  rooms: ['rooms'] as const,
  family: ['family'] as const,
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
    // the app layout swaps everything for a loader while this loads; refetching a failed /me on every
    // remount would loop forever, so after an error only the "Reintentar" button fetches again
    retryOnMount: false,
  });
}

/** Runs `fn` every `ms` while the app is in the foreground. */
export function useForegroundInterval(fn: () => void, ms: number, enabled = true) {
  const saved = useRef(fn);
  // keep the latest callback without restarting the timer (in an effect: refs can't be written while rendering)
  useLayoutEffect(() => {
    saved.current = fn;
  });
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
        // the open chat's header too (call started / someone joined / call ended)
        if (prev && JSON.stringify(prev.rooms.map((r) => r.call)) !== JSON.stringify(s.rooms.map((r) => r.call))) qc.invalidateQueries({ queryKey: ['room'] });
      }
      if (prev && prev.unreadNotifications !== s.unreadNotifications) qc.invalidateQueries({ queryKey: ['notifications'] });
      if (prev && JSON.stringify([prev.limits?.bonusMinutes, prev.limits?.pendingRequest, prev.limits?.limitMinutes]) !== JSON.stringify([s.limits?.bonusMinutes, s.limits?.pendingRequest, s.limits?.limitMinutes]))
        qc.invalidateQueries({ queryKey: ['screen-time'] });
      // an adult paused or reactivated something: refresh my settings, and everything that was closed or is open again
      const mine = s.blocks ? qc.getQueryData<Me>(qk.me)?.settings : undefined;
      if (s.blocks && mine) {
        const now = [s.blocks.app, s.blocks.chat, s.blocks.games, s.blocks.roomIds, s.blocks.friendIds];
        const known = [!!mine.appBlocked, !!mine.chatBlocked, !!mine.gamesBlocked, mine.blockedRoomIds ?? [], mine.blockedFriendIds ?? []];
        if (JSON.stringify(now) !== JSON.stringify(known)) qc.invalidateQueries({ predicate: (q) => q.queryKey[0] !== qk.sync[0] });
      }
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

export function useFamily(enabled = true) {
  return useQuery({ queryKey: qk.family, queryFn: () => get<FamilyInfo>('/v1/family'), enabled, staleTime: 30_000 });
}

export function useFriends(childId?: string) {
  return useQuery({
    queryKey: qk.friends(childId),
    queryFn: async () => (await get<{ items: Friend[] }>('/v1/friends', { childId })).items,
  });
}

/** Newer messages (or the latest page if the room had none); null on a transient error. */
async function fetchNewer(base: string, after: string | undefined, changedSince: string | null): Promise<MessagesPage | null> {
  try {
    // empty room: fetch the latest page so the first messages show up live too
    if (after) return await get<MessagesPage>(base, { after, limit: 100, changedSince: changedSince ?? undefined });
    return await get<MessagesPage>(base, { limit: 40 });
  } catch {
    return null;
  }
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
  /** chat extras: server time of the last response, for `changedSince` (edits, deletions, poll votes) */
  const since = useRef<string | null>(null);

  const query = useQuery({
    queryKey: key,
    queryFn: async () => {
      const res = await get<MessagesPage>(base, { limit: 40 });
      cursor.current = res.nextCursor;
      since.current = res.serverTime ?? null;
      const existing = qc.getQueryData<Message[]>(key) ?? [];
      return mergeMessages(existing, res.items);
    },
    staleTime: Infinity,
  });

  const poll = async () => {
    const current = qc.getQueryData<Message[]>(key) ?? [];
    const lastReal = [...current].reverse().find((m) => !m.pending);
    const res = await fetchNewer(base, lastReal?.createdAt, since.current);
    if (!res) return; // transient
    if (res.serverTime) since.current = res.serverTime;
    const changes = res.changes ?? [];
    if (res.items.length || changes.length) {
      const hidden = new Set(changes.filter((m) => m.hidden).map((m) => m.id));
      qc.setQueryData<Message[]>(key, (old) => mergeMessages(old ?? [], [...res.items, ...changes.filter((m) => !m.hidden)]).filter((m) => !hidden.has(m.id)));
    }
  };

  useForegroundInterval(poll, 2500, query.isSuccess);

  const loadOlder = async () => {
    if (!cursor.current) return false;
    const res = await get<{ items: Message[]; nextCursor: string | null }>(base, { before: cursor.current, limit: 40 });
    cursor.current = res.nextCursor;
    qc.setQueryData<Message[]>(key, (old) => mergeMessages(old ?? [], res.items));
    return !!res.nextCursor;
  };

  /** Loads older pages (100 at a time) until `found` matches the loaded messages or there's nothing older (max ~1.000). */
  const loadUntil = async (found: (all: Message[]) => boolean) => {
    let i = 0;
    while (i < 10) {
      if (found(qc.getQueryData<Message[]>(key) ?? [])) return true;
      if (!cursor.current) return false;
      const res = await get<{ items: Message[]; nextCursor: string | null }>(base, { before: cursor.current, limit: 100 });
      cursor.current = res.nextCursor;
      qc.setQueryData<Message[]>(key, (old) => mergeMessages(old ?? [], res.items));
      i += 1;
    }
    return found(qc.getQueryData<Message[]>(key) ?? []);
  };

  return { ...query, messages: query.data ?? [], loadOlder, loadUntil, hasOlder: () => !!cursor.current, poll };
}

/** Reactions: set (replaces mine) or remove; the list updates right away and then with the server's answer. */
export function useReactMessage(roomId: string, meId?: string) {
  const qc = useQueryClient();
  const key = qk.messages(roomId, false);
  return useMutation({
    mutationFn: (r: { messageId: string; kind: ReactionKind; value: string } | { messageId: string; remove: true }) =>
      'remove' in r
        ? del<{ message: Message }>(`/v1/rooms/${roomId}/messages/${r.messageId}/reaction`)
        : put<{ message: Message }>(`/v1/rooms/${roomId}/messages/${r.messageId}/reaction`, { kind: r.kind, value: r.value }),
    onMutate: (r) => {
      if (!meId) return;
      qc.setQueryData<Message[]>(key, (old) =>
        (old ?? []).map((m) => {
          if (m.id !== r.messageId) return m;
          let groups = (m.reactions ?? []).map((g) => (g.userIds.includes(meId) ? { ...g, count: g.count - 1, mine: false, userIds: g.userIds.filter((u) => u !== meId) } : g)).filter((g) => g.count > 0);
          if (!('remove' in r)) {
            const ex = groups.find((g) => g.kind === r.kind && g.value === r.value);
            groups = ex ? groups.map((g) => (g === ex ? { ...g, count: g.count + 1, mine: true, userIds: [...g.userIds, meId] } : g)) : [...groups, { kind: r.kind, value: r.value, count: 1, mine: true, userIds: [meId] }];
          }
          return { ...m, reactions: groups };
        }),
      );
    },
    onSuccess: (res) => qc.setQueryData<Message[]>(key, (old) => (old ?? []).map((m) => (m.id === res.message.id ? { ...res.message, clientId: m.clientId } : m))),
  });
}

export function useSearchMessages(roomId: string, q: string, page: number) {
  return useQuery({
    queryKey: ['room', roomId, 'search', q, page],
    queryFn: ({ signal }) => get<Paginated<Message>>(`/v1/rooms/${roomId}/messages/search`, { q, page, pageSize: 20 }, signal),
    enabled: q.trim().length >= 2,
    placeholderData: keepPreviousData,
  });
}

export interface SendResult {
  message: Message;
  moderation: { flagged: boolean; categories: string[]; masked: boolean; warning: string | null };
}

export function useSendMessage(roomId: string, me: User | undefined) {
  const qc = useQueryClient();
  const key = qk.messages(roomId, false);
  return useMutation({
    mutationFn: (input: { kind: 'text' | 'image' | 'game' | 'sticker' | 'arcade' | 'link' | 'voice' | 'gif'; gifId?: string; gifQuery?: string; replyToId?: string; body?: string; mediaId?: string; gameId?: string; arcadeId?: string; url?: string; sticker?: string; stickerId?: string; stickerPackId?: string; audioMediaId?: string; soundId?: string; voiceEffect?: VoiceEffect; clientId: string; preview?: Partial<Message> }) => {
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
export function usePlayReport(childId: string | null, days: 7 | 30) {
  return useQuery({ queryKey: ['parent', 'plays', 'report', childId, days], queryFn: () => get<KidPlayReport>(`/v1/parent/children/${childId}/plays/report`, { days }), enabled: !!childId });
}

export function usePlays(childId: string | null, q: { page: number; pageSize: number; order: 'asc' | 'desc'; kind?: PlayKind | '' }) {
  return useQuery({
    queryKey: ['parent', 'plays', 'list', childId, q],
    queryFn: () => get<Paginated<PlayRow>>(`/v1/parent/children/${childId}/plays`, { page: q.page, pageSize: q.pageSize, sort: 'playedAt', order: q.order, kind: q.kind || undefined }),
    enabled: !!childId,
    placeholderData: keepPreviousData,
  });
}

export function useChildren() {
  return useQuery({ queryKey: ['parent', 'children'], queryFn: async () => (await get<{ items: ChildWithSettings[] }>('/v1/parent/children')).items });
}

export interface Guardian {
  id: string;
  displayName: string;
  avatarUrl: string | null;
  since: string;
  isMe: boolean;
}

/** Adults who follow a child (`GET /v1/parent/children/:id/guardians`). */
export function useGuardians(childId: string) {
  return useQuery({
    queryKey: ['parent', 'children', childId, 'guardians'],
    queryFn: async () => (await get<{ items: Guardian[] }>(`/v1/parent/children/${childId}/guardians`)).items,
  });
}

/** Permanently deletes one of my children's accounts (`DELETE /v1/parent/children/:id`). */
export function useDeleteChild() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (childId: string) => del<{ ok: true }>(`/v1/parent/children/${childId}`, { confirm: 'ELIMINAR' }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['parent'] });
      qc.invalidateQueries({ queryKey: qk.me });
    },
  });
}

/** Permanently deletes my (adult) account (`DELETE /v1/me`). The caller signs out afterwards. */
export function useDeleteAccount() {
  return useMutation({ mutationFn: () => del<DeleteAccountResult>('/v1/me', { confirm: 'ELIMINAR' }) });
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
    onSuccess: (settings) => {
      // right away: the next change (e.g. blocking another friend) builds on these lists
      qc.setQueryData<ChildWithSettings[]>(['parent', 'children'], (old) => old?.map((k) => (k.id === childId ? { ...k, settings } : k)));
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

// ---------- Profile & presence ----------
/** Presence of everyone I may see (kids: friends; parents: their kids). Light poll every 30 s. */
export function usePresence(enabled = true) {
  const auth = useAuthApi();
  return useQuery({
    queryKey: ['presence'],
    queryFn: async () => {
      const res = await get<{ items: Presence[] }>('/v1/presence');
      return new Map(res.items.map((p) => [p.userId, p]));
    },
    enabled: enabled && auth.isSignedIn,
    staleTime: 20_000,
    refetchInterval: 30_000,
    refetchIntervalInBackground: false,
  });
}

export function useUpdateProfile() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: ProfilePatch) => patch<{ me: Me; nameRequest: ProfileChange | null }>('/v1/me/profile', input),
    onSuccess: (res) => {
      qc.setQueryData(qk.me, res.me);
      qc.invalidateQueries({ queryKey: qk.rooms });
    },
  });
}

export function useProfileChanges(childId: string | undefined, page = 1) {
  return useQuery({
    queryKey: ['parent', 'profile-changes', childId, page],
    queryFn: () => get<Paginated<ProfileChange>>(`/v1/parent/children/${childId}/profile-changes`, { page, pageSize: 10 }),
    enabled: !!childId,
    placeholderData: keepPreviousData,
  });
}

export function usePendingProfileChanges(enabled = true) {
  return useQuery({
    queryKey: ['parent', 'profile-changes', 'pending'],
    queryFn: async () => (await get<{ items: ProfileChange[] }>('/v1/parent/profile-changes/pending')).items,
    enabled,
  });
}

export function useResolveProfileChange() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, approve }: { id: string; approve: boolean }) => post<ProfileChange>(`/v1/parent/profile-changes/${id}/resolve`, { approve }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['parent', 'profile-changes'] });
      qc.invalidateQueries({ queryKey: ['parent', 'children'] });
      qc.invalidateQueries({ queryKey: qk.me });
    },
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
export function useAdminTermPacks() {
  return useQuery({ queryKey: ['admin', 'terms', 'packs'], queryFn: () => get<{ items: TermPack[] }>('/v1/admin/terms/packs') });
}

// ───────── Avatar 3D y skins ─────────
export const avatarKeys = {
  mine: ['avatar', 'me'] as const,
  user: (id: string) => ['avatar', 'user', id] as const,
  skins: (scope: string, page = 1) => ['skins', scope, page] as const,
  skin: (id: string) => ['skin', id] as const,
  childSkins: (childId: string, page = 1) => ['skins', 'child', childId, page] as const,
};

export function useMyAvatar() {
  return useQuery({ queryKey: avatarKeys.mine, queryFn: () => get<import('@/lib/api-types').AvatarProfile>('/v1/avatar'), staleTime: 60_000 });
}

export function useUserAvatar(userId: string | undefined) {
  return useQuery({
    queryKey: avatarKeys.user(userId ?? ''),
    queryFn: () => get<import('@/lib/api-types').AvatarProfile>(`/v1/users/${userId}/avatar`),
    enabled: !!userId,
    staleTime: 60_000,
  });
}

export function useSaveAvatar() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: { config: import('@/lib/api-types').AvatarConfig; snapshotMediaId?: string | null }) => put<import('@/lib/api-types').AvatarProfile>('/v1/avatar', input),
    onSuccess: (data) => {
      qc.setQueryData(avatarKeys.mine, data);
      qc.invalidateQueries({ queryKey: qk.me });
    },
  });
}

export function useSkins(scope: 'mine' | 'saved' | 'friends', page = 1, pageSize = 30) {
  return useQuery({
    queryKey: avatarKeys.skins(scope, page),
    queryFn: () => get<Paginated<import('@/lib/api-types').Skin>>('/v1/skins', { scope, page, pageSize }),
    placeholderData: keepPreviousData,
  });
}

export function useSkin(id: string | undefined) {
  return useQuery({ queryKey: avatarKeys.skin(id ?? ''), queryFn: () => get<import('@/lib/api-types').Skin>(`/v1/skins/${id}`), enabled: !!id, retry: false });
}

export function useChildSkins(childId: string, page = 1) {
  return useQuery({
    queryKey: avatarKeys.childSkins(childId, page),
    queryFn: () => get<Paginated<import('@/lib/api-types').Skin>>(`/v1/parent/children/${childId}/skins`, { page, pageSize: 24 }),
    placeholderData: keepPreviousData,
  });
}

export function useSkinMutations() {
  const qc = useQueryClient();
  const refresh = () => {
    qc.invalidateQueries({ queryKey: ['skins'] });
    qc.invalidateQueries({ queryKey: ['skin'] });
  };
  type SkinT = import('@/lib/api-types').Skin;
  return {
    create: useMutation({
      mutationFn: (input: { name: string; mediaId: string; source: SkinT['source']; shared?: boolean }) => post<SkinT>('/v1/skins', input),
      onSuccess: refresh,
    }),
    update: useMutation({
      mutationFn: ({ id, ...input }: { id: string; name?: string; shared?: boolean; mediaId?: string }) => patch<SkinT>(`/v1/skins/${id}`, input),
      onSuccess: refresh,
    }),
    remove: useMutation({
      mutationFn: (id: string) => del<void>(`/v1/skins/${id}`),
      onSuccess: () => {
        refresh();
        qc.invalidateQueries({ queryKey: avatarKeys.mine });
      },
    }),
    save: useMutation({ mutationFn: (id: string) => post<SkinT>(`/v1/skins/${id}/save`), onSuccess: refresh }),
    unsave: useMutation({ mutationFn: (id: string) => del<{ ok: true }>(`/v1/skins/${id}/save`), onSuccess: refresh }),
    send: useMutation({
      mutationFn: ({ id, roomId }: { id: string; roomId: string }) => post<{ message: Message }>(`/v1/skins/${id}/send`, { roomId }),
      onSuccess: (_d, v) => {
        qc.invalidateQueries({ queryKey: qk.rooms });
        qc.invalidateQueries({ queryKey: ['messages', v.roomId] });
      },
    }),
  };
}

// ---------- Chat extras: edit/delete, polls, buzz, antispam ----------
function patchCachedMessage(qc: ReturnType<typeof useQueryClient>, roomId: string, msg: Message) {
  qc.setQueryData<Message[]>(qk.messages(roomId, false), (old) => (old ?? []).map((m) => (m.id === msg.id ? { ...msg, clientId: m.clientId } : m)));
}

export function useEditMessage(roomId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, body }: { id: string; body: string }) => patch<SendResult>(`/v1/rooms/${roomId}/messages/${id}`, { body }),
    onSuccess: (res) => patchCachedMessage(qc, roomId, res.message),
  });
}

export function useDeleteMessage(roomId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, scope }: { id: string; scope: 'all' | 'me' }) => del<{ ok: true; message: Message | null }>(`/v1/rooms/${roomId}/messages/${id}?scope=${scope}`),
    onSuccess: (res, { id, scope }) => {
      if (scope === 'me') qc.setQueryData<Message[]>(qk.messages(roomId, false), (old) => (old ?? []).filter((m) => m.id !== id));
      else if (res.message) patchCachedMessage(qc, roomId, res.message);
      qc.invalidateQueries({ queryKey: qk.rooms });
    },
  });
}

export interface PollDraft {
  question: string;
  options: string[];
  multiple: boolean;
  anonymous: boolean;
  closesAt?: string;
}

export function useCreatePoll(roomId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: PollDraft & { clientId: string }) => post<SendResult>(`/v1/rooms/${roomId}/polls`, input),
    onSuccess: (res, input) => {
      qc.setQueryData<Message[]>(qk.messages(roomId, false), (old) => mergeMessages(old ?? [], [{ ...res.message, clientId: input.clientId }]));
      qc.invalidateQueries({ queryKey: qk.rooms });
    },
  });
}

export function useVotePoll(roomId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, optionIds }: { id: string; optionIds: string[] }) => post<Message>(`/v1/rooms/${roomId}/polls/${id}/vote`, { optionIds }),
    onSuccess: (msg) => patchCachedMessage(qc, roomId, msg),
  });
}

export function useClosePoll(roomId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => post<Message>(`/v1/rooms/${roomId}/polls/${id}/close`),
    onSuccess: (msg) => patchCachedMessage(qc, roomId, msg),
  });
}

export function useSendBuzz(roomId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ clientId, style }: { clientId: string; style?: string }) => post<{ message: Message }>(`/v1/rooms/${roomId}/buzz`, { clientId, style }),
    onSuccess: (res, { clientId }) => {
      qc.setQueryData<Message[]>(qk.messages(roomId, false), (old) => mergeMessages(old ?? [], [{ ...res.message, clientId }]));
      qc.invalidateQueries({ queryKey: qk.rooms });
    },
  });
}

/** Seconds to wait from a 429 (`slow_down` antispam or `rate_limited` with retryAfterSec), else null. */
export function retryAfterOf(e: unknown): number | null {
  if (!(e instanceof ApiError) || e.status !== 429) return null;
  const d = e.details as Partial<SlowDownDetails> | undefined;
  return typeof d?.retryAfterSec === 'number' ? d.retryAfterSec : null;
}

/** Taller de juegos: idea (or change request on `base`) → validated game spec. 503 = AI off (the app falls back to its local generator). */
export function useGenerateGame() {
  return useMutation({
    mutationFn: (input: GenerateGameInput) => post<GenerateGameResult>('/v1/creator/games/generate', input),
  });
}

// ───────────────────────── shared creations (Taller games + Mundo Pandi worlds) ─────────────────────────
type Creation = import('@/lib/api-types').Creation;
type CreationKind = import('@/lib/api-types').CreationKind;

export const creationKeys = {
  all: ['creations'] as const,
  list: (scope: string, kind: string, page: number) => ['creations', 'list', scope, kind, page] as const,
  one: (id: string) => ['creations', 'one', id] as const,
  child: (childId: string, page: number) => ['creations', 'child', childId, page] as const,
};

export function useCreations(scope: 'mine' | 'friends', kind: CreationKind, page = 1, pageSize = 24, enabled = true) {
  return useQuery({
    queryKey: creationKeys.list(scope, kind, page),
    queryFn: () => get<Paginated<Creation>>('/v1/creations', { scope, kind, page, pageSize }),
    placeholderData: keepPreviousData,
    enabled,
  });
}

export function useCreation(id: string | undefined) {
  return useQuery({ queryKey: creationKeys.one(id ?? ''), queryFn: () => get<Creation>(`/v1/creations/${id}`), enabled: !!id, retry: false });
}

export function useChildCreations(childId: string, page = 1) {
  return useQuery({
    queryKey: creationKeys.child(childId, page),
    queryFn: () => get<Paginated<Creation>>(`/v1/parent/children/${childId}/creations`, { page, pageSize: 12 }),
    placeholderData: keepPreviousData,
  });
}

/** Like / unlike with an optimistic update on every cached list and on the detail. */
export function useLikeCreation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, like }: { id: string; like: boolean }) =>
      like ? post<import('@/lib/api-types').CreationLikeResult>(`/v1/creations/${id}/like`) : del<import('@/lib/api-types').CreationLikeResult>(`/v1/creations/${id}/like`),
    onMutate: ({ id, like }) => {
      const bump = (c: Creation): Creation => (c.id === id && c.liked !== like ? { ...c, liked: like, likeCount: Math.max(0, c.likeCount + (like ? 1 : -1)) } : c);
      qc.setQueriesData<Paginated<Creation>>({ queryKey: ['creations', 'list'] }, (old) => (old ? { ...old, items: old.items.map(bump) } : old));
      qc.setQueryData<Creation>(creationKeys.one(id), (old) => (old ? bump(old) : old));
    },
    onError: () => qc.invalidateQueries({ queryKey: creationKeys.all }),
  });
}

// ───────────────────────── Desfile de skins ─────────────────────────
export const paradeKeys = {
  all: ['parade'] as const,
  today: ['parade', 'today'] as const,
  entries: (day: string, page: number) => ['parade', 'entries', day, page] as const,
};

export function useParadeToday(enabled = true) {
  return useQuery({ queryKey: paradeKeys.today, queryFn: () => get<import('@/lib/api-types').ParadeToday>('/v1/parade/today'), enabled, staleTime: 30_000 });
}

/** Looks of my circle for a day ('' = today). */
export function useParadeEntries(day: string, page = 1, enabled = true) {
  return useQuery({
    queryKey: paradeKeys.entries(day, page),
    queryFn: () => get<import('@/lib/api-types').ParadeEntries>(`/v1/parade/entries?page=${page}&pageSize=50&order=asc${day ? `&day=${day}` : ''}`),
    enabled,
    staleTime: 15_000,
  });
}

export function useEnterParade() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => post<import('@/lib/api-types').ParadeEnterResult>('/v1/parade/entries', {}),
    onSuccess: () => qc.invalidateQueries({ queryKey: paradeKeys.all }),
  });
}

export function useVoteParade() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (v: { id: string; stars: number }) => put<import('@/lib/api-types').ParadeVoteResult>(`/v1/parade/entries/${v.id}/vote`, { stars: v.stars }),
    onSuccess: () => qc.invalidateQueries({ queryKey: paradeKeys.all }),
  });
}

// ───────────────────────── clubs ─────────────────────────
export const clubKeys = {
  all: ['clubs'] as const,
  me: ['clubs', 'me'] as const,
  board: (page: number) => ['clubs', 'board', page] as const,
  child: (childId: string) => ['clubs', 'child', childId] as const,
};

export function useMyClub(enabled = true) {
  return useQuery({ queryKey: clubKeys.me, queryFn: () => get<import('@/lib/api-types').MyClub>('/v1/clubs/me'), enabled, staleTime: 20_000 });
}

export function useClubLeaderboard(page = 1, enabled = true) {
  return useQuery({
    queryKey: clubKeys.board(page),
    queryFn: () => get<import('@/lib/api-types').ClubLeaderboard>('/v1/clubs/leaderboard', { page, pageSize: 20 }),
    placeholderData: keepPreviousData,
    enabled,
  });
}

export function useChildClub(childId: string) {
  return useQuery({ queryKey: clubKeys.child(childId), queryFn: () => get<import('@/lib/api-types').ChildClub>(`/v1/parent/children/${childId}/club`) });
}

export function useClubMutations() {
  const qc = useQueryClient();
  const done = () => qc.invalidateQueries({ queryKey: clubKeys.all });
  type Detail = import('@/lib/api-types').ClubDetail;
  type Input = import('@/lib/api-types').ClubInput;
  return {
    create: useMutation({ mutationFn: (input: Input) => post<Detail>('/v1/clubs', input), onSuccess: done }),
    update: useMutation({ mutationFn: ({ id, ...input }: Partial<Input> & { id: string }) => patch<Detail>(`/v1/clubs/${id}`, input), onSuccess: done }),
    remove: useMutation({ mutationFn: (id: string) => del<void>(`/v1/clubs/${id}`), onSuccess: done }),
    invite: useMutation({ mutationFn: ({ id, userId }: { id: string; userId: string }) => post<Detail>(`/v1/clubs/${id}/invite`, { userId }), onSuccess: done }),
    accept: useMutation({ mutationFn: (id: string) => post<Detail>(`/v1/clubs/${id}/accept`), onSuccess: done }),
    decline: useMutation({ mutationFn: (id: string) => post<{ ok: boolean }>(`/v1/clubs/${id}/decline`), onSuccess: done }),
    leave: useMutation({ mutationFn: (id: string) => post<{ ok: boolean }>(`/v1/clubs/${id}/leave`), onSuccess: done }),
    kick: useMutation({ mutationFn: ({ id, userId }: { id: string; userId: string }) => del<Detail>(`/v1/clubs/${id}/members/${userId}`), onSuccess: done }),
  };
}

export { del, get, patch, post, put };

// ───────────────────────── Filtros de videollamada ─────────────────────────
const filterKeys = { all: ['filters'] as const, list: (scope: string) => ['filters', 'list', scope] as const, shares: (id: string) => ['filters', 'shares', id] as const };

export function useCallFilters(scope: 'all' | 'mine' | 'shared' = 'all', enabled = true) {
  return useQuery({
    queryKey: filterKeys.list(scope),
    queryFn: () => get<Paginated<import('@/lib/api-types').CallFilter>>('/v1/filters', { scope, pageSize: 50 }),
    enabled,
  });
}

export function useSaveFilter() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, cover, recipe }: { id?: string; cover: string; recipe: import('@/features/call/filters/recipe').Recipe }) =>
      id ? put<import('@/lib/api-types').CallFilter>(`/v1/filters/${id}`, { cover, recipe }) : post<import('@/lib/api-types').CallFilter>('/v1/filters', { cover, recipe }),
    onSuccess: () => qc.invalidateQueries({ queryKey: filterKeys.all }),
  });
}

export function useDeleteFilter() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => del<{ ok: true }>(`/v1/filters/${id}`),
    onSuccess: () => qc.invalidateQueries({ queryKey: filterKeys.all }),
  });
}

export function useFilterShares(id: string | undefined) {
  return useQuery({ queryKey: filterKeys.shares(id ?? ''), queryFn: () => get<{ userIds: string[] }>(`/v1/filters/${id}/shares`), enabled: !!id });
}

export function useShareFilter() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, userIds }: { id: string; userIds: string[] }) => post<{ shared: number; sharedCount: number }>(`/v1/filters/${id}/share`, { userIds }),
    onSuccess: () => qc.invalidateQueries({ queryKey: filterKeys.all }),
  });
}
