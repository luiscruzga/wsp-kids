import { createClerkClient, verifyToken, type ClerkClient } from '@clerk/backend';
import { and, eq, isNull, ne, sql } from 'drizzle-orm';
import type { DB } from '../db/client.js';
import { users, type UserRow } from '../db/schema.js';
import { env } from '../env.js';
import { friendCode, newId } from '../lib/ids.js';

let client: ClerkClient | null = null;
export function clerk(): ClerkClient {
  if (!client) client = createClerkClient({ secretKey: env.clerkSecretKey, publishableKey: env.clerkPublishableKey || undefined });
  return client;
}

/**
 * Allowed `azp` (authorized party) of a session token. Browsers always send an Origin, so web tokens carry `azp` and
 * must come from CLERK_AUTHORIZED_PARTIES. The Android app has no Origin and its tokens carry no `azp`: those are
 * accepted (Clerk's own check would reject them whenever authorizedParties is set).
 */
export function azpAllowed(azp: unknown, allowed: string[]): boolean {
  if (azp === undefined || azp === null || azp === '') return true;
  return !allowed.length || (typeof azp === 'string' && allowed.includes(azp));
}

export async function verifyClerkToken(token: string): Promise<string | null> {
  try {
    const payload = await verifyToken(token, { secretKey: env.clerkSecretKey });
    if (!azpAllowed(payload.azp, env.clerkAuthorizedParties)) {
      console.warn('[clerk] token rejected: authorized party not allowed', JSON.stringify(payload.azp));
      return null;
    }
    return typeof payload.sub === 'string' ? payload.sub : null;
  } catch (e) {
    // only the reason (never the token)
    console.warn('[clerk] token rejected:', (e as { reason?: string })?.reason ?? (e as Error)?.message ?? 'unknown');
    return null;
  }
}

type Role = 'admin' | 'parent' | 'child';
const asRole = (v: unknown): Role => (v === 'admin' || v === 'child' || v === 'parent' ? v : 'parent');

interface ClerkUserLike {
  id: string;
  username: string | null;
  firstName: string | null;
  lastName: string | null;
  imageUrl: string;
  hasImage?: boolean;
  publicMetadata: Record<string, unknown>;
  primaryEmailAddress?: ClerkEmailLike | null;
  emailAddresses?: ClerkEmailLike[];
}

interface ClerkEmailLike {
  emailAddress: string;
  verification?: { status?: string | null } | null;
}

const primaryEmail = (u: ClerkUserLike) => u.primaryEmailAddress ?? u.emailAddresses?.[0] ?? null;

export function clerkUserFields(u: ClerkUserLike) {
  const email = primaryEmail(u)?.emailAddress ?? null;
  const name = [u.firstName, u.lastName].filter(Boolean).join(' ').trim() || u.username || email?.split('@')[0] || 'Usuario';
  return {
    clerkId: u.id,
    username: u.username,
    email,
    displayName: name,
    avatarUrl: u.hasImage === false ? null : u.imageUrl || null,
    role: asRole(u.publicMetadata?.role),
  };
}

/** True when another local user already uses this username (case-insensitive). */
async function usernameTaken(db: DB, username: string | null, exceptId?: string): Promise<boolean> {
  if (!username) return false;
  const rows = await db
    .select({ id: users.id })
    .from(users)
    .where(and(sql`lower(${users.username}) = ${username.toLowerCase()}`, exceptId ? ne(users.id, exceptId) : undefined))
    .limit(1);
  return rows.length > 0;
}

/**
 * Upserts a local user row from Clerk data. Role is taken from publicMetadata (default parent).
 * A local account with the same **verified** email and no Clerk link (for example one made in demo mode)
 * is linked instead of duplicated. Returns null when the row cannot be created (email owned by another
 * Clerk user, or not verified while a local account already has it).
 */
export async function upsertFromClerk(db: DB, u: ClerkUserLike): Promise<UserRow | null> {
  const f = clerkUserFields(u);
  const update = async (existing: UserRow) => {
    const [row] = await db
      .update(users)
      .set({
        clerkId: u.id,
        // a Clerk username already used by someone else in Pandi keeps the local one
        username: (await usernameTaken(db, f.username, existing.id)) ? existing.username : f.username,
        email: f.email,
        displayName: f.displayName,
        role: f.role,
        // keep a custom avatar chosen in Pandi if Clerk has none
        avatarUrl: f.avatarUrl ?? existing.avatarUrl,
        updatedAt: new Date(),
      })
      .where(eq(users.id, existing.id))
      .returning();
    return row ?? null;
  };

  const [existing] = await db.select().from(users).where(eq(users.clerkId, u.id)).limit(1);
  if (existing) return update(existing);

  if (f.email && primaryEmail(u)?.verification?.status === 'verified') {
    const [byEmail] = await db
      .select()
      .from(users)
      .where(and(sql`lower(${users.email}) = ${f.email.toLowerCase()}`, isNull(users.clerkId)))
      .limit(1);
    if (byEmail) return update(byEmail);
  }

  const username = (await usernameTaken(db, f.username)) ? null : f.username;
  const [row] = await db
    .insert(users)
    .values({ id: newId(), ...f, username, friendCode: f.role === 'child' ? friendCode() : null })
    .onConflictDoNothing()
    .returning();
  if (row) return row;
  const [again] = await db.select().from(users).where(eq(users.clerkId, u.id)).limit(1);
  if (!again) console.error('[clerk] could not create a local user: the email is already used by another account');
  return again ?? null;
}

export async function loadOrCreateClerkUser(db: DB, clerkId: string): Promise<UserRow | null> {
  const [existing] = await db.select().from(users).where(eq(users.clerkId, clerkId)).limit(1);
  if (existing) return existing;
  try {
    const cu = await clerk().users.getUser(clerkId);
    return upsertFromClerk(db, cu as unknown as ClerkUserLike);
  } catch (e) {
    console.error('[clerk] getUser failed', e);
    return null;
  }
}
