import { Hono } from 'hono';
import { eq, inArray } from 'drizzle-orm';
import { z } from 'zod';
import type { DB } from '../db/client.js';
import { media, type UserRow } from '../db/schema.js';
import { env } from '../env.js';
import { hmac, safeEqual } from '../lib/crypto.js';
import { badRequest, disabled, forbidden, notFound } from '../lib/errors.js';
import { body, param } from '../lib/http.js';
import { newId } from '../lib/ids.js';
import { rateLimit } from '../lib/rate-limit.js';
import { getSettings, requireRoomMember } from '../services/access.js';
import { assertRoomOpen } from '../services/blocks.js';
import { avatarMediaUrl, signedMediaUrl } from '../services/serialize.js';
import type { AppEnv } from '../types.js';

const MAX_BYTES = 4 * 1024 * 1024;

type MediaMime = 'image/jpeg' | 'image/png' | 'image/webp' | 'application/pdf';
type AudioMime = 'audio/mp4' | 'audio/3gpp' | 'audio/webm' | 'audio/ogg' | 'audio/wav' | 'audio/mpeg' | 'audio/aac';
const AUDIO_MIMES = ['audio/mp4', 'audio/3gpp', 'audio/webm', 'audio/ogg', 'audio/wav', 'audio/mpeg', 'audio/aac'] as const;
/** Sticker images (512×512 PNG/WebP) and sticker sound clips (≤ 5 s) are small. */
const STICKER_MAX_BYTES = 1024 * 1024;
const AUDIO_MAX_BYTES = 600 * 1024;
export const AUDIO_MAX_MS = 5500;
/** Voice notes in chats: up to 2 minutes (~48 kbps mono). */
export const VOICE_MAX_MS = 120_500;
const VOICE_MAX_BYTES = 1536 * 1024;

export function sniffAudio(buf: Buffer): AudioMime | null {
  if (buf.length < 12) return null;
  if (buf.toString('ascii', 4, 8) === 'ftyp') return buf.toString('ascii', 8, 11) === '3gp' ? 'audio/3gpp' : 'audio/mp4';
  if (buf[0] === 0x1a && buf[1] === 0x45 && buf[2] === 0xdf && buf[3] === 0xa3) return 'audio/webm';
  if (buf.toString('ascii', 0, 4) === 'OggS') return 'audio/ogg';
  if (buf.toString('ascii', 0, 4) === 'RIFF' && buf.toString('ascii', 8, 12) === 'WAVE') return 'audio/wav';
  if (buf.toString('ascii', 0, 3) === 'ID3') return 'audio/mpeg';
  if (buf[0] === 0xff && (buf[1]! & 0xf6) === 0xf0) return 'audio/aac';
  if (buf[0] === 0xff && (buf[1]! & 0xe0) === 0xe0) return 'audio/mpeg';
  return null;
}

function sniffMime(buf: Buffer): MediaMime | null {
  if (buf.length > 5 && buf.toString('ascii', 0, 5) === '%PDF-') return 'application/pdf';
  if (buf.length > 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'image/jpeg';
  if (buf.length > 8 && buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'image/png';
  if (buf.length > 12 && buf.toString('ascii', 0, 4) === 'RIFF' && buf.toString('ascii', 8, 12) === 'WEBP') return 'image/webp';
  return null;
}

/** Authenticated upload. */
export const mediaUploadRoutes = new Hono<AppEnv>();

mediaUploadRoutes.post('/media', rateLimit('media', 20, 60_000), async (c) => {
  const db = c.get('db');
  const user = c.get('user');
  const input = await body(
    c,
    z.object({
      dataBase64: z.string().min(16).max(Math.ceil((MAX_BYTES * 4) / 3) + 64),
      mime: z.enum(['image/jpeg', 'image/png', 'image/webp', 'application/pdf', ...AUDIO_MIMES]),
      width: z.number().int().min(1).max(10000).optional(),
      height: z.number().int().min(1).max(10000).optional(),
      roomId: z.string().uuid().optional(),
      avatar: z.boolean().optional(),
      /** 'study': school material for AI study packs (parents only; images or PDF). */
      /** 'sticker': custom sticker image (PNG/WebP ≤ 1 MB) · 'audio': sticker sound (≤ 600 KB, ≤ 5,5 s). */
      /** 'voice': voice note for a chat (needs roomId, ≤ 2 min). */
      purpose: z.enum(['chat', 'avatar', 'study', 'sticker', 'audio', 'voice']).optional(),
      /** required for purpose 'audio' */
      durationMs: z.number().int().min(100).max(VOICE_MAX_MS).optional(),
    }).strict(),
  );
  const purpose = input.purpose ?? (input.avatar ? 'avatar' : 'chat');
  if (input.avatar && purpose !== 'avatar') throw badRequest('Usa avatar o purpose, no ambos');
  if (purpose === 'study') {
    if (user.role !== 'parent' && user.role !== 'admin') throw forbidden('Solo los adultos pueden subir material de estudio');
    if (input.roomId) throw badRequest('El material de estudio no va en una sala');
  }
  if (user.role === 'child' && purpose === 'chat') {
    const s = await getSettings(db, user.id);
    if (!s.canImages) throw disabled('Tus papás desactivaron el envío de imágenes');
  }
  if ((purpose === 'sticker' || purpose === 'audio') && input.roomId) throw badRequest('Los stickers no van ligados a una sala');
  if (user.role === 'child' && purpose === 'sticker') {
    const s = await getSettings(db, user.id);
    if (!s.canImages) throw disabled('Tus papás desactivaron las imágenes, así que no puedes crear stickers');
  }
  if (user.role === 'child' && purpose === 'audio') {
    const s = await getSettings(db, user.id);
    if (!s.canVoice) throw disabled('Tus papás desactivaron los audios');
  }
  if (input.roomId) await assertRoomOpen(db, user, await requireRoomMember(db, input.roomId, user.id));
  if (purpose === 'voice') {
    if (!input.roomId) throw badRequest('Falta la sala del audio');
    if (!input.durationMs) throw badRequest('Falta la duración del audio');
    if (user.role === 'child' && !(await getSettings(db, user.id)).canVoice) throw disabled('Tus papás desactivaron los audios');
    const buf = Buffer.from(input.dataBase64.replace(/^data:[^;]+;base64,/, ''), 'base64');
    if (!buf.length || buf.length > VOICE_MAX_BYTES) throw badRequest('El audio es muy largo (máximo 2 minutos)');
    const mime = sniffAudio(buf);
    if (!mime) throw badRequest('Formato de audio no soportado');
    const id = newId();
    await storeMedia(db, user, { id, kind: 'audio', mime, buf, durationMs: input.durationMs, roomId: input.roomId });
    return c.json({ id, url: signedMediaUrl(c.get('origin'), id) }, 201);
  }
  if (purpose === 'audio') {
    if (!input.durationMs || input.durationMs > AUDIO_MAX_MS) throw badRequest('El sonido debe durar máximo 5 segundos');
    const buf = Buffer.from(input.dataBase64.replace(/^data:[^;]+;base64,/, ''), 'base64');
    if (!buf.length || buf.length > AUDIO_MAX_BYTES) throw badRequest('El sonido es muy largo (máximo 5 segundos)');
    const mime = sniffAudio(buf);
    if (!mime) throw badRequest('Formato de audio no soportado');
    const id = newId();
    await storeMedia(db, user, { id, kind: 'audio', mime, buf, durationMs: input.durationMs });
    return c.json({ id, url: signedMediaUrl(c.get('origin'), id) }, 201);
  }
  const raw = input.dataBase64.replace(/^data:[^;]+;base64,/, '');
  const buf = Buffer.from(raw, 'base64');
  if (!buf.length || buf.length > MAX_BYTES) throw badRequest('La imagen debe pesar menos de 4 MB');
  const mime = sniffMime(buf);
  if (purpose === 'sticker' && (buf.length > STICKER_MAX_BYTES || (mime !== 'image/png' && mime !== 'image/webp'))) {
    throw badRequest('El sticker debe ser PNG o WebP de menos de 1 MB');
  }
  if (!mime || (mime === 'application/pdf' && purpose !== 'study')) {
    throw badRequest(purpose === 'study' ? 'Formato no soportado (usa JPG, PNG, WebP o PDF)' : 'Formato de imagen no soportado (usa JPG, PNG o WebP)');
  }

  const id = newId();
  const kind = purpose;
  const row = await storeMedia(db, user, { id, kind, mime, buf, width: input.width, height: input.height, roomId: kind === 'chat' ? input.roomId : undefined });
  const origin = c.get('origin');
  return c.json({ id: row.id, url: kind === 'avatar' ? avatarMediaUrl(origin, id) : signedMediaUrl(origin, id) }, 201);
});

async function storeMedia(
  db: DB,
  user: UserRow,
  m: { id: string; kind: 'chat' | 'avatar' | 'study' | 'sticker' | 'audio'; mime: string; buf: Buffer; width?: number; height?: number; roomId?: string; durationMs?: number },
) {
  let storage: 'db' | 'blob' = 'db';
  let blobPath: string | null = null;
  if (env.blobToken) {
    const { put } = await import('@vercel/blob');
    const ext = m.mime.split('/')[1];
    const res = await put(`pandi/${m.kind}/${m.id}.${ext}`, m.buf, { access: 'private', contentType: m.mime, token: env.blobToken, addRandomSuffix: true });
    storage = 'blob';
    blobPath = res.pathname;
  }
  const [row] = await db
    .insert(media)
    .values({
      id: m.id,
      ownerId: user.id,
      roomId: m.roomId ?? null,
      kind: m.kind,
      mime: m.mime,
      size: m.buf.length,
      storage,
      blobPath,
      data: storage === 'db' ? m.buf : null,
      width: m.width ?? null,
      height: m.height ?? null,
      durationMs: m.durationMs ?? null,
    })
    .returning();
  return row!;
}

/** Raw bytes of a stored media row (DB or Vercel Blob). Server-side only (e.g. sending study material to the AI). */
export async function loadMediaBytes(m: typeof media.$inferSelect): Promise<Buffer | null> {
  if (m.storage === 'blob' && m.blobPath) {
    const { get } = await import('@vercel/blob');
    const res = await get(m.blobPath, { access: 'private', token: env.blobToken });
    if (!res || res.statusCode !== 200 || !res.stream) return null;
    return Buffer.from(await new Response(res.stream).arrayBuffer());
  }
  return m.data ? Buffer.from(m.data) : null;
}

/** Deletes media rows (and their blobs). Never throws on blob errors. */
export async function deleteMedia(db: DB, ids: string[]) {
  if (!ids.length) return;
  const rows = await db.select({ id: media.id, storage: media.storage, blobPath: media.blobPath }).from(media).where(inArray(media.id, ids));
  const blobs = rows.filter((r) => r.storage === 'blob' && r.blobPath).map((r) => r.blobPath!);
  if (blobs.length && env.blobToken) {
    try {
      const { del } = await import('@vercel/blob');
      await del(blobs, { token: env.blobToken });
    } catch (e) {
      console.warn('[media] blob delete failed', (e as Error).message);
    }
  }
  await db.delete(media).where(inArray(media.id, ids));
}

/** Public (signature-protected) media serving. */
export const mediaServeRoutes = new Hono<AppEnv>();

/**
 * Serves a media file with Content-Length and byte ranges (206): audio/video players (Android's ExoPlayer, browsers)
 * ask for ranges to seek, and m4a files recorded on Android keep their index at the end of the file.
 */
async function serve(db: DB, id: string, cache: string, range?: string | null) {
  const [m] = await db.select().from(media).where(eq(media.id, id)).limit(1);
  if (!m) throw notFound('Imagen');
  const headers: Record<string, string> = {
    'Content-Type': m.mime,
    'Cache-Control': cache,
    'X-Content-Type-Options': 'nosniff',
    'Content-Disposition': 'inline',
    'Cross-Origin-Resource-Policy': 'cross-origin',
    'Accept-Ranges': 'bytes',
  };
  let bytes: Uint8Array<ArrayBuffer>;
  if (m.storage === 'blob' && m.blobPath) {
    const { get } = await import('@vercel/blob');
    const res = await get(m.blobPath, { access: 'private', token: env.blobToken });
    if (!res || res.statusCode !== 200) throw notFound('Imagen');
    bytes = new Uint8Array(await new Response(res.stream).arrayBuffer()); // ≤ 4 MB: fine to buffer
  } else {
    if (!m.data) throw notFound('Imagen');
    bytes = new Uint8Array(m.data);
  }
  const total = bytes.length;
  const r = range ? /^bytes=(\d*)-(\d*)$/.exec(range.trim()) : null;
  if (r && (r[1] || r[2])) {
    let start = r[1] ? Number(r[1]) : Math.max(0, total - Number(r[2]));
    let end = r[1] && r[2] ? Math.min(Number(r[2]), total - 1) : total - 1;
    if (start >= total || start > end) return { m, response: new Response(null, { status: 416, headers: { ...headers, 'Content-Range': `bytes */${total}` } }) };
    start = Math.max(0, start);
    end = Math.max(start, end);
    return {
      m,
      response: new Response(bytes.slice(start, end + 1), { status: 206, headers: { ...headers, 'Content-Range': `bytes ${start}-${end}/${total}`, 'Content-Length': String(end - start + 1) } }),
    };
  }
  return { m, response: new Response(bytes, { headers: { ...headers, 'Content-Length': String(total) } }) };
}

mediaServeRoutes.get('/media/:id/avatar', async (c) => {
  const id = param(c, 'id');
  const { m, response } = await serve(c.get('db'), id, 'public, max-age=31536000, immutable');
  if (m.kind !== 'avatar') throw notFound('Imagen');
  return response;
});

mediaServeRoutes.get('/media/:id', async (c) => {
  const id = param(c, 'id');
  const exp = Number(c.req.query('exp'));
  const sig = c.req.query('sig') ?? '';
  if (!Number.isFinite(exp) || exp < Date.now() / 1000 || !safeEqual(hmac(`${id}.${exp}`), sig)) throw notFound('Imagen');
  const { response } = await serve(c.get('db'), id, 'private, max-age=3600', c.req.header('range'));
  return response;
});
