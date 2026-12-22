/**
 * Shared videos and links ("link" messages): only well-known platforms, each with a preview (title, author, thumbnail)
 * and, when the platform allows it, a player URL the app shows inside the chat.
 *
 * Safety: we only ever fetch hosts of the allowlist (also when following redirects of short links), with a short
 * timeout and a size cap, so a link can't make the server call anything else.
 */

export type LinkPlatform = 'youtube' | 'tiktok' | 'instagram' | 'spotify' | 'roblox';

export interface LinkPreview {
  url: string;
  platform: LinkPlatform;
  /** Player to show inside the chat (null = preview only, opens outside). */
  embedUrl: string | null;
  /** 'vertical' for TikTok / Reels / Shorts, 'wide' for regular videos, 'square' for posts and music. */
  shape: 'vertical' | 'wide' | 'square';
  title: string | null;
  author: string | null;
  thumbnailUrl: string | null;
}

export const PLATFORM_LABEL: Record<LinkPlatform, string> = {
  youtube: 'YouTube',
  tiktok: 'TikTok',
  instagram: 'Instagram',
  spotify: 'Spotify',
  roblox: 'Roblox',
};

const HOSTS: Record<LinkPlatform, RegExp> = {
  youtube: /^(?:www\.|m\.|music\.)?(?:youtube\.com|youtu\.be)$/,
  tiktok: /^(?:www\.|m\.|vm\.|vt\.)?tiktok\.com$/,
  instagram: /^(?:www\.)?instagram\.com$/,
  spotify: /^(?:open\.)?spotify\.com$|^spotify\.link$/,
  roblox: /^(?:www\.)?roblox\.com$/,
};

export function platformOf(host: string): LinkPlatform | null {
  const h = host.toLowerCase();
  for (const [p, re] of Object.entries(HOSTS) as [LinkPlatform, RegExp][]) if (re.test(h)) return p;
  return null;
}

/** First http(s) URL in a text (what the app sends when a kid pastes or shares a link). */
export function findUrl(text: string): string | null {
  const m = /\bhttps?:\/\/[^\s<>"']+/i.exec(text ?? '');
  return m ? m[0].replace(/[).,!?¡¿]+$/, '') : null;
}

function parse(raw: string): URL | null {
  try {
    const u = new URL(raw.trim());
    if (u.protocol !== 'https:' && u.protocol !== 'http:') return null;
    if (u.username || u.password || (u.port && u.port !== '443' && u.port !== '80')) return null;
    u.protocol = 'https:';
    u.port = '';
    return u;
  } catch {
    return null;
  }
}

const ID = /^[A-Za-z0-9_-]{4,64}$/;

/** Canonical URL + player for a URL that already points at the content (no network). */
export function describe(raw: string): Omit<LinkPreview, 'title' | 'author' | 'thumbnailUrl'> | null {
  const u = parse(raw);
  if (!u) return null;
  const platform = platformOf(u.hostname);
  if (!platform) return null;
  const parts = u.pathname.split('/').filter(Boolean);
  const url = u.toString();

  if (platform === 'youtube') {
    let id: string | null = null;
    let shape: LinkPreview['shape'] = 'wide';
    if (u.hostname.endsWith('youtu.be')) id = parts[0] ?? null;
    else if (parts[0] === 'watch') id = u.searchParams.get('v');
    else if (parts[0] === 'shorts' || parts[0] === 'live' || parts[0] === 'embed') {
      id = parts[1] ?? null;
      if (parts[0] === 'shorts') shape = 'vertical';
    }
    if (id && ID.test(id)) return { url: `https://www.youtube.com/${shape === 'vertical' ? `shorts/${id}` : `watch?v=${id}`}`, platform, embedUrl: `https://www.youtube-nocookie.com/embed/${id}?playsinline=1&rel=0&modestbranding=1`, shape };
    return { url, platform, embedUrl: null, shape };
  }
  if (platform === 'tiktok') {
    const i = parts.indexOf('video');
    const id = i >= 0 ? parts[i + 1] : null;
    if (id && /^\d{8,25}$/.test(id)) return { url: `https://www.tiktok.com/${parts.slice(0, i + 2).join('/')}`, platform, embedUrl: `https://www.tiktok.com/player/v1/${id}?rel=0&description=1&music_info=1`, shape: 'vertical' };
    return { url, platform, embedUrl: null, shape: 'vertical' };
  }
  if (platform === 'instagram') {
    const kind = parts[0];
    const code = parts[1];
    if ((kind === 'p' || kind === 'reel' || kind === 'reels' || kind === 'tv') && code && ID.test(code)) {
      const k = kind === 'reels' ? 'reel' : kind;
      return { url: `https://www.instagram.com/${k}/${code}/`, platform, embedUrl: `https://www.instagram.com/${k}/${code}/embed/`, shape: k === 'p' ? 'square' : 'vertical' };
    }
    return { url, platform, embedUrl: null, shape: 'square' };
  }
  if (platform === 'spotify') {
    const i = parts.findIndex((p) => ['track', 'album', 'playlist', 'episode', 'show'].includes(p));
    const id = i >= 0 ? parts[i + 1] : null;
    if (id && /^[A-Za-z0-9]{10,40}$/.test(id)) return { url: `https://open.spotify.com/${parts[i]}/${id}`, platform, embedUrl: `https://open.spotify.com/embed/${parts[i]}/${id}`, shape: 'square' };
    return { url, platform, embedUrl: null, shape: 'square' };
  }
  // roblox: experiences and catalog pages, preview only
  return { url, platform, embedUrl: null, shape: 'wide' };
}

// ───────────── network (allowlisted hosts only) ─────────────

type Fetcher = (url: string, init: RequestInit) => Promise<Response>;
let fetcher: Fetcher = (url, init) => fetch(url, init);
/** Tests: replace the network. */
export function setLinkFetcher(f: Fetcher | null) {
  fetcher = f ?? ((url, init) => fetch(url, init));
}

const TIMEOUT_MS = 4000;
const MAX_BYTES = 400_000;
const UA = 'Mozilla/5.0 (compatible; PandiLinkPreview/1.0)';

async function get(url: string, accept: string): Promise<Response | null> {
  let current = url;
  for (let hop = 0; hop < 4; hop++) {
    const u = parse(current);
    if (!u || !platformOf(u.hostname)) return null; // never leave the allowlist
    const res = await fetcher(u.toString(), { redirect: 'manual', signal: AbortSignal.timeout(TIMEOUT_MS), headers: { 'user-agent': UA, accept } }).catch(() => null);
    if (!res) return null;
    if (res.status >= 300 && res.status < 400) {
      const loc = res.headers.get('location');
      if (!loc) return null;
      current = new URL(loc, u).toString();
      continue;
    }
    return Object.assign(res, { finalUrl: u.toString() });
  }
  return null;
}

async function text(res: Response): Promise<string> {
  const len = Number(res.headers.get('content-length') ?? 0);
  if (len > MAX_BYTES) return '';
  const body = await res.text().catch(() => '');
  return body.slice(0, MAX_BYTES);
}

const OEMBED: Partial<Record<LinkPlatform, (url: string) => string>> = {
  youtube: (u) => `https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(u)}`,
  tiktok: (u) => `https://www.tiktok.com/oembed?url=${encodeURIComponent(u)}`,
  spotify: (u) => `https://open.spotify.com/oembed?url=${encodeURIComponent(u)}`,
};

const clean = (s: unknown, max: number) => (typeof s === 'string' ? s.replace(/\s+/g, ' ').trim().slice(0, max) || null : null);
const safeImg = (s: unknown) => {
  if (typeof s !== 'string') return null;
  const u = parse(s.replace(/&amp;/g, '&'));
  return u && u.protocol === 'https:' && s.length <= 1500 ? u.toString() : null;
};
const decode = (s: string) => s.replace(/&quot;/g, '"').replace(/&#39;|&#x27;/g, "'").replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>');
function og(html: string, prop: string): string | null {
  const re = new RegExp(`<meta[^>]+(?:property|name)=["']${prop}["'][^>]*content=["']([^"']*)["']|<meta[^>]+content=["']([^"']*)["'][^>]*(?:property|name)=["']${prop}["']`, 'i');
  const m = re.exec(html);
  return m ? decode(m[1] ?? m[2] ?? '') : null;
}

/**
 * Full preview for a shared URL: follows short links (vm.tiktok.com, spotify.link…) inside the allowlist, then asks the
 * platform's oEmbed (or the page's Open Graph tags). Returns null if the URL is not from an allowed platform.
 * Network problems still give a basic card (platform + link).
 */
export async function unfurl(raw: string): Promise<LinkPreview | null> {
  let base = describe(raw);
  if (!base) return null;
  // short links: resolve the redirect (only within the allowlist) to find the real content
  if (!base.embedUrl && (/^(vm|vt)\.tiktok\.com$/.test(new URL(base.url).hostname) || /spotify\.link$/.test(new URL(base.url).hostname) || /\/share\//.test(base.url) || /\/t\//.test(base.url))) {
    const res = await get(base.url, 'text/html');
    const final = (res as (Response & { finalUrl?: string }) | null)?.finalUrl;
    const again = final ? describe(final) : null;
    if (again) base = again;
  }
  const out: LinkPreview = { ...base, title: null, author: null, thumbnailUrl: null };
  try {
    const oembed = OEMBED[base.platform];
    if (oembed) {
      const res = await get(oembed(base.url), 'application/json');
      if (res?.ok) {
        const j = JSON.parse(await text(res)) as Record<string, unknown>;
        out.title = clean(j.title, 160);
        out.author = clean(j.author_name, 80);
        out.thumbnailUrl = safeImg(j.thumbnail_url);
      }
    }
    if (!out.title || !out.thumbnailUrl) {
      const res = await get(base.url, 'text/html');
      if (res?.ok && (res.headers.get('content-type') ?? '').includes('html')) {
        const html = await text(res);
        out.title ??= clean(og(html, 'og:title'), 160);
        out.thumbnailUrl ??= safeImg(og(html, 'og:image'));
        out.author ??= clean(og(html, 'og:site_name'), 80);
      }
    }
  } catch {
    /* basic card */
  }
  return out;
}
