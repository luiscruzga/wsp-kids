import { Hono } from 'hono';
import { z } from 'zod';
import { env } from '../env.js';
import { query } from '../lib/http.js';
import { rateLimit } from '../lib/rate-limit.js';
import { analyze } from '../moderation/index.js';
import type { AppEnv } from '../types.js';

export interface GifItem {
  id: string;
  previewUrl: string;
  url: string;
  width: number;
  height: number;
  title: string;
}

interface GiphyImage {
  url?: string;
  webp?: string;
  width?: string;
  height?: string;
}
interface GiphyGif {
  id: string;
  title?: string;
  rating?: string;
  images?: { fixed_width?: GiphyImage; fixed_width_small?: GiphyImage };
}

const CACHE_MS = 10 * 60_000;
const cache = new Map<string, { exp: number; items: GifItem[] }>();

type FetchLike = (url: string, init?: RequestInit) => Promise<Response>;
let fetchImpl: FetchLike = (u, i) => fetch(u, i);
/** Tests only. */
export function setGifFetch(f: FetchLike | null) {
  fetchImpl = f ?? ((u, i) => fetch(u, i));
  cache.clear();
  verified.clear();
}

export function mapGiphy(data: GiphyGif[]): GifItem[] {
  const out: GifItem[] = [];
  for (const g of data) {
    if (g.rating && g.rating !== 'g') continue;
    const full = g.images?.fixed_width;
    const small = g.images?.fixed_width_small ?? full;
    if (!full?.url || !small) continue;
    out.push({
      id: g.id,
      previewUrl: small.webp || small.url || full.url,
      url: full.url,
      width: Number(full.width) || 200,
      height: Number(full.height) || 200,
      title: g.title?.trim() ?? '',
    });
  }
  return out;
}

const verified = new Map<string, { exp: number; ok: boolean }>();

/** GIF reactions: the id must exist on Giphy with rating G (kids can't sneak in other GIFs by id). */
export async function verifyGif(id: string): Promise<boolean> {
  if (!env.giphyApiKey || !/^[A-Za-z0-9]{5,40}$/.test(id)) return false;
  const hit = verified.get(id);
  if (hit && hit.exp > Date.now()) return hit.ok;
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 4000);
  try {
    const res = await fetchImpl(`https://api.giphy.com/v1/gifs/${id}?${new URLSearchParams({ api_key: env.giphyApiKey })}`, { signal: ctrl.signal, headers: { Accept: 'application/json' } });
    if (!res.ok) return false;
    const json = (await res.json()) as { data?: GiphyGif };
    const ok = json.data?.id === id && (json.data.rating ?? 'g') === 'g';
    if (verified.size > 1000) verified.delete(verified.keys().next().value!);
    verified.set(id, { exp: Date.now() + 24 * 3600_000, ok });
    return ok;
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
}

export const gifRoutes = new Hono<AppEnv>();

gifRoutes.get('/gifs', rateLimit('gifs', 30, 60_000), async (c) => {
  const { q } = query(c, z.object({ q: z.string().trim().max(50).optional() }));
  if (!env.giphyApiKey) return c.json({ enabled: false, items: [] });
  const term = q ?? '';
  if (term && analyze(term).flagged) return c.json({ enabled: true, items: [] });
  const key = term.toLowerCase();
  const hit = cache.get(key);
  if (hit && hit.exp > Date.now()) return c.json({ enabled: true, items: hit.items });

  const base = 'https://api.giphy.com/v1/gifs';
  const params = new URLSearchParams({ api_key: env.giphyApiKey, limit: '24', rating: 'g' });
  if (term) {
    params.set('q', term);
    params.set('lang', 'es');
  }
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 4000);
  try {
    const res = await fetchImpl(`${base}/${term ? 'search' : 'trending'}?${params}`, { signal: ctrl.signal, headers: { Accept: 'application/json' } });
    if (!res.ok) return c.json({ enabled: true, items: [] });
    const json = (await res.json()) as { data?: GiphyGif[] };
    const items = mapGiphy(json.data ?? []);
    if (cache.size > 300) cache.delete(cache.keys().next().value!);
    cache.set(key, { exp: Date.now() + CACHE_MS, items });
    return c.json({ enabled: true, items });
  } catch {
    return c.json({ enabled: true, items: [] });
  } finally {
    clearTimeout(timer);
  }
});
