import { Hono } from 'hono';
import { eq } from 'drizzle-orm';
import { z } from 'zod';
import { requireRole } from '../auth/middleware.js';
import { users } from '../db/schema.js';
import { inappropriate, notFound } from '../lib/errors.js';
import { body, param } from '../lib/http.js';
import { rateLimit } from '../lib/rate-limit.js';
import { analyze } from '../moderation/index.js';
import { refreshTerms } from '../services/messages.js';
import { approvedFriendIds, isParentOf, requireChildOf } from '../services/access.js';
import { toUser } from '../services/serialize.js';
import { buyItem, tycoonCatalog, tycoonState, TYCOON_ITEMS, TYCOON_NAME_MAX, TYCOON_SHOPS, updateTycoon } from '../services/tycoon.js';
import type { AppEnv } from '../types.js';

const zItemId = z.enum(TYCOON_ITEMS.map((i) => i.id) as [string, ...string[]]);
const buyInput = z.object({ itemId: z.string().min(1).max(40) }).strict();
const patchInput = z
  .object({
    shop: z.enum(TYCOON_SHOPS.map((s) => s.id) as [string, ...string[]]).optional(),
    name: z.string().trim().min(1).max(TYCOON_NAME_MAX).nullable().optional(),
    layout: z.object({ hidden: z.array(zItemId).max(TYCOON_ITEMS.length) }).strict().optional(),
  })
  .strict();

/** "Mi tiendita": the kid's shop grows with coins earned by chores, homework and learning. */
export const tycoonRoutes = new Hono<AppEnv>();

/** Static catalog (shops, stages, upgrades, how coins are earned). */
tycoonRoutes.get('/tycoon/catalog', (c) => c.json(tycoonCatalog()));

tycoonRoutes.get('/tycoon', requireRole('child'), async (c) => c.json(await tycoonState(c.get('db'), c.get('user').id, true)));

tycoonRoutes.post('/tycoon/buy', requireRole('child'), rateLimit('tycoon-buy', 30, 60_000), async (c) => {
  const { itemId } = await body(c, buyInput);
  const r = await buyItem(c.get('db'), c.get('user').id, itemId);
  return c.json(r);
});

tycoonRoutes.patch('/tycoon', requireRole('child'), async (c) => {
  const input = await body(c, patchInput);
  if (input.name) await refreshTerms(c.get('db'));
  if (input.name && analyze(input.name).flagged) throw inappropriate('Ese nombre tiene palabras que no usamos en Pandi. ¡Prueba con otro! 🙂');
  return c.json(await updateTycoon(c.get('db'), c.get('user').id, { shop: input.shop, name: input.name, hidden: input.layout?.hidden }));
});

/** A friend's shop, read-only (approved friends, the kid's parents, admins). Anyone else → 404. */
tycoonRoutes.get('/users/:id/tycoon', async (c) => {
  const db = c.get('db');
  const me = c.get('user');
  const id = param(c, 'id');
  const [owner] = await db.select().from(users).where(eq(users.id, id)).limit(1);
  if (!owner || owner.role !== 'child') throw notFound('Tiendita');
  const allowed =
    me.id === id ||
    me.role === 'admin' ||
    (me.role === 'child' && (await approvedFriendIds(db, me.id)).includes(id)) ||
    (me.role === 'parent' && (await isParentOf(db, me.id, id)));
  if (!allowed) throw notFound('Tiendita');
  return c.json({ owner: toUser(owner), ...(await tycoonState(db, id, false)) });
});

export const parentTycoonRoutes = new Hono<AppEnv>();

/** The child's shop with the coin breakdown (where the coins came from). */
parentTycoonRoutes.get('/children/:id/tycoon', async (c) => {
  const db = c.get('db');
  const child = await requireChildOf(db, c.get('user'), param(c, 'id'));
  return c.json(await tycoonState(db, child.id, true));
});
