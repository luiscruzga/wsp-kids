import type { MiddlewareHandler } from 'hono';
import { eq } from 'drizzle-orm';
import { jwtVerify, SignJWT } from 'jose';
import { users, type UserRow } from '../db/schema.js';
import { env } from '../env.js';
import { forbidden, unauthorized } from '../lib/errors.js';
import type { AppEnv } from '../types.js';
import { loadOrCreateClerkUser, verifyClerkToken } from './clerk.js';

const mockKey = () => new TextEncoder().encode(env.mockJwtSecret);

export async function signMockToken(userId: string) {
  return new SignJWT({ typ: 'pandi-mock' })
    .setProtectedHeader({ alg: 'HS256' })
    .setSubject(userId)
    .setIssuedAt()
    .setIssuer('pandi-api')
    .setExpirationTime('30d')
    .sign(mockKey());
}

async function verifyMock(token: string): Promise<string | null> {
  try {
    const { payload } = await jwtVerify(token, mockKey(), { issuer: 'pandi-api', algorithms: ['HS256'] });
    return payload.typ === 'pandi-mock' && typeof payload.sub === 'string' ? payload.sub : null;
  } catch {
    return null;
  }
}

/** Requires a valid bearer token; loads the local user into c.var.user. */
export const requireAuth: MiddlewareHandler<AppEnv> = async (c, next) => {
  const header = c.req.header('authorization') ?? '';
  const token = header.startsWith('Bearer ') ? header.slice(7).trim() : '';
  if (!token || token.length > 4096) throw unauthorized();
  const db = c.get('db');
  let user: UserRow | null | undefined = null;
  if (env.authMode === 'mock') {
    const id = await verifyMock(token);
    if (id) [user] = await db.select().from(users).where(eq(users.id, id)).limit(1);
  } else {
    const clerkId = await verifyClerkToken(token);
    if (clerkId) user = await loadOrCreateClerkUser(db, clerkId);
  }
  if (!user) throw unauthorized('Sesión inválida o expirada');
  if (user.status === 'suspended') throw forbidden('Tu cuenta está suspendida. Contacta a un administrador.');
  // throttle last-seen writes to one per minute
  if (!user.lastSeenAt || Date.now() - user.lastSeenAt.getTime() > 60_000) {
    const now = new Date();
    user = { ...user, lastSeenAt: now };
    await db.update(users).set({ lastSeenAt: now }).where(eq(users.id, user.id));
  }
  c.set('user', user);
  await next();
};

export function requireRole(...roles: UserRow['role'][]): MiddlewareHandler<AppEnv> {
  return async (c, next) => {
    const u = c.get('user');
    if (!u || !roles.includes(u.role)) throw forbidden();
    await next();
  };
}
