/**
 * Family chat: a direct room between a kid and one of their adults (`Room.family`).
 * Either side opens it with POST /v1/rooms { memberIds: [otherId] } (the server reuses the room).
 * Chats and calls there are always allowed, even in quiet hours or with time up.
 */
import { useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useState } from 'react';

import { useToast } from '@/components/ui';
import { post, qk } from '@/hooks/queries';
import { errorMessage } from '@/lib/api';
import type { Room } from '@/lib/api-types';

export function useFamilyChat() {
  const toast = useToast();
  const qc = useQueryClient();
  const [busy, setBusy] = useState<string | null>(null);

  const open = async (userId: string, kind?: 'voice' | 'video') => {
    if (busy) return;
    setBusy(`${userId}:${kind ?? 'chat'}`);
    try {
      const room = await post<Room>('/v1/rooms', { memberIds: [userId] });
      qc.invalidateQueries({ queryKey: qk.rooms });
      if (kind) router.push({ pathname: '/app/call/[id]', params: { id: room.id, kind } });
      else router.push(`/app/chats/${room.id}`);
    } catch (e) {
      toast.error('No se pudo abrir el chat', errorMessage(e));
    } finally {
      setBusy(null);
    }
  };

  /** The whole family's group (created on first use; the server keeps its members in sync). */
  const group = async () => {
    if (busy) return;
    setBusy('group');
    try {
      const room = await post<Room>('/v1/family/group');
      qc.invalidateQueries({ queryKey: qk.rooms });
      qc.invalidateQueries({ queryKey: qk.family });
      router.push(`/app/chats/${room.id}`);
    } catch (e) {
      toast.error('No se pudo abrir el grupo familiar', errorMessage(e));
    } finally {
      setBusy(null);
    }
  };

  return {
    group,
    chat: (userId: string) => open(userId),
    call: (userId: string, kind: 'voice' | 'video') => open(userId, kind),
    /** `${userId}:chat|voice|video` (or 'group') while opening */
    busy,
  };
}
