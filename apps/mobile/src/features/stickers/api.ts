import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useSyncExternalStore } from 'react';
import { Platform } from 'react-native';

import { api, del, get, post, put } from '@/lib/api';
import type { CustomSticker, Paginated, StickerFavorite, StickerPack, VoiceEffect } from '@/lib/api-types';
import { prefs } from '@/lib/storage';

export const stickerKeys = {
  packs: ['stickers', 'packs'] as const,
  pack: (id: string) => ['stickers', 'pack', id] as const,
  favorites: ['stickers', 'favorites'] as const,
};

/** What the composer sends for a `kind: 'sticker'` message. */
export interface StickerSend {
  sticker?: string;
  stickerId?: string;
  stickerPackId?: string;
  audioMediaId?: string;
  soundId?: string;
  voiceEffect?: VoiceEffect;
  /** optimistic preview only */
  preview?: { imageUrl?: string; audioUrl?: string; durationMs?: number };
}

export function useStickerPacks(enabled = true) {
  return useQuery({
    queryKey: stickerKeys.packs,
    queryFn: async () => (await get<Paginated<StickerPack>>('/v1/stickers/packs', { pageSize: 50 })).items,
    enabled,
    staleTime: 5 * 60_000,
  });
}

export function useStickerPack(id: string | undefined, enabled = true) {
  return useQuery({ queryKey: stickerKeys.pack(id ?? ''), queryFn: () => get<StickerPack>(`/v1/stickers/packs/${id}`), enabled: !!id && enabled, staleTime: 5 * 60_000, retry: false });
}

export function useStickerFavorites(enabled = true) {
  return useQuery({
    queryKey: stickerKeys.favorites,
    queryFn: async () => (await get<Paginated<StickerFavorite>>('/v1/stickers/favorites', { pageSize: 50 })).items,
    enabled,
    staleTime: 5 * 60_000,
  });
}

export function useToggleFavorite() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (v: { ref: string; favorite: boolean; sticker?: CustomSticker | null }) => put<{ ok: boolean; favorite: boolean }>('/v1/stickers/favorites', { ref: v.ref, favorite: v.favorite }),
    onMutate: (v) => {
      qc.setQueryData<StickerFavorite[]>(stickerKeys.favorites, (old = []) =>
        v.favorite ? [{ ref: v.ref, createdAt: new Date().toISOString(), sticker: v.sticker ?? null }, ...old.filter((f) => f.ref !== v.ref)] : old.filter((f) => f.ref !== v.ref),
      );
    },
    onSettled: () => qc.invalidateQueries({ queryKey: stickerKeys.favorites }),
  });
}

export function useCreatePack() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (v: { name: string; emoji?: string }) => post<StickerPack>('/v1/stickers/packs', v),
    onSuccess: () => qc.invalidateQueries({ queryKey: stickerKeys.packs }),
  });
}

export function useDeletePack() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => del<{ ok: boolean }>(`/v1/stickers/packs/${id}`),
    onSuccess: () => qc.invalidateQueries({ queryKey: stickerKeys.packs }),
  });
}

export function useSavePack() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => post<StickerPack>(`/v1/stickers/packs/${id}/save`),
    onSuccess: (p) => {
      qc.setQueryData(stickerKeys.pack(p.id), p);
      qc.invalidateQueries({ queryKey: stickerKeys.packs });
    },
  });
}

export function useDeleteSticker() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => del<{ ok: boolean }>(`/v1/stickers/${id}`),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: stickerKeys.packs });
      qc.invalidateQueries({ queryKey: stickerKeys.favorites });
    },
  });
}

export function useSaveStickerFromMessage() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (messageId: string) => post<CustomSticker>('/v1/stickers/save', { messageId }),
    onSuccess: () => qc.invalidateQueries({ queryKey: stickerKeys.packs }),
  });
}

/** Upload a 512×512 PNG/WebP (base64, no data: prefix) and create the sticker. */
export function useCreateSticker() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (v: { base64: string; mime: 'image/png' | 'image/webp'; text?: string; emoji?: string; packId?: string }) => {
      const m = await api<{ id: string; url: string }>('/v1/media', { method: 'POST', body: { dataBase64: v.base64, mime: v.mime, width: 512, height: 512, purpose: 'sticker' } });
      return post<CustomSticker>('/v1/stickers', { mediaId: m.id, text: v.text || undefined, emoji: v.emoji, packId: v.packId });
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: stickerKeys.packs }),
  });
}

/** Reads a recorded clip and uploads it as `purpose: 'audio'`. */
export function uploadStickerAudio(uri: string, durationMs: number): Promise<{ id: string; url: string }> {
  return uploadRecording(uri, durationMs);
}

/** Uploads a recording: sticker sound (≤ 5 s) or, with `voiceRoomId`, a voice note for that chat (≤ 2 min). */
export async function uploadRecording(uri: string, durationMs: number, voiceRoomId?: string): Promise<{ id: string; url: string }> {
  let base64: string;
  let mime: string;
  if (Platform.OS === 'web') {
    const blob = await (await fetch(uri)).blob();
    mime = blob.type.split(';')[0] || 'audio/webm';
    base64 = await new Promise<string>((resolve, reject) => {
      const r = new FileReader();
      r.onload = () => resolve(String(r.result).split(',')[1] ?? '');
      r.onerror = () => reject(r.error);
      r.readAsDataURL(blob);
    });
  } else {
    const { File } = await import('expo-file-system');
    base64 = await new File(uri).base64();
    mime = /\.3gp$/i.test(uri) ? 'audio/3gpp' : 'audio/mp4';
  }
  const allowed = ['audio/mp4', 'audio/3gpp', 'audio/webm', 'audio/ogg', 'audio/wav', 'audio/mpeg', 'audio/aac'];
  if (!allowed.includes(mime)) mime = 'audio/webm';
  if (voiceRoomId) return api('/v1/media', { method: 'POST', body: { dataBase64: base64, mime, purpose: 'voice', roomId: voiceRoomId, durationMs: Math.max(100, Math.min(120_000, Math.round(durationMs))) } });
  return api('/v1/media', { method: 'POST', body: { dataBase64: base64, mime, purpose: 'audio', durationMs: Math.max(100, Math.min(5500, Math.round(durationMs))) } });
}

// ---------- recents (device only) ----------
let recents: string[] = [];
const rl = new Set<() => void>();
prefs
  .get('sticker-recents')
  .then((v) => {
    if (v) recents = JSON.parse(v);
    rl.forEach((l) => l());
  })
  .catch(() => {});

export function pushRecentSticker(ref: string) {
  recents = [ref, ...recents.filter((r) => r !== ref)].slice(0, 24);
  prefs.set('sticker-recents', JSON.stringify(recents)).catch(() => {});
  rl.forEach((l) => l());
}

export function useRecentStickers() {
  return useSyncExternalStore(
    (l) => {
      rl.add(l);
      return () => rl.delete(l);
    },
    () => recents,
    () => recents,
  );
}
