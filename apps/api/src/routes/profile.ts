import { Hono } from 'hono';
import { and, count, desc, eq, inArray } from 'drizzle-orm';
import { z } from 'zod';
import { profileChanges } from '../db/schema.js';
import { notFound } from '../lib/errors.js';
import { body, param, query } from '../lib/http.js';
import { offsetOf, paged } from '../lib/pagination.js';
import { rateLimit } from '../lib/rate-limit.js';
import { requireChildOf, usersMap } from '../services/access.js';
import {
  applyProfilePatch,
  BIO_MAX,
  NAME_MAX_KID,
  NAME_MIN,
  presenceFor,
  resolveNameRequest,
  setActivity,
  STATUS_MAX,
  toProfileChange,
  visiblePresenceIds,
} from '../services/profile.js';
import { requireRole } from '../auth/middleware.js';
import type { AppEnv } from '../types.js';
import { buildMe } from './me.js';

export const profileRoutes = new Hono<AppEnv>();
export const parentProfileRoutes = new Hono<AppEnv>();
parentProfileRoutes.use('*', requireRole('parent', 'admin'));

/** A single emoji (or short emoji sequence): pictographs, no letters/digits. */
const zEmoji = z
  .string()
  .max(16)
  .refine((s) => s === '' || (/\p{Extended_Pictographic}/u.test(s) && !/[\p{L}\p{N}]/u.test(s.replace(/[\u{1F1E6}-\u{1F1FF}#*0-9\uFE0F\u20E3]/gu, ''))), 'Debe ser un emoji');

// ───────── Kid / any user: own profile ─────────

profileRoutes.patch('/me/profile', rateLimit('profile', 20, 60_000), async (c) => {
  const db = c.get('db');
  const user = c.get('user');
  const isKid = user.role === 'child';
  const input = await body(
    c,
    z
      .object({
        displayName: z.string().trim().min(NAME_MIN).max(isKid ? NAME_MAX_KID : 60).optional(),
        status: z
          .object({ emoji: zEmoji, text: z.string().max(STATUS_MAX), expiresIn: z.enum(['1h', '8h', 'today']).nullable().optional() })
          .strict()
          .nullable()
          .optional(),
        bio: z.string().max(BIO_MAX).nullable().optional(),
        showActivity: z.boolean().optional(),
      })
      .strict(),
  );
  const { user: updated, nameRequest } = await applyProfilePatch(db, user, input);
  return c.json({ me: await buildMe(db, updated), nameRequest: nameRequest ? toProfileChange(nameRequest) : null });
});

// ───────── Presence ─────────

profileRoutes.put('/presence', rateLimit('presence', 30, 60_000), async (c) => {
  const db = c.get('db');
  const user = c.get('user');
  const input = await body(
    c,
    z
      .object({
        activity: z
          .object({ kind: z.enum(['playing', 'learning']), label: z.string().max(60).nullable().optional(), ttlMinutes: z.number().int().min(1).max(180).optional() })
          .strict()
          .nullable(),
      })
      .strict(),
  );
  if (user.role !== 'child') return c.json({ ok: true });
  await setActivity(db, user, input.activity);
  return c.json({ ok: true });
});

profileRoutes.get('/presence', async (c) => {
  const db = c.get('db');
  const user = c.get('user');
  const q = query(c, z.object({ ids: z.string().max(2000).optional() }));
  const { ids: visible } = await visiblePresenceIds(db, user);
  let ids = visible;
  if (q.ids) {
    const wanted = new Set(q.ids.split(',').map((s) => s.trim()).filter(Boolean));
    ids = visible.filter((id) => wanted.has(id)); // strangers are silently left out
  }
  return c.json({ items: await presenceFor(db, user, ids.slice(0, 200)), serverTime: new Date().toISOString() });
});

// ───────── Parents ─────────

parentProfileRoutes.get('/children/:id/profile-changes', async (c) => {
  const db = c.get('db');
  const user = c.get('user');
  const child = await requireChildOf(db, user, param(c, 'id'));
  const q = query(
    c,
    z.object({
      page: z.coerce.number().int().min(1).default(1),
      pageSize: z.coerce.number().int().min(1).max(50).default(20),
      status: z.enum(['pending', 'applied', 'approved', 'rejected', 'blocked']).optional(),
      field: z.enum(['displayName', 'status', 'bio']).optional(),
      sort: z.enum(['createdAt']).default('createdAt'),
      order: z.enum(['asc', 'desc']).default('desc'),
    }),
  );
  const where = and(eq(profileChanges.userId, child.id), q.status ? eq(profileChanges.status, q.status) : undefined, q.field ? eq(profileChanges.field, q.field) : undefined);
  const [{ total }] = (await db.select({ total: count() }).from(profileChanges).where(where)) as [{ total: number }];
  const rows = await db
    .select()
    .from(profileChanges)
    .where(where)
    .orderBy(q.order === 'asc' ? profileChanges.createdAt : desc(profileChanges.createdAt))
    .limit(q.pageSize)
    .offset(offsetOf(q.page, q.pageSize));
  const deciders = await usersMap(db, rows.map((r) => r.decidedBy ?? ''));
  return c.json(paged(rows.map((r) => toProfileChange(r, child, r.decidedBy ? deciders.get(r.decidedBy) : undefined)), Number(total), q.page, q.pageSize));
});

parentProfileRoutes.post('/profile-changes/:id/resolve', async (c) => {
  const db = c.get('db');
  const user = c.get('user');
  const input = await body(c, z.object({ approve: z.boolean() }).strict());
  const [change] = await db.select().from(profileChanges).where(eq(profileChanges.id, param(c, 'id'))).limit(1);
  if (!change) throw notFound('Solicitud');
  const child = await requireChildOf(db, user, change.userId).catch(() => {
    throw notFound('Solicitud');
  });
  const row = await resolveNameRequest(db, user, change, input.approve);
  return c.json(toProfileChange(row, child, user));
});

/** Pending name requests across all of the parent's children (for badges). */
parentProfileRoutes.get('/profile-changes/pending', async (c) => {
  const db = c.get('db');
  const user = c.get('user');
  const { ids } = await visiblePresenceIds(db, user);
  if (!ids.length) return c.json({ items: [] });
  const rows = await db
    .select()
    .from(profileChanges)
    .where(and(inArray(profileChanges.userId, ids), eq(profileChanges.status, 'pending')))
    .orderBy(desc(profileChanges.createdAt))
    .limit(50);
  const kids = await usersMap(db, rows.map((r) => r.userId));
  return c.json({ items: rows.map((r) => toProfileChange(r, kids.get(r.userId))) });
});
