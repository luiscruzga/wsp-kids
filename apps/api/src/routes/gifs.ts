import { Hono } from 'hono';
import { z } from 'zod';
import { and, count, desc, eq, gt, isNull, sql } from 'drizzle-orm';
import type { DB } from '../db/client.js';
import { messages } from '../db/schema.js';
import { env } from '../env.js';
import { gifUrl } from '../services/serialize.js';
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

/** What a GIF message keeps (URLs are rebuilt from the id, see serialize.gifUrl). */
export interface GifInfo {
  id: string;
  width: number;
  height: number;
  title: string;
}

const verified = new Map<string, { exp: number; gif: GifInfo | null }>();

/** Looks a GIF up on Giphy: it must exist and be rating G (kids can't sneak in other GIFs by id). */
export async function lookupGif(id: string): Promise<GifInfo | null> {
  if (!env.giphyApiKey || !/^[A-Za-z0-9]{5,40}$/.test(id)) return null;
  const hit = verified.get(id);
  if (hit && hit.exp > Date.now()) return hit.gif;
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 4000);
  try {
    const res = await fetchImpl(`https://api.giphy.com/v1/gifs/${id}?${new URLSearchParams({ api_key: env.giphyApiKey })}`, { signal: ctrl.signal, headers: { Accept: 'application/json' } });
    if (!res.ok) return null;
    const json = (await res.json()) as { data?: GiphyGif };
    const d = json.data;
    const ok = d?.id === id && (d.rating ?? 'g') === 'g';
    const full = d?.images?.fixed_width;
    const gif = ok ? { id, width: Number(full?.width) || 200, height: Number(full?.height) || 200, title: d!.title?.trim().slice(0, 80) ?? '' } : null;
    if (verified.size > 1000) verified.delete(verified.keys().next().value!);
    verified.set(id, { exp: Date.now() + 24 * 3600_000, gif });
    return gif;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

export const verifyGif = async (id: string) => !!(await lookupGif(id));

/** Search terms suggested before anyone types (filled up with Pandi's popular searches). */
export const DEFAULT_GIF_SEARCHES = ['jaja', 'hola', 'gracias', 'feliz', 'wow', 'bailar', 'gatito', 'perrito', 'abrazo', 'cumpleaños', 'buenas noches', 'fútbol'];

/** Normalizes a search for counting it ("Gatito " → "gatito"); null when it isn't worth suggesting. */
export function normalizeGifQuery(q: string | undefined): string | null {
  const t = (q ?? '').trim().toLowerCase().replace(/\s+/g, ' ');
  if (t.length < 2 || t.length > 40 || analyze(t).flagged) return null;
  return t;
}

async function giphyList(term: string): Promise<GifItem[] | null> {
  const key = term.toLowerCase();
  const hit = cache.get(key);
  if (hit && hit.exp > Date.now()) return hit.items;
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
    if (!res.ok) return null;
    const json = (await res.json()) as { data?: GiphyGif[] };
    const items = mapGiphy(json.data ?? []);
    if (cache.size > 300) cache.delete(cache.keys().next().value!);
    cache.set(key, { exp: Date.now() + CACHE_MS, items });
    return items;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

let popularCache: { exp: number; terms: string[] } | null = null;
/** Tests only. */
export function resetPopularGifSearches() {
  popularCache = null;
}

/** Searches that ended in a GIF being sent, across Pandi, last 30 days (cached 10 min). */
async function popularSearches(db: DB): Promise<string[]> {
  if (popularCache && popularCache.exp > Date.now()) return popularCache.terms;
  const q = sql<string>`${messages.meta}->>'gifQuery'`;
  const rows = await db
    .select({ term: q, n: count() })
    .from(messages)
    .where(and(eq(messages.kind, 'gif'), gt(messages.createdAt, new Date(Date.now() - 30 * 86400_000)), sql`${messages.meta}->>'gifQuery' is not null`))
    .groupBy(q)
    .orderBy(desc(count()))
    .limit(12);
  const terms = [...new Set([...rows.map((r) => r.term).filter((t) => t && !analyze(t).flagged), ...DEFAULT_GIF_SEARCHES])].slice(0, 12);
  popularCache = { exp: Date.now() + CACHE_MS, terms };
  return terms;
}

/** The GIFs this person sends the most (their last 300 GIF messages). */
async function frequentGifs(db: DB, userId: string): Promise<GifItem[]> {
  const rows = await db
    .select({ meta: messages.meta })
    .from(messages)
    .where(and(eq(messages.senderId, userId), eq(messages.kind, 'gif'), isNull(messages.deletedAt)))
    .orderBy(desc(messages.createdAt))
    .limit(300);
  const tally = new Map<string, { gif: GifInfo; n: number; order: number }>();
  rows.forEach((r, i) => {
    const g = r.meta?.gif;
    if (!g) return;
    const cur = tally.get(g.id);
    if (cur) cur.n += 1;
    else tally.set(g.id, { gif: g, n: 1, order: i });
  });
  return [...tally.values()]
    .sort((a, b) => b.n - a.n || a.order - b.order)
    .slice(0, 12)
    .map(({ gif }) => ({ id: gif.id, previewUrl: gifUrl(gif.id), url: gifUrl(gif.id), width: gif.width, height: gif.height, title: gif.title }));
}

export const gifRoutes = new Hono<AppEnv>();

gifRoutes.get('/gifs', rateLimit('gifs', 30, 60_000), async (c) => {
  const { q } = query(c, z.object({ q: z.string().trim().max(50).optional() }));
  if (!env.giphyApiKey) return c.json({ enabled: false, items: [] });
  const term = q ?? '';
  if (term && analyze(term).flagged) return c.json({ enabled: true, items: [] });
  return c.json({ enabled: true, items: (await giphyList(term)) ?? [] });
});

/** What the GIF picker shows before searching: my frequent GIFs, popular searches and trending. */
gifRoutes.get('/gifs/home', rateLimit('gifs', 30, 60_000), async (c) => {
  if (!env.giphyApiKey) return c.json({ enabled: false, frequent: [], popularSearches: [], trending: [] });
  const db = c.get('db');
  const [frequent, popular, trending] = await Promise.all([frequentGifs(db, c.get('user').id), popularSearches(db), giphyList('')]);
  return c.json({ enabled: true, frequent, popularSearches: popular, trending: trending ?? [] });
});
