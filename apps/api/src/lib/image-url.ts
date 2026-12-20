import { env } from '../env.js';
import { badRequest } from './errors.js';

/** Hosts allowed for user-provided image URLs (room icons, game thumbnails, photo wallpapers). */
const HOST_SUFFIXES = ['.rbxcdn.com', '.steamstatic.com', '.mzstatic.com'];
const EXACT_HOSTS = new Set(['fonts.gstatic.com', 'i.giphy.com', 'api.dicebear.com']);
const GIPHY_MEDIA = /^media\d*\.giphy\.com$/;
const OWN_MEDIA_PATH = /^\/v1\/media\/([\w-]{1,64})\/avatar$/;

function ownOrigins(requestOrigin?: string): string[] {
  const configured = process.env.PUBLIC_API_URL?.replace(/\/$/, '');
  const req = requestOrigin?.replace(/\/$/, '');
  // With PUBLIC_API_URL set, the request origin is only trusted in dev (localhost, LAN IPs…).
  const list = configured ? [configured, ...(!env.isProd && req ? [req] : [])] : req ? [req] : [];
  return list;
}

/** If `url` is one of our permanent avatar media URLs, returns the media id. */
export function ownMediaIdFromUrl(url: string, requestOrigin?: string): string | null {
  let u: URL;
  try {
    u = new URL(url);
  } catch {
    return null;
  }
  if (u.search || u.hash || u.username || u.password) return null;
  const origin = `${u.protocol}//${u.host}`;
  if (!ownOrigins(requestOrigin).includes(origin)) return null;
  return OWN_MEDIA_PATH.exec(u.pathname)?.[1] ?? null;
}

export function isAllowedImageUrl(url: string, requestOrigin?: string): boolean {
  if (typeof url !== 'string' || url.length > 600) return false;
  if (ownMediaIdFromUrl(url, requestOrigin)) return true;
  let u: URL;
  try {
    u = new URL(url);
  } catch {
    return false;
  }
  if (u.protocol !== 'https:' || u.username || u.password || u.port) return false;
  const host = u.hostname.toLowerCase();
  if (EXACT_HOSTS.has(host) || GIPHY_MEDIA.test(host)) return true;
  return HOST_SUFFIXES.some((s) => host.endsWith(s));
}

/** `field` completes the sentence: 'del ícono', 'de la imagen', 'del fondo'. */
export function assertAllowedImageUrl(url: string, requestOrigin?: string, field = 'de la imagen'): string {
  if (!isAllowedImageUrl(url, requestOrigin)) throw badRequest(`La URL ${field} no está permitida (usa una imagen de Pandi, Roblox, Steam, App Store, GIPHY o emojis de Google)`);
  return url;
}
