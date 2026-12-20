/**
 * External game sources (Roblox, Steam, App Store): search, trending, single-game lookup and
 * the kid-safety filters. Everything here runs server side; the client is never trusted.
 *
 * Conventions:
 * - Roblox `externalId` = **universeId** (thumbnails/trending use it). `robloxPlaceId` = rootPlaceId (for the "Jugar" link).
 * - Steam `externalId` = appid. App Store `externalId` = trackId.
 *
 * All fetches time out after 4 s and are cached in memory (per instance).
 */
import { randomUUID } from 'node:crypto';
import { analyze } from '../moderation/index.js';

export const GAME_SOURCES = ['pandi', 'roblox', 'steam', 'appstore', 'manual'] as const;
export type GameSource = (typeof GAME_SOURCES)[number];
export const EXTERNAL_SOURCES = ['roblox', 'steam', 'appstore'] as const;
export type ExternalSource = (typeof EXTERNAL_SOURCES)[number];
export type Platform = 'roblox' | 'minecraft' | 'mobile' | 'pc' | 'console' | 'other';
export type SourceStatus = 'ok' | 'error' | 'skipped';

export interface ExternalGame {
  source: ExternalSource;
  externalId: string;
  name: string;
  platform: Platform;
  thumbnailUrl: string | null;
  url: string | null;
  genre: string | null;
  minAge: number | null;
  contentRating: string | null;
  description: string | null;
  robloxPlaceId: string | null;
  playerCount?: number | null;
}

// ───────────────────────────── infra: fetch DI, timeout, cache, concurrency ─────────────────────────────

type FetchLike = (url: string, init?: RequestInit) => Promise<Response>;
const defaultFetch: FetchLike = (u, i) => fetch(u, i);
let fetchImpl: FetchLike = defaultFetch;

/** Tests inject a fake fetch (no network). Passing null restores the real one. Also clears caches. */
export function setGameSourceFetch(f: FetchLike | null) {
  fetchImpl = f ?? defaultFetch;
  clearGameSourceCaches();
}

const TIMEOUT_MS = 4000;
async function getJson<T>(url: string, init: RequestInit = {}): Promise<T> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
  try {
    const res = await fetchImpl(url, {
      ...init,
      signal: ctrl.signal,
      headers: { Accept: 'application/json', 'User-Agent': 'PandiApp/1.0', ...(init.headers as Record<string, string> | undefined) },
    });
    if (!res.ok) throw new Error(`HTTP ${res.status} ${url.split('?')[0]}`);
    return (await res.json()) as T;
  } finally {
    clearTimeout(timer);
  }
}

class TtlCache<V> {
  private map = new Map<string, { v: V; exp: number }>();
  constructor(private ttlMs: number, private max = 1000) {}
  get(k: string): V | undefined {
    const e = this.map.get(k);
    if (!e) return undefined;
    if (e.exp < Date.now()) {
      this.map.delete(k);
      return undefined;
    }
    return e.v;
  }
  set(k: string, v: V) {
    if (this.map.size >= this.max) this.map.delete(this.map.keys().next().value!);
    this.map.set(k, { v, exp: Date.now() + this.ttlMs });
  }
  clear() {
    this.map.clear();
  }
}

const MIN = 60_000;
const searchCache = new TtlCache<ExternalGame[]>(10 * MIN, 300);
const trendingCache = new TtlCache<ExternalGame[]>(60 * MIN, 20);
const steamDetailsCache = new TtlCache<SteamDetails | null>(24 * 60 * MIN, 3000);
const robloxThumbCache = new TtlCache<string | null>(24 * 60 * MIN, 5000);
const robloxAgeCache = new TtlCache<RobloxAge | null>(24 * 60 * MIN, 5000);

export function clearGameSourceCaches() {
  for (const c of [searchCache, trendingCache, steamDetailsCache, robloxThumbCache, robloxAgeCache]) c.clear();
}

async function cached<V>(cache: TtlCache<V>, key: string, fn: () => Promise<V>): Promise<V> {
  const hit = cache.get(key);
  if (hit !== undefined) return hit;
  const v = await fn();
  cache.set(key, v);
  return v;
}

export async function mapLimit<T, R>(items: T[], limit: number, fn: (item: T, i: number) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let next = 0;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (next < items.length) {
      const i = next++;
      out[i] = await fn(items[i]!, i);
    }
  });
  await Promise.all(workers);
  return out;
}

// ───────────────────────────── helpers ─────────────────────────────

const ENTITIES: Record<string, string> = { '&amp;': '&', '&quot;': '"', '&#39;': "'", '&apos;': "'", '&lt;': '<', '&gt;': '>', '&nbsp;': ' ' };
/** Short plain-text description (first ~220 chars, cut at a sentence/word boundary). */
export function shortText(s: string | null | undefined, max = 220): string | null {
  if (!s) return null;
  let t = s.replace(/<[^>]+>/g, ' ').replace(/&[a-z#0-9]+;/gi, (m) => ENTITIES[m] ?? ' ').replace(/\s+/g, ' ').trim();
  if (!t) return null;
  if (t.length <= max) return t;
  t = t.slice(0, max);
  const dot = Math.max(t.lastIndexOf('. '), t.lastIndexOf('! '), t.lastIndexOf('? '));
  if (dot > max * 0.5) return t.slice(0, dot + 1);
  return `${t.slice(0, t.lastIndexOf(' ') > 0 ? t.lastIndexOf(' ') : max).trim()}…`;
}

/** Game titles must pass moderation too (kids see them). */
export const titleIsClean = (name: string) => !analyze(name).flagged;

/** "[DAY 20 🎁] Adopt Me!" → "Adopt Me!". */
export function cleanRobloxName(name: string): string {
  const cleaned = name
    .replace(/^(\s*[[(【][^\])】]{0,40}[\])】]\s*)+/u, '')
    .replace(/(\s*[[(【][^\])】]{0,40}[\])】]\s*)+$/u, '')
    .replace(/^[\p{Extended_Pictographic}\uFE0F\u200D\s]+|[\p{Extended_Pictographic}\uFE0F\u200D\s]+$/gu, '')
    .trim();
  return cleaned || name.trim();
}

// ───────────────────────────── Roblox ─────────────────────────────

export interface RobloxAge {
  contentMaturity: string | null;
  minimumAge: number | null;
}

/** Keep minimal/mild (or unknown) maturity and minimumAge ≤ 13. */
export function isRobloxKidSafe(g: { contentMaturity?: string | null; minimumAge?: number | null; isContentRestricted?: boolean | null }): boolean {
  if (g.isContentRestricted) return false;
  const m = (g.contentMaturity ?? '').trim().toLowerCase();
  if (m && m !== 'unknown' && m !== 'minimal' && m !== 'mild') return false;
  if (typeof g.minimumAge === 'number' && g.minimumAge > 13) return false;
  return true;
}

const ROBLOX_GENRES: Record<string, string> = {
  simulation: 'Simulación',
  'roleplay & avatar sim': 'Rol',
  roleplay: 'Rol',
  rpg: 'Rol',
  'obby & platformer': 'Obby',
  obby: 'Obby',
  adventure: 'Aventura',
  action: 'Acción',
  'party & casual': 'Party',
  survival: 'Supervivencia',
  shooter: 'Disparos',
  'sports & racing': 'Deportes',
  sports: 'Deportes',
  puzzle: 'Puzle',
  strategy: 'Estrategia',
  horror: 'Terror',
  social: 'Social',
  education: 'Educativo',
  entertainment: 'Entretenimiento',
  'utility & other': 'Otros',
  'town and city': 'Ciudad',
  fighting: 'Pelea',
  'tycoon': 'Tycoon',
};
const robloxGenre = (g?: string | null) => (g ? (ROBLOX_GENRES[g.trim().toLowerCase()] ?? g) : null);
const robloxRating = (m?: string | null) => (m === 'minimal' ? 'Madurez mínima' : m === 'mild' ? 'Madurez leve' : null);

export interface RobloxRaw {
  universeId: number;
  rootPlaceId: number;
  name: string;
  contentMaturity?: string | null;
  minimumAge?: number | null;
  playerCount?: number | null;
  genre?: string | null;
  description?: string | null;
  isContentRestricted?: boolean | null;
}

export function mapRoblox(g: RobloxRaw, thumb: string | null): ExternalGame {
  return {
    source: 'roblox',
    externalId: String(g.universeId),
    name: cleanRobloxName(g.name),
    platform: 'roblox',
    thumbnailUrl: thumb,
    url: `https://www.roblox.com/games/${g.rootPlaceId}`,
    genre: robloxGenre(g.genre),
    minAge: typeof g.minimumAge === 'number' && g.minimumAge > 0 ? g.minimumAge : null,
    contentRating: robloxRating(g.contentMaturity),
    description: null, // Roblox descriptions are English/promotional: we don't copy them
    robloxPlaceId: String(g.rootPlaceId),
    playerCount: g.playerCount ?? null,
  };
}

export async function robloxThumbnails(universeIds: (number | string)[]): Promise<Map<string, string | null>> {
  const ids = [...new Set(universeIds.map(String))];
  const out = new Map<string, string | null>();
  const missing = ids.filter((id) => {
    const v = robloxThumbCache.get(id);
    if (v !== undefined) out.set(id, v);
    return v === undefined;
  });
  for (let i = 0; i < missing.length; i += 50) {
    const chunk = missing.slice(i, i + 50);
    try {
      const res = await getJson<{ data?: { targetId: number; state?: string; imageUrl?: string | null }[] }>(
        `https://thumbnails.roblox.com/v1/games/icons?universeIds=${chunk.join(',')}&returnPolicy=PlaceHolder&size=512x512&format=Png&isCircular=false`,
      );
      for (const t of res.data ?? []) {
        const url = t.state === 'Completed' && t.imageUrl ? t.imageUrl : null;
        out.set(String(t.targetId), url);
        robloxThumbCache.set(String(t.targetId), url);
      }
    } catch {
      // no thumbnails: degrade
    }
  }
  return out;
}

export async function robloxAge(universeId: number | string): Promise<RobloxAge | null> {
  return cached(robloxAgeCache, String(universeId), async () => {
    try {
      const res = await getJson<{ ageRecommendationDetails?: { summary?: { ageRecommendation?: { contentMaturity?: string; minimumAge?: number } } } }>(
        'https://apis.roblox.com/experience-guidelines-api/experience-guidelines/get-age-recommendation',
        { method: 'POST', body: JSON.stringify({ universeId: String(universeId) }), headers: { 'Content-Type': 'application/json' } },
      );
      const a = res.ageRecommendationDetails?.summary?.ageRecommendation;
      return a ? { contentMaturity: a.contentMaturity ?? null, minimumAge: a.minimumAge ?? null } : null;
    } catch {
      return null;
    }
  });
}

/** Filters, de-dupes and enriches raw Roblox hits (maturity when missing, thumbnails). */
async function finishRoblox(raw: RobloxRaw[], limit: number): Promise<ExternalGame[]> {
  const seen = new Set<number>();
  const uniq = raw.filter((g) => g.universeId && g.rootPlaceId && g.name && !seen.has(g.universeId) && seen.add(g.universeId));
  const enriched = await mapLimit(uniq.slice(0, limit * 2), 6, async (g) => {
    if (g.contentMaturity) return g;
    const age = await robloxAge(g.universeId);
    return age ? { ...g, contentMaturity: age.contentMaturity, minimumAge: g.minimumAge ?? age.minimumAge } : g;
  });
  const safe = enriched.filter((g) => isRobloxKidSafe(g) && titleIsClean(g.name)).slice(0, limit);
  const thumbs = await robloxThumbnails(safe.map((g) => g.universeId));
  return safe.map((g) => mapRoblox(g, thumbs.get(String(g.universeId)) ?? null));
}

interface OmniResult {
  searchResults?: { contentGroupType?: string; contents?: (RobloxRaw & { contentType?: string })[] }[];
}

export async function searchRoblox(q: string, limit: number): Promise<ExternalGame[]> {
  const json = await getJson<OmniResult>(
    `https://apis.roblox.com/search-api/omni-search?searchQuery=${encodeURIComponent(q)}&sessionId=${randomUUID()}&pageType=all`,
  );
  const hits = (json.searchResults ?? [])
    .filter((g) => !g.contentGroupType || g.contentGroupType === 'Game')
    .flatMap((g) => g.contents ?? [])
    .filter((h) => !h.contentType || h.contentType === 'Game');
  return finishRoblox(hits, limit);
}

export async function trendingRoblox(limit: number): Promise<ExternalGame[]> {
  const json = await getJson<{ sorts?: { sortId?: string; games?: (RobloxRaw & { genreL1?: string })[] }[] }>(
    `https://apis.roblox.com/explore-api/v1/get-sorts?sessionId=${randomUUID()}&device=computer&country=all`,
  );
  const pick = (id: string) => json.sorts?.find((s) => s.sortId === id)?.games ?? [];
  const raw = [...pick('top-trending'), ...pick('top-playing-now')].map((g) => ({ ...g, genre: g.genreL1 ?? g.genre ?? null }));
  return finishRoblox(raw, limit);
}

export async function resolveRobloxUniverse(placeId: string): Promise<string | null> {
  try {
    const r = await getJson<{ universeId?: number | null }>(`https://apis.roblox.com/universes/v1/places/${placeId}/universe`);
    return r.universeId ? String(r.universeId) : null;
  } catch {
    return null;
  }
}

export async function fetchRobloxGame(universeId: string): Promise<{ game: ExternalGame; safe: boolean } | null> {
  const res = await getJson<{ data?: { id: number; rootPlaceId: number; name: string; description?: string; genre_l1?: string; genre?: string; playing?: number; isContentRestricted?: boolean }[] }>(
    `https://games.roblox.com/v1/games?universeIds=${universeId}`,
  );
  const g = res.data?.[0];
  if (!g) return null;
  const age = await robloxAge(universeId);
  const raw: RobloxRaw = {
    universeId: g.id,
    rootPlaceId: g.rootPlaceId,
    name: g.name,
    contentMaturity: age?.contentMaturity ?? null,
    minimumAge: age?.minimumAge ?? null,
    playerCount: g.playing ?? null,
    genre: g.genre_l1 ?? g.genre ?? null,
    isContentRestricted: g.isContentRestricted ?? null,
  };
  const thumbs = await robloxThumbnails([g.id]);
  const game = mapRoblox(raw, thumbs.get(String(g.id)) ?? null);
  return { game, safe: isRobloxKidSafe(raw) && titleIsClean(game.name) };
}

// ───────────────────────────── Steam ─────────────────────────────

export interface SteamDetails {
  type?: string;
  name?: string;
  steam_appid?: number;
  required_age?: number | string;
  content_descriptors?: { ids?: (number | string)[] | null } | null;
  ratings?: Record<string, { rating?: string; required_age?: string; banned?: string } | undefined> | null;
  header_image?: string;
  short_description?: string;
  genres?: { id?: string; description: string }[];
}

const num = (v: unknown) => {
  const n = typeof v === 'number' ? v : parseInt(String(v ?? ''), 10);
  return Number.isFinite(n) ? n : null;
};

/** Steam: games only, required_age < 13, no adult/violence/nudity/sexual descriptors, ESRB not M/AO, PEGI/USK < 16. */
export function isSteamKidSafe(d: SteamDetails | null | undefined): boolean {
  if (!d || d.type !== 'game') return false;
  const age = num(d.required_age);
  if (age !== null && age >= 13) return false;
  const ids = (d.content_descriptors?.ids ?? []).map((i) => num(i));
  if (ids.some((i) => i !== null && [1, 2, 3, 4].includes(i))) return false;
  const r = d.ratings ?? {};
  const esrb = r.esrb?.rating?.trim().toLowerCase();
  if (esrb && (esrb === 'm' || esrb === 'ao')) return false;
  // steam_germany is auto-generated by Steam (often stricter than the official boards): only used when no PEGI/ESRB/USK exists.
  const official = ['pegi', 'usk'].filter((k) => r[k]?.rating);
  const boards = official.length || esrb ? official : ['steam_germany'];
  for (const k of boards) {
    const n = num(r[k]?.rating);
    if (n !== null && n >= 16) return false;
  }
  if (Object.values(r).some((v) => v?.banned === '1')) return false;
  return true;
}

const ESRB: Record<string, { label: string; age: number }> = {
  ec: { label: 'ESRB EC', age: 3 },
  e: { label: 'ESRB E', age: 6 },
  e10: { label: 'ESRB E10+', age: 10 },
  'e10+': { label: 'ESRB E10+', age: 10 },
  t: { label: 'ESRB T', age: 13 },
};

export function steamRating(d: SteamDetails): { contentRating: string | null; minAge: number | null } {
  const r = d.ratings ?? {};
  const pegi = num(r.pegi?.rating);
  if (pegi !== null) return { contentRating: `PEGI ${pegi}`, minAge: pegi };
  const esrb = ESRB[r.esrb?.rating?.trim().toLowerCase() ?? ''];
  if (esrb) return { contentRating: esrb.label, minAge: esrb.age };
  const usk = num(r.usk?.rating) ?? num(r.steam_germany?.rating);
  if (usk !== null) return { contentRating: `USK ${usk}`, minAge: usk };
  return { contentRating: null, minAge: null };
}

export function mapSteam(appid: number | string, d: SteamDetails): ExternalGame {
  const { contentRating, minAge } = steamRating(d);
  return {
    source: 'steam',
    externalId: String(appid),
    name: (d.name ?? '').trim(),
    platform: 'pc',
    thumbnailUrl: d.header_image ?? null,
    url: `https://store.steampowered.com/app/${appid}`,
    genre: d.genres?.[0]?.description ?? null,
    minAge,
    contentRating,
    description: shortText(d.short_description),
    robloxPlaceId: null,
  };
}

export async function steamDetails(appid: number | string): Promise<SteamDetails | null> {
  const id = String(appid);
  return cached(steamDetailsCache, id, async () => {
    const res = await getJson<Record<string, { success: boolean; data?: SteamDetails }>>(
      `https://store.steampowered.com/api/appdetails?appids=${id}&l=spanish&cc=CL`,
    );
    const e = res[id];
    return e?.success && e.data ? e.data : null;
  });
}

async function finishSteam(ids: (number | string)[], limit: number): Promise<ExternalGame[]> {
  const uniq = [...new Set(ids.map(String))];
  const details = await mapLimit(uniq, 6, async (id) => {
    try {
      return await steamDetails(id);
    } catch {
      return null;
    }
  });
  const out: ExternalGame[] = [];
  uniq.forEach((id, i) => {
    const d = details[i];
    if (d && isSteamKidSafe(d) && d.name && titleIsClean(d.name)) out.push(mapSteam(id, d));
  });
  return out.slice(0, limit);
}

export async function searchSteam(q: string, limit: number): Promise<ExternalGame[]> {
  const res = await getJson<{ items?: { id: number; type?: string; name?: string }[] }>(
    `https://store.steampowered.com/api/storesearch/?term=${encodeURIComponent(q)}&l=spanish&cc=CL`,
  );
  const ids = (res.items ?? []).filter((i) => !i.type || i.type === 'app').map((i) => i.id).slice(0, Math.min(12, limit + 4));
  return finishSteam(ids, limit);
}

export async function trendingSteam(limit: number): Promise<ExternalGame[]> {
  const res = await getJson<{ top_sellers?: { items?: { id: number }[] }; new_releases?: { items?: { id: number }[] } }>(
    'https://store.steampowered.com/api/featuredcategories?cc=CL&l=spanish',
  );
  const ids = [...(res.top_sellers?.items ?? []), ...(res.new_releases?.items ?? [])].map((i) => i.id);
  return finishSteam(ids, limit);
}

export async function fetchSteamGame(appid: string): Promise<{ game: ExternalGame; safe: boolean } | null> {
  const d = await steamDetails(appid);
  if (!d || !d.name) return null;
  const game = mapSteam(appid, d);
  return { game, safe: isSteamKidSafe(d) && titleIsClean(game.name) };
}

// ───────────────────────────── App Store ─────────────────────────────

export interface ItunesApp {
  trackId: number;
  trackName: string;
  kind?: string;
  genres?: string[];
  primaryGenreName?: string;
  trackContentRating?: string;
  contentAdvisoryRating?: string;
  artworkUrl512?: string;
  artworkUrl100?: string;
  trackViewUrl?: string;
  description?: string;
}

const APPSTORE_OK = new Set(['4+', '9+', '12+']);
const isGameGenre = (g: string) => g === 'Games' || g === 'Juegos';

/** App Store: Games/Juegos with rating 4+, 9+ or 12+. */
export function isAppStoreKidSafe(a: ItunesApp | null | undefined): boolean {
  if (!a) return false;
  const genres = [...(a.genres ?? []), a.primaryGenreName ?? ''];
  if (!genres.some(isGameGenre)) return false;
  return APPSTORE_OK.has((a.trackContentRating ?? '').trim());
}

export function mapAppStore(a: ItunesApp): ExternalGame {
  const rating = a.trackContentRating?.trim() ?? null;
  return {
    source: 'appstore',
    externalId: String(a.trackId),
    name: a.trackName.trim(),
    platform: 'mobile',
    thumbnailUrl: a.artworkUrl512 ?? a.artworkUrl100 ?? null,
    url: a.trackViewUrl ? a.trackViewUrl.replace(/\?uo=\d+$/, '') : null,
    genre: (a.genres ?? []).find((g) => !isGameGenre(g)) ?? null,
    minAge: rating ? num(rating) : null,
    contentRating: rating,
    description: shortText(a.description),
    robloxPlaceId: null,
  };
}

function finishAppStore(apps: ItunesApp[], limit: number): ExternalGame[] {
  const seen = new Set<number>();
  return apps
    .filter((a) => a.trackId && a.trackName && !seen.has(a.trackId) && seen.add(a.trackId))
    .filter((a) => isAppStoreKidSafe(a) && titleIsClean(a.trackName))
    .slice(0, limit)
    .map(mapAppStore);
}

export async function searchAppStore(q: string, limit: number): Promise<ExternalGame[]> {
  const res = await getJson<{ results?: ItunesApp[] }>(
    `https://itunes.apple.com/search?term=${encodeURIComponent(q)}&entity=software&country=cl&lang=es_es&limit=15`,
  );
  return finishAppStore(res.results ?? [], limit);
}

async function appStoreLookup(ids: string[]): Promise<ItunesApp[]> {
  const out: ItunesApp[] = [];
  for (let i = 0; i < ids.length; i += 50) {
    const res = await getJson<{ results?: ItunesApp[] }>(`https://itunes.apple.com/lookup?id=${ids.slice(i, i + 50).join(',')}&country=cl&lang=es_es`);
    out.push(...(res.results ?? []));
  }
  return out;
}

const APPSTORE_FALLBACK_TERMS = ['juegos para niños', 'juegos de carreras', 'juegos de mascotas'];

export async function trendingAppStore(limit: number): Promise<ExternalGame[]> {
  let ids: string[] = [];
  try {
    // Apple's new RSS generator (rss.marketingtools / applemarketingtools) has no "games" feed for CL;
    // the legacy iTunes RSS with genre=6014 (Games) works.
    const rss = await getJson<{ feed?: { entry?: { id?: { attributes?: { 'im:id'?: string } } }[] } }>(
      'https://itunes.apple.com/cl/rss/topfreeapplications/limit=50/genre=6014/json',
    );
    ids = (rss.feed?.entry ?? []).map((e) => e.id?.attributes?.['im:id'] ?? '').filter((id) => /^\d+$/.test(id));
  } catch {
    ids = [];
  }
  if (ids.length) {
    const apps = await appStoreLookup(ids);
    const order = new Map(ids.map((id, i) => [id, i]));
    apps.sort((a, b) => (order.get(String(a.trackId)) ?? 999) - (order.get(String(b.trackId)) ?? 999));
    return finishAppStore(apps, limit);
  }
  const lists = await Promise.all(APPSTORE_FALLBACK_TERMS.map((t) => searchAppStore(t, limit).catch(() => [])));
  const seen = new Set<string>();
  const out: ExternalGame[] = [];
  for (let i = 0; out.length < limit && i < 15; i++) {
    for (const l of lists) {
      const g = l[i];
      if (g && !seen.has(g.externalId)) {
        seen.add(g.externalId);
        out.push(g);
      }
    }
  }
  return out.slice(0, limit);
}

export async function fetchAppStoreGame(trackId: string): Promise<{ game: ExternalGame; safe: boolean } | null> {
  const [a] = await appStoreLookup([trackId]);
  if (!a || !a.trackName) return null;
  const game = mapAppStore(a);
  return { game, safe: isAppStoreKidSafe(a) && titleIsClean(game.name) };
}

// ───────────────────────────── facade ─────────────────────────────

const SEARCHERS: Record<ExternalSource, (q: string, limit: number) => Promise<ExternalGame[]>> = {
  roblox: searchRoblox,
  steam: searchSteam,
  appstore: searchAppStore,
};
const TRENDING: Record<ExternalSource, (limit: number) => Promise<ExternalGame[]>> = {
  roblox: trendingRoblox,
  steam: trendingSteam,
  appstore: trendingAppStore,
};

/** Cached (10 min) kid-safe search on one source. Throws on network errors. */
export function searchExternal(source: ExternalSource, q: string, limit: number): Promise<ExternalGame[]> {
  return cached(searchCache, `${source}:${limit}:${q.trim().toLowerCase()}`, () => SEARCHERS[source](q, limit));
}

/** Cached (1 h) kid-safe trending list for one source. Throws on network errors. */
export function trendingExternal(source: ExternalSource, limit: number): Promise<ExternalGame[]> {
  // Trending is shown unprompted to ~9-year-olds, so it is stricter than search: store tops must carry
  // a known age rating of 10 or less (drops 12+ shooters and non-game "apps" without a rating).
  return cached(trendingCache, `${source}:${limit}`, async () => (await TRENDING[source](limit * 2)).filter((g) => isTrendingSafe(g)).slice(0, limit));
}

const NOT_FOR_KIDS = /crypto|bitcoin|nft|casino|poker|slots?\b|apuesta|bet\b|trading|blackjack|ruleta|lotto|hentai|waifu|dating|citas/i;
/** Trending shows games nobody searched for: leave out horror/violence themes even when the store allows them. */
const SCARY = /horror|terror|miedo|scary|siren|zombie|kill|murder|asesin|blood|sangre|gun|pistol|sniper|shoot|disparo|war\b|guerra|prison|prisi[oó]n|jail|ragdoll|backrooms|nightmare|pesadilla|demon|creepy|escape the|survive the killer|fnaf|five nights/i;
const NON_GAME_GENRES = /utilidad|utilities|software|diseño|design|animación|animation|video production|producción|audio|fotografía|photo|educación|education|desarrollo|web publishing|contabilidad/i;

/** Trending is shown unprompted to ~9-year-olds: stricter than search. */
export function isTrendingSafe(g: Pick<ExternalGame, 'source' | 'minAge' | 'contentRating' | 'name' | 'genre'>): boolean {
  if (NOT_FOR_KIDS.test(g.name) || (g.genre && NOT_FOR_KIDS.test(g.genre))) return false;
  if (g.source === 'roblox') return (g.minAge ?? 0) <= 9 && g.contentRating === 'Madurez mínima' && !SCARY.test(g.name) && !(g.genre && SCARY.test(g.genre));
  if (g.genre && NON_GAME_GENRES.test(g.genre)) return false;
  if (g.minAge == null || g.minAge > 10 || !g.contentRating) return false;
  // Steam: only official boards (PEGI/ESRB); the automatic USK/Germany rating says little about content
  if (g.source === 'steam') return /^(PEGI|ESRB)/.test(g.contentRating);
  return true;
}

/** Re-fetches one game from its store. null = not found. `safe` = passes the kid filter. */
export function fetchExternalGame(source: ExternalSource, externalId: string): Promise<{ game: ExternalGame; safe: boolean } | null> {
  if (source === 'roblox') return fetchRobloxGame(externalId);
  if (source === 'steam') return fetchSteamGame(externalId);
  return fetchAppStoreGame(externalId);
}
