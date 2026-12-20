import { Hono } from 'hono';
import { eq } from 'drizzle-orm';
import { z } from 'zod';
import type { DB } from '../db/client.js';
import { media, type UserRow } from '../db/schema.js';
import { env } from '../env.js';
import { hmac, safeEqual } from '../lib/crypto.js';
import { badRequest, disabled, notFound } from '../lib/errors.js';
import { body, param } from '../lib/http.js';
import { newId } from '../lib/ids.js';
import { rateLimit } from '../lib/rate-limit.js';
import { getSettings, isMember } from '../services/access.js';
import { avatarMediaUrl, signedMediaUrl } from '../services/serialize.js';
import type { AppEnv } from '../types.js';

const MAX_BYTES = 4 * 1024 * 1024;

function sniffMime(buf: Buffer): 'image/jpeg' | 'image/png' | 'image/webp' | null {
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
      mime: z.enum(['image/jpeg', 'image/png', 'image/webp']),
      width: z.number().int().min(1).max(10000).optional(),
      height: z.number().int().min(1).max(10000).optional(),
      roomId: z.string().uuid().optional(),
      avatar: z.boolean().optional(),
    }),
  );
  if (user.role === 'child' && !input.avatar) {
    const s = await getSettings(db, user.id);
    if (!s.canImages) throw disabled('Tus papás desactivaron el envío de imágenes');
  }
  if (input.roomId && !(await isMember(db, input.roomId, user.id))) throw notFound('Sala');
  const raw = input.dataBase64.replace(/^data:[^;]+;base64,/, '');
  const buf = Buffer.from(raw, 'base64');
  if (!buf.length || buf.length > MAX_BYTES) throw badRequest('La imagen debe pesar menos de 4 MB');
  const mime = sniffMime(buf);
  if (!mime) throw badRequest('Formato de imagen no soportado (usa JPG, PNG o WebP)');

  const id = newId();
  const kind = input.avatar ? 'avatar' : 'chat';
  const row = await storeMedia(db, user, { id, kind, mime, buf, width: input.width, height: input.height, roomId: input.avatar ? undefined : input.roomId });
  const origin = c.get('origin');
  return c.json({ id: row.id, url: kind === 'avatar' ? avatarMediaUrl(origin, id) : signedMediaUrl(origin, id) }, 201);
});

async function storeMedia(
  db: DB,
  user: UserRow,
  m: { id: string; kind: 'chat' | 'avatar'; mime: string; buf: Buffer; width?: number; height?: number; roomId?: string },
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
    })
    .returning();
  return row!;
}

/** Public (signature-protected) media serving. */
export const mediaServeRoutes = new Hono<AppEnv>();

async function serve(db: DB, id: string, cache: string) {
  const [m] = await db.select().from(media).where(eq(media.id, id)).limit(1);
  if (!m) throw notFound('Imagen');
  const headers = {
    'Content-Type': m.mime,
    'Cache-Control': cache,
    'X-Content-Type-Options': 'nosniff',
    'Content-Disposition': 'inline',
    'Cross-Origin-Resource-Policy': 'cross-origin',
  };
  if (m.storage === 'blob' && m.blobPath) {
    const { get } = await import('@vercel/blob');
    const res = await get(m.blobPath, { access: 'private', token: env.blobToken });
    if (!res || res.statusCode !== 200) throw notFound('Imagen');
    return { m, response: new Response(res.stream, { headers }) };
  }
  if (!m.data) throw notFound('Imagen');
  return { m, response: new Response(new Uint8Array(m.data), { headers }) };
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
  const { response } = await serve(c.get('db'), id, 'private, max-age=3600');
  return response;
});
