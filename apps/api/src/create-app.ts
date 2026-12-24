import { Hono } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { cors } from 'hono/cors';
import { secureHeaders } from 'hono/secure-headers';
import { requireAuth } from './auth/middleware.js';
import { dbDriver, getDb } from './db/client.js';
import { env } from './env.js';
import { ApiError } from './lib/errors.js';
import { rateLimit } from './lib/rate-limit.js';
import { adminRoutes } from './routes/admin.js';
import { authRoutes } from './routes/auth.js';
import { avatarRoutes, parentAvatarRoutes } from './routes/avatar.js';
import { callRoutes } from './routes/calls.js';
import { creatorRoutes } from './routes/creator.js';
import { parentTycoonRoutes, tycoonRoutes } from './routes/tycoon.js';
import { paradeRoutes } from './routes/parade.js';
import { creationRoutes, parentCreationRoutes } from './routes/creations.js';
import { filterRoutes } from './routes/filters.js';
import { conquestRoutes } from './routes/conquest.js';
import { gameRoutes } from './routes/games.js';
import { gifRoutes } from './routes/gifs.js';
import { kidRoutes } from './routes/kids.js';
import { mediaServeRoutes, mediaUploadRoutes } from './routes/media.js';
import { meRoutes } from './routes/me.js';
import { parentRoutes } from './routes/parent.js';
import { parentProfileRoutes, profileRoutes } from './routes/profile.js';
import { roomRoutes } from './routes/rooms.js';
import { chatExtrasRoutes } from './routes/chat-extras.js';
import { stickerRoutes } from './routes/stickers.js';
import { parentScreenTimeRoutes, screenTimeRoutes } from './routes/screen-time.js';
import { parentSchoolRoutes, schoolRoutes } from './routes/school.js';
import { parentStudyRoutes, studyRoutes } from './routes/study.js';
import { clubRoutes, parentClubRoutes } from './routes/clubs.js';
import { parentProgressRoutes, progressRoutes } from './routes/progress.js';
import { friendPetRoutes, parentPetRoutes, petRoutes } from './routes/pets.js';
import { webhookRoutes } from './routes/webhooks.js';
import { enforceBlocks } from './services/blocks.js';
import type { AppEnv } from './types.js';

const DEV_ORIGINS = ['http://localhost:8081', 'http://localhost:19006', 'http://127.0.0.1:8081', 'http://localhost:3000'];

function allowedOrigin(origin: string): string | null {
  if (!origin) return null;
  const list = [...env.corsOrigins, ...(env.isProd ? [] : DEV_ORIGINS)];
  if (list.includes(origin) || list.includes('*')) return origin;
  // allow wildcard subdomains like https://*.vercel.app
  for (const p of list) {
    if (p.includes('*')) {
      const re = new RegExp(`^${p.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '[a-z0-9-]+')}$`, 'i');
      if (re.test(origin)) return origin;
    }
  }
  return null;
}

export function createApp() {
  const app = new Hono<AppEnv>();

  app.use('*', secureHeaders({ crossOriginResourcePolicy: 'cross-origin', contentSecurityPolicy: { defaultSrc: ["'none'"], frameAncestors: ["'none'"] } }));
  app.use(
    '*',
    cors({
      origin: (origin) => allowedOrigin(origin),
      allowMethods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
      allowHeaders: ['Content-Type', 'Authorization'],
      maxAge: 600,
    }),
  );
  app.use('*', async (c, next) => {
    const fwd = c.req.header('x-forwarded-for')?.split(',')[0]?.trim();
    c.set('ip', fwd || c.req.header('x-real-ip') || 'local');
    const url = new URL(c.req.url);
    const proto = c.req.header('x-forwarded-proto') ?? url.protocol.replace(':', '');
    const host = c.req.header('x-forwarded-host') ?? url.host;
    c.set('origin', process.env.PUBLIC_API_URL?.replace(/\/$/, '') || `${proto}://${host}`);
    c.set('db', await getDb());
    await next();
  });
  // Body limits: media uploads up to ~5.5MB of base64, everything else 64KB
  app.use('/v1/media', bodyLimit({ maxSize: 6 * 1024 * 1024, onError: (c) => c.json({ error: { code: 'validation', message: 'La imagen es demasiado grande' } }, 413) }));
  app.use('*', async (c, next) => {
    if (c.req.path === '/v1/media') return next();
    // shared creations carry a whole game spec / voxel world (data ≤ 200 KB, checked again by the route)
    if (c.req.path.startsWith('/v1/creations')) return bodyLimit({ maxSize: 640 * 1024, onError: (cc) => cc.json({ error: { code: 'validation', message: 'Esa creación es demasiado grande' } }, 413) })(c, next);
    return bodyLimit({ maxSize: 64 * 1024, onError: (cc) => cc.json({ error: { code: 'validation', message: 'Solicitud demasiado grande' } }, 413) })(c, next);
  });
  app.use('*', rateLimit('global', 600, 60_000));

  app.get('/', (c) => c.json({ name: 'Pandi API', docs: '/health' }));
  app.get('/health', (c) => c.json({ ok: true, db: dbDriver, authMode: env.authMode, version: env.version }));

  const v1 = new Hono<AppEnv>();
  v1.route('/auth', authRoutes);
  v1.route('/webhooks', webhookRoutes);
  v1.route('/', mediaServeRoutes); // signature-protected, no auth header

  const authed = new Hono<AppEnv>();
  authed.use('*', requireAuth);
  authed.use('*', enforceBlocks); // what the kid's adults paused: a chat, a friend, chat, games or the app
  authed.route('/', meRoutes);
  authed.route('/', roomRoutes);
  authed.route('/', chatExtrasRoutes); // edit/delete, polls, buzz
  authed.route('/', stickerRoutes);
  authed.route('/', mediaUploadRoutes);
  authed.route('/', callRoutes);
  authed.route('/', kidRoutes);
  authed.route('/', gameRoutes);
  authed.route('/', gifRoutes);
  authed.route('/', screenTimeRoutes);
  authed.route('/', schoolRoutes);
  authed.route('/', studyRoutes);
  authed.route('/', profileRoutes);
  authed.route('/', avatarRoutes);
  authed.route('/', creatorRoutes); // Taller de juegos: idea → game spec (AI)
  authed.route('/', paradeRoutes); // Desfile de skins: daily theme, looks and star votes among friends
  authed.route('/', creationRoutes); // shared creations (Taller games + Mundo Pandi worlds)
  authed.route('/', filterRoutes); // kid-made video-call filters
  authed.route('/parent', parentCreationRoutes);
  authed.route('/', conquestRoutes); // Conquista de mundos: best time holds the flag (solo or for the club)
  authed.route('/', tycoonRoutes); // Mi tiendita: shop that grows with chores, homework and learning
  authed.route('/parent', parentTycoonRoutes);
  authed.route('/', clubRoutes); // Clubes: teams of friends + weekly league of clubs
  authed.route('/parent', parentClubRoutes);
  authed.route('/', progressRoutes); // XP, levels, challenges, wall, leaderboards
  authed.route('/', petRoutes); // Mascotas: eggs, collection, swaps
  authed.route('/', friendPetRoutes);
  authed.route('/parent', parentRoutes);
  authed.route('/parent', parentScreenTimeRoutes);
  authed.route('/parent', parentSchoolRoutes);
  authed.route('/parent', parentStudyRoutes);
  authed.route('/parent', parentProfileRoutes);
  authed.route('/parent', parentAvatarRoutes);
  authed.route('/parent', parentProgressRoutes);
  authed.route('/parent', parentPetRoutes); // pet swaps to approve, a child's pets
  authed.route('/admin', adminRoutes);
  v1.route('/', authed);
  app.route('/v1', v1);

  app.notFound((c) => c.json({ error: { code: 'not_found', message: 'Ruta no encontrada' } }, 404));
  app.onError((err, c) => {
    if (err instanceof ApiError) {
      return c.json({ error: { code: err.code, message: err.message, ...(err.details ? { details: err.details } : {}) } }, err.status);
    }
    const status = (err as { status?: number }).status;
    if (status === 413) return c.json({ error: { code: 'validation', message: 'Solicitud demasiado grande' } }, 413);
    console.error('[api] unhandled', err);
    return c.json({ error: { code: 'internal', message: 'Ocurrió un error inesperado' } }, 500);
  });
  return app;
}
