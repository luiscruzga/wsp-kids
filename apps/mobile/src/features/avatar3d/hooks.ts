import { useQuery } from '@tanstack/react-query';
import { useMemo } from 'react';

import type { AvatarConfig } from '@/lib/api-types';
import { api } from '@/lib/api';

import { ATLAS_H, ATLAS_W } from './layout';
import { bytesToBase64, encodePng, fetchPng, type Img } from './pixels';
import { buildTexture } from './texture';

/** Decoded skin atlas from its permanent URL (cached by TanStack Query). */
export function useSkinImg(url: string | null | undefined) {
  return useQuery({
    queryKey: ['skin-img', url],
    queryFn: async () => {
      const img = await fetchPng(url!);
      if (img.w !== ATLAS_W || img.h !== ATLAS_H) throw new Error('Skin con tamaño inválido');
      return img;
    },
    enabled: !!url,
    staleTime: Infinity,
    gcTime: 10 * 60_000,
    retry: 1,
  });
}

export function useAvatarTexture(config: AvatarConfig, skin: Img | null | undefined) {
  return useMemo(() => buildTexture(config, skin ?? null), [config, skin]);
}

/** Uploads an RGBA image as a permanent PNG (media `avatar: true`). */
export async function uploadPng(img: Img): Promise<{ id: string; url: string }> {
  const dataBase64 = bytesToBase64(encodePng(img, 6));
  return api('/v1/media', { method: 'POST', body: { dataBase64, mime: 'image/png', width: img.w, height: img.h, avatar: true } });
}
