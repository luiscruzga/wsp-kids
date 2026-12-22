import { eq } from 'drizzle-orm';
import { beforeAll, describe, expect, it } from 'vitest';
import { upsertFromClerk } from '../src/auth/clerk.js';
import { getDb } from '../src/db/client.js';
import { users } from '../src/db/schema.js';
import { newId } from '../src/lib/ids.js';

const clerkUser = (id: string, email: string, status: string, username: string | null = null, role = 'parent') => ({
  id,
  username,
  firstName: 'Ana',
  lastName: null,
  imageUrl: '',
  hasImage: false,
  publicMetadata: { role },
  primaryEmailAddress: { emailAddress: email, verification: { status } },
});

describe('upsertFromClerk', () => {
  let db: Awaited<ReturnType<typeof getDb>>;
  beforeAll(async () => {
    db = await getDb();
  });

  it('links a local account that has the same verified email', async () => {
    const id = newId();
    await db.insert(users).values({ id, email: 'Enlace@Pandi.test', displayName: 'Local', role: 'parent', username: 'local_enlace' });
    const row = await upsertFromClerk(db, clerkUser('user_link1', 'enlace@pandi.test', 'verified', null, 'admin'));
    expect(row?.id).toBe(id);
    expect(row?.clerkId).toBe('user_link1');
    expect(row?.role).toBe('admin');
    // a second sign-in finds it by Clerk id
    expect((await upsertFromClerk(db, clerkUser('user_link1', 'enlace@pandi.test', 'verified')))?.id).toBe(id);
  });

  it('does not link when the email is not verified', async () => {
    await db.insert(users).values({ id: newId(), email: 'sinverificar@pandi.test', displayName: 'Local', role: 'parent' });
    expect(await upsertFromClerk(db, clerkUser('user_unv', 'sinverificar@pandi.test', 'unverified'))).toBeNull();
  });

  it('does not take over an account linked to another Clerk user', async () => {
    await db.insert(users).values({ id: newId(), email: 'ocupado@pandi.test', displayName: 'Local', role: 'parent', clerkId: 'user_owner' });
    expect(await upsertFromClerk(db, clerkUser('user_other', 'ocupado@pandi.test', 'verified'))).toBeNull();
    const [owner] = await db.select().from(users).where(eq(users.clerkId, 'user_owner'));
    expect(owner?.email).toBe('ocupado@pandi.test');
  });

  it('creates a new user and drops a username already used in Pandi', async () => {
    await db.insert(users).values({ id: newId(), email: 'otra@pandi.test', displayName: 'Local', role: 'parent', username: 'repetido' });
    const row = await upsertFromClerk(db, clerkUser('user_new', 'nueva@pandi.test', 'verified', 'Repetido'));
    expect(row?.clerkId).toBe('user_new');
    expect(row?.username).toBeNull();
  });
});

describe('azpAllowed', () => {
  it('accepts native tokens without azp and only listed web origins', async () => {
    const { azpAllowed } = await import('../src/auth/clerk.js');
    const allowed = ['https://pandi-web.vercel.app'];
    expect(azpAllowed(undefined, allowed)).toBe(true);
    expect(azpAllowed('', allowed)).toBe(true);
    expect(azpAllowed('https://pandi-web.vercel.app', allowed)).toBe(true);
    expect(azpAllowed('https://evil.example', allowed)).toBe(false);
    expect(azpAllowed('https://anything.example', [])).toBe(true);
  });
});
