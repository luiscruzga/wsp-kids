import type { LinkPlatform } from '@/lib/api-types';
import { palette } from '@/theme/tokens';

/** Platforms a video/link can be shared from (same allowlist as the API, services/links.ts). */
export const PLATFORMS: Record<LinkPlatform, { label: string; emoji: string; color: string; host: RegExp }> = {
  tiktok: { label: 'TikTok', emoji: '🎵', color: palette.ink, host: /^(?:www\.|m\.|vm\.|vt\.)?tiktok\.com$/i },
  instagram: { label: 'Instagram', emoji: '📸', color: palette.bubblegum, host: /^(?:www\.)?instagram\.com$/i },
  youtube: { label: 'YouTube', emoji: '▶️', color: palette.danger, host: /^(?:www\.|m\.|music\.)?(?:youtube\.com|youtu\.be)$/i },
  spotify: { label: 'Spotify', emoji: '🎧', color: palette.mint, host: /^(?:open\.)?spotify\.com$|^spotify\.link$/i },
  roblox: { label: 'Roblox', emoji: '🟥', color: palette.sky, host: /^(?:www\.)?roblox\.com$/i },
};

/** First URL in a text that belongs to an allowed platform (pasted or shared from another app). */
export function findSharedUrl(text: string): string | null {
  const re = /\bhttps?:\/\/[^\s<>"']+/gi;
  for (const m of text.matchAll(re)) {
    const url = m[0].replace(/[).,!?¡¿]+$/, '');
    try {
      const host = new URL(url).hostname;
      if (Object.values(PLATFORMS).some((p) => p.host.test(host))) return url;
    } catch {
      /* not a URL */
    }
  }
  return null;
}
