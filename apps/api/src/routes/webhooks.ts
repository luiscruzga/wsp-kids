import { Hono } from 'hono';
import { eq } from 'drizzle-orm';
import { Webhook } from 'svix';
import { upsertFromClerk } from '../auth/clerk.js';
import { users } from '../db/schema.js';
import { env } from '../env.js';
import { ApiError, notFound } from '../lib/errors.js';
import type { AppEnv } from '../types.js';

export const webhookRoutes = new Hono<AppEnv>();

interface ClerkUserJSON {
  id: string;
  username: string | null;
  first_name: string | null;
  last_name: string | null;
  image_url: string;
  has_image?: boolean;
  public_metadata: Record<string, unknown>;
  primary_email_address_id: string | null;
  email_addresses: { id: string; email_address: string; verification?: { status?: string | null } | null }[];
}

webhookRoutes.post('/clerk', async (c) => {
  if (env.authMode !== 'clerk' || !env.clerkWebhookSecret) throw notFound('Ruta');
  const payload = await c.req.text();
  let evt: { type: string; data: ClerkUserJSON & { deleted?: boolean } };
  try {
    // svix 2.x: verify() only checks the signature (returns nothing); the event is the payload itself
    new Webhook(env.clerkWebhookSecret).verify(payload, {
      'svix-id': c.req.header('svix-id') ?? '',
      'svix-timestamp': c.req.header('svix-timestamp') ?? '',
      'svix-signature': c.req.header('svix-signature') ?? '',
    });
    evt = JSON.parse(payload) as typeof evt;
  } catch {
    throw new ApiError(400, 'validation', 'Firma de webhook inválida');
  }
  const db = c.get('db');
  const d = evt.data;
  if (evt.type === 'user.created' || evt.type === 'user.updated') {
    const primary = d.email_addresses?.find((e) => e.id === d.primary_email_address_id) ?? d.email_addresses?.[0];
    await upsertFromClerk(db, {
      id: d.id,
      username: d.username,
      firstName: d.first_name,
      lastName: d.last_name,
      imageUrl: d.image_url,
      hasImage: d.has_image,
      publicMetadata: d.public_metadata ?? {},
      primaryEmailAddress: primary ? { emailAddress: primary.email_address, verification: primary.verification ?? null } : null,
    });
  } else if (evt.type === 'user.deleted' && d.id) {
    await db.update(users).set({ status: 'suspended', clerkId: null, updatedAt: new Date() }).where(eq(users.clerkId, d.id));
  }
  return c.json({ ok: true });
});
