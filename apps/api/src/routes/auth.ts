import { Hono } from 'hono';
import { and, asc, eq, ilike, or, sql } from 'drizzle-orm';
import { z } from 'zod';
import { authAttempts, users, type UserRow } from '../db/schema.js';
import { env, livekitEnabled } from '../env.js';
import { hashCode, hashPassword, safeEqual, verifyPassword } from '../lib/crypto.js';
import { ApiError, badRequest, conflict, notFound, unauthorized } from '../lib/errors.js';
import { body } from '../lib/http.js';
import { newId, sixDigitCode } from '../lib/ids.js';
import { rateLimit } from '../lib/rate-limit.js';
import { signMockToken } from '../auth/middleware.js';
import { toUser } from '../services/serialize.js';
import type { AppEnv } from '../types.js';

export const authRoutes = new Hono<AppEnv>();

authRoutes.get('/config', (c) =>
  c.json({
    authMode: env.authMode,
    livekit: livekitEnabled(),
    webPushPublicKey: env.vapidPublic || null,
    demo: env.demo,
  }),
);

const mock = new Hono<AppEnv>();
mock.use('*', async (c, next) => {
  if (env.authMode !== 'mock') throw notFound('Ruta');
  await next();
});
mock.use('*', rateLimit('auth', 20, 60_000));

const CODE_TTL_MS = 10 * 60_000;
const DEV_CODE = '123456';
const devCodesAllowed = () => env.mockShowCodes || !env.isProd;

async function createAttempt(c: { get: (k: 'db') => AppEnv['Variables']['db'] }, kind: 'login' | 'signup' | 'reset', data: { userId?: string | null; email?: string | null; payload?: Record<string, string> }) {
  const code = sixDigitCode();
  const id = newId();
  await c.get('db').insert(authAttempts).values({
    id,
    kind,
    userId: data.userId ?? null,
    email: data.email ?? null,
    codeHash: hashCode(code),
    payload: data.payload ?? null,
    expiresAt: new Date(Date.now() + CODE_TTL_MS),
  });
  if (!env.isTest) console.info(`[mock-auth] código ${kind} para ${data.email ?? data.userId}: ${code}`);
  return { attemptId: id, ...(env.mockShowCodes ? { devCode: code } : {}) };
}

async function consumeAttempt(db: AppEnv['Variables']['db'], attemptId: string, code: string, kind?: 'login' | 'signup' | 'reset') {
  const [a] = await db.select().from(authAttempts).where(eq(authAttempts.id, attemptId)).limit(1);
  if (!a || a.consumedAt || a.expiresAt < new Date() || (kind && a.kind !== kind)) throw badRequest('El código expiró o no es válido. Pide uno nuevo.');
  if (a.attempts >= 5) throw new ApiError(429, 'rate_limited', 'Demasiados intentos. Pide un código nuevo.');
  const ok = safeEqual(hashCode(code), a.codeHash) || (devCodesAllowed() && code === DEV_CODE);
  if (!ok) {
    await db.update(authAttempts).set({ attempts: a.attempts + 1 }).where(eq(authAttempts.id, a.id));
    throw badRequest('Código incorrecto');
  }
  await db.update(authAttempts).set({ consumedAt: new Date() }).where(eq(authAttempts.id, a.id));
  return a;
}

const isDemoUser = (u: UserRow) => env.demo && (u.email?.endsWith('@pandi.dev') || u.role === 'child');

mock.get('/users', async (c) => {
  const db = c.get('db');
  if (!env.demo) return c.json({ items: [] });
  const rows = await db
    .select()
    .from(users)
    .where(and(eq(users.status, 'active'), or(ilike(users.email, '%@pandi.dev'), eq(users.role, 'child'))))
    .orderBy(asc(users.role), asc(users.displayName))
    .limit(50);
  return c.json({ items: rows.filter(isDemoUser).map((u) => toUser(u, true)) });
});

mock.post('/login', async (c) => {
  const db = c.get('db');
  const input = await body(c, z.object({ identifier: z.string().trim().min(2).max(120), password: z.string().min(1).max(200), quick: z.boolean().optional() }));
  const ident = input.identifier.toLowerCase();
  const [u] = await db
    .select()
    .from(users)
    .where(or(sql`lower(${users.email}) = ${ident}`, sql`lower(${users.username}) = ${ident}`))
    .limit(1);
  if (!u || !(await verifyPassword(input.password, u.passwordHash))) throw unauthorized('Usuario o contraseña incorrectos');
  if (u.status === 'suspended') throw new ApiError(403, 'forbidden', 'Tu cuenta está suspendida');
  // Kids (no email) and quick demo logins skip the second factor.
  if (u.role === 'child' || !u.email || (input.quick && isDemoUser(u))) {
    return c.json({ status: 'complete', token: await signMockToken(u.id), user: toUser(u, true) });
  }
  const attempt = await createAttempt(c, 'login', { userId: u.id, email: u.email });
  return c.json({ status: 'needs_code', ...attempt });
});

mock.post('/verify', async (c) => {
  const db = c.get('db');
  const input = await body(c, z.object({ attemptId: z.string().uuid(), code: z.string().regex(/^\d{6}$/) }));
  const a = await consumeAttempt(db, input.attemptId, input.code);
  if (a.kind === 'reset') throw badRequest('Usa /reset/confirm para este código');
  let user: UserRow | undefined;
  if (a.kind === 'login') {
    [user] = await db.select().from(users).where(eq(users.id, a.userId!)).limit(1);
  } else {
    const p = a.payload ?? {};
    const [exists] = await db.select({ id: users.id }).from(users).where(sql`lower(${users.email}) = ${p.email!.toLowerCase()}`).limit(1);
    if (exists) throw conflict('Ya existe una cuenta con ese email');
    [user] = await db
      .insert(users)
      .values({ id: newId(), role: 'parent', email: p.email!, displayName: p.displayName!, passwordHash: p.passwordHash!, avatarUrl: p.avatarUrl || null })
      .returning();
  }
  if (!user) throw unauthorized();
  return c.json({ token: await signMockToken(user.id), user: toUser(user, true) });
});

mock.post('/signup', async (c) => {
  const db = c.get('db');
  const input = await body(
    c,
    z.object({ email: z.string().trim().toLowerCase().email().max(120), password: z.string().min(8).max(200), displayName: z.string().trim().min(2).max(60) }),
  );
  const [exists] = await db.select({ id: users.id }).from(users).where(sql`lower(${users.email}) = ${input.email}`).limit(1);
  if (exists) throw conflict('Ya existe una cuenta con ese email');
  const attempt = await createAttempt(c, 'signup', {
    email: input.email,
    payload: {
      email: input.email,
      displayName: input.displayName,
      passwordHash: await hashPassword(input.password),
      avatarUrl: `https://api.dicebear.com/9.x/notionists/png?seed=${encodeURIComponent(input.displayName)}&size=128`,
    },
  });
  return c.json(attempt);
});

mock.post('/reset/request', async (c) => {
  const db = c.get('db');
  const input = await body(c, z.object({ email: z.string().trim().toLowerCase().email().max(120) }));
  const [u] = await db.select().from(users).where(sql`lower(${users.email}) = ${input.email}`).limit(1);
  // Same response whether or not the account exists (no user enumeration).
  const attempt = await createAttempt(c, 'reset', { userId: u?.id ?? null, email: input.email });
  return c.json(u ? attempt : { attemptId: attempt.attemptId });
});

mock.post('/reset/confirm', async (c) => {
  const db = c.get('db');
  const input = await body(c, z.object({ attemptId: z.string().uuid(), code: z.string().regex(/^\d{6}$/), password: z.string().min(8).max(200) }));
  const a = await consumeAttempt(db, input.attemptId, input.code, 'reset');
  if (!a.userId) throw badRequest('El código expiró o no es válido. Pide uno nuevo.');
  const [user] = await db
    .update(users)
    .set({ passwordHash: await hashPassword(input.password), updatedAt: new Date() })
    .where(eq(users.id, a.userId))
    .returning();
  if (!user) throw unauthorized();
  return c.json({ token: await signMockToken(user.id), user: toUser(user, true) });
});

authRoutes.route('/mock', mock);
