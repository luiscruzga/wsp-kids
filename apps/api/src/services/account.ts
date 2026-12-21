import { eq, inArray } from 'drizzle-orm';
import { clerk } from '../auth/clerk.js';
import type { DB } from '../db/client.js';
import { media, messages, parentChildren, users } from '../db/schema.js';
import { env } from '../env.js';
import { deleteMedia } from '../routes/media.js';

/**
 * Permanently deletes a user and their data (Google Play account-deletion requirement).
 * - Their media (and Vercel Blob files) and the messages they sent are deleted explicitly
 *   (`messages.senderId` is `set null`, so the cascade alone would keep their text).
 * - Everything else hangs from `users` with `onDelete: 'cascade'` (or `set null` for audit-style references).
 * - In Clerk mode the Clerk user is deleted too (errors are logged, never block the local deletion).
 */
export async function deleteUserAccount(db: DB, userId: string) {
  const [u] = await db.select({ id: users.id, clerkId: users.clerkId }).from(users).where(eq(users.id, userId)).limit(1);
  if (!u) return;
  const owned = await db.select({ id: media.id }).from(media).where(eq(media.ownerId, u.id));
  await deleteMedia(db, owned.map((m) => m.id));
  await db.delete(messages).where(eq(messages.senderId, u.id));
  await db.delete(users).where(eq(users.id, u.id));
  if (env.authMode === 'clerk' && u.clerkId) {
    await clerk()
      .users.deleteUser(u.clerkId)
      .catch((e) => console.error('[account] clerk deleteUser failed', (e as Error).message));
  }
}

/** Children whose only linked adult is `parentId` (they would be left without a tutor). */
export async function soleChildrenOf(db: DB, parentId: string): Promise<string[]> {
  const mine = await db.select({ childId: parentChildren.childId }).from(parentChildren).where(eq(parentChildren.parentId, parentId));
  if (!mine.length) return [];
  const links = await db
    .select({ childId: parentChildren.childId, parentId: parentChildren.parentId })
    .from(parentChildren)
    .where(inArray(parentChildren.childId, mine.map((m) => m.childId)));
  const others = new Set(links.filter((l) => l.parentId !== parentId).map((l) => l.childId));
  return mine.map((m) => m.childId).filter((id) => !others.has(id));
}
