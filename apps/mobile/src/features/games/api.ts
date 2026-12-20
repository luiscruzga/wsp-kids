import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback } from 'react';

import { api, get, post } from '@/lib/api';
import type { ExternalGameSource, Game, GameResult, GameSearchResponse } from '@/lib/api-types';
import type { PreparedImage } from '@/lib/media';

export type SearchSource = 'all' | 'pandi' | ExternalGameSource;
export type TrendingSource = 'pandi' | ExternalGameSource;

export const SOURCE_META: Record<string, { label: string; emoji: string; color: string }> = {
  pandi: { label: 'Pandi', emoji: '🐼', color: '#FF6B3D' },
  manual: { label: 'Agregado', emoji: '✍️', color: '#B9A6FF' },
  roblox: { label: 'Roblox', emoji: '🟥', color: '#E2231A' },
  steam: { label: 'Steam', emoji: '🎮', color: '#1B2838' },
  appstore: { label: 'Celular', emoji: '📱', color: '#4DA8FF' },
};

export const PLATFORM_LABEL: Record<Game['platform'], string> = {
  roblox: 'Roblox',
  minecraft: 'Minecraft',
  mobile: 'Celular',
  pc: 'PC',
  console: 'Consola',
  other: 'Otro',
};

/** Live search across the catalog and the stores (kid-safe filtered by the API). */
export function useGameSearch(q: string, source: SearchSource, enabled = true) {
  const term = q.trim();
  return useQuery({
    queryKey: ['games', 'search', term, source],
    queryFn: ({ signal }) => get<GameSearchResponse>('/v1/games/search', { q: term, source, limit: 24 }, signal),
    enabled: enabled && term.length >= 2,
    placeholderData: keepPreviousData,
    staleTime: 5 * 60_000,
  });
}

export function useTrending(source: TrendingSource, limit = 16) {
  return useQuery({
    queryKey: ['games', 'trending', source, limit],
    queryFn: async ({ signal }) => (await get<{ items: GameResult[] }>('/v1/games/trending', { source, limit }, signal)).items,
    staleTime: 30 * 60_000,
    retry: 1,
  });
}

export function resultFromGame(g: Game): GameResult {
  return {
    id: g.id,
    inCatalog: true,
    source: g.source ?? 'pandi',
    externalId: g.externalId ?? null,
    name: g.name,
    platform: g.platform,
    thumbnailUrl: g.thumbnailUrl,
    url: g.url,
    genre: g.genre,
    minAge: g.minAge,
    contentRating: g.contentRating ?? null,
    recommendCount: g.recommendCount,
  };
}

/** Turns a search/trending result into a catalog Game (imports it from its store if needed). */
export function useEnsureGame() {
  const qc = useQueryClient();
  return useCallback(
    async (r: GameResult): Promise<Game> => {
      if (r.inCatalog) {
        const cached = qc.getQueryData<Game>(['game', r.id]);
        if (cached) return cached;
        // catalog results carry everything a card needs
        return { id: r.id, name: r.name, platform: r.platform, robloxPlaceId: null, url: r.url, thumbnailUrl: r.thumbnailUrl, genre: r.genre, minAge: r.minAge, description: null, isCurated: false, recommendCount: r.recommendCount ?? 0, source: r.source, externalId: r.externalId, contentRating: r.contentRating };
      }
      const g = await post<Game>('/v1/games/import', { source: r.source, externalId: r.externalId });
      qc.setQueryData(['game', g.id], g);
      qc.invalidateQueries({ queryKey: ['games'] });
      return g;
    },
    [qc],
  );
}

/** Upload an image whose URL must be permanent (room icons, wallpapers, game covers). */
export function uploadPublicImage(img: PreparedImage): Promise<{ id: string; url: string }> {
  return api('/v1/media', { method: 'POST', body: { dataBase64: img.base64, mime: img.mime, width: img.width, height: img.height, avatar: true } });
}

export function addManualGame(input: { name: string; platform: Game['platform']; url?: string; mediaId?: string; robloxPlaceId?: string }) {
  return post<Game>('/v1/games', input);
}
