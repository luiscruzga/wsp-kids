import { Hono } from 'hono';
import { desc, eq } from 'drizzle-orm';
import { z } from 'zod';
import { alerts, games, locations, purchaseRequests } from '../db/schema.js';
import { forbidden, notFound } from '../lib/errors.js';
import { body, zId } from '../lib/http.js';
import { newId } from '../lib/ids.js';
import { rateLimit } from '../lib/rate-limit.js';
import { formatClp, purchaseDto, purchaseDtos } from '../services/purchases.js';
import { getSettings, parentIdsOf } from '../services/access.js';
import { notifyUsers } from '../services/push.js';
import type { AppEnv } from '../types.js';

export const kidRoutes = new Hono<AppEnv>();

kidRoutes.post('/sos', rateLimit('sos', 5, 60_000), async (c) => {
  const db = c.get('db');
  const user = c.get('user');
  if (user.role !== 'child') throw forbidden('Solo disponible para niños');
  const input = await body(c, z.object({ lat: z.number().min(-90).max(90).optional(), lng: z.number().min(-180).max(180).optional(), note: z.string().trim().max(300).optional() }));
  if (input.lat !== undefined && input.lng !== undefined) {
    await db
      .insert(locations)
      .values({ childId: user.id, lat: input.lat, lng: input.lng })
      .onConflictDoUpdate({ target: locations.childId, set: { lat: input.lat, lng: input.lng, updatedAt: new Date() } });
  }
  await db.insert(alerts).values({
    id: newId(),
    childId: user.id,
    category: 'sos',
    severity: 'high',
    excerpt: input.note || `${user.displayName} presionó el botón de ayuda`,
    meta: { lat: input.lat, lng: input.lng, note: input.note },
  });
  const parents = (await parentIdsOf(db, [user.id])).get(user.id) ?? [];
  await notifyUsers(
    db,
    parents,
    {
      type: 'sos',
      title: `🆘 ${user.displayName} necesita ayuda`,
      body: input.note ? `"${input.note}"` : 'Presionó el botón de ayuda. Toca para ver su ubicación.',
      data: { childId: user.id, lat: input.lat, lng: input.lng },
    },
    true,
    'alerts',
  );
  return c.json({ ok: true });
});

kidRoutes.post('/purchase-requests', rateLimit('purchase', 10, 60_000), async (c) => {
  const db = c.get('db');
  const user = c.get('user');
  if (user.role !== 'child') throw forbidden('Solo disponible para niños');
  const input = await body(c, z.object({ item: z.string().trim().min(2).max(120), amountClp: z.number().int().min(0).max(10_000_000), gameId: zId.optional(), note: z.string().trim().max(300).optional() }));
  if (input.gameId) {
    const [g] = await db.select({ id: games.id }).from(games).where(eq(games.id, input.gameId)).limit(1);
    if (!g) throw notFound('Juego');
  }
  const [row] = await db
    .insert(purchaseRequests)
    .values({ id: newId(), childId: user.id, item: input.item, amountClp: input.amountClp, gameId: input.gameId ?? null, note: input.note ?? null })
    .returning();
  const settings = await getSettings(db, user.id);
  const parents = (await parentIdsOf(db, [user.id])).get(user.id) ?? [];
  const over = settings.monthlyBudgetClp > 0 && input.amountClp > settings.monthlyBudgetClp ? ' (supera el presupuesto mensual)' : '';
  await notifyUsers(db, parents, {
    type: 'purchase',
    title: `🛒 ${user.displayName} pide permiso para comprar`,
    body: `${input.item} · ${formatClp(input.amountClp)}${over}`,
    data: { purchaseId: row!.id, childId: user.id },
  });
  return c.json(await purchaseDto(db, row!), 201);
});

kidRoutes.get('/purchase-requests', async (c) => {
  const db = c.get('db');
  const user = c.get('user');
  const rows = await db.select().from(purchaseRequests).where(eq(purchaseRequests.childId, user.id)).orderBy(desc(purchaseRequests.createdAt)).limit(100);
  return c.json({ items: await purchaseDtos(db, rows) });
});
