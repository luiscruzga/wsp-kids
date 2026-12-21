import { Hono } from 'hono';
import { and, count, desc, eq, inArray, type SQL } from 'drizzle-orm';
import { z } from 'zod';
import { requireRole } from '../auth/middleware.js';
import type { DB } from '../db/client.js';
import { choreTasks, media, timeRequests, type ChoreTaskRow, type UserRow } from '../db/schema.js';
import { audit } from '../lib/audit.js';
import { ApiError, conflict, disabled, forbidden, inappropriate, notFound } from '../lib/errors.js';
import { body, param, query, zDay, zId } from '../lib/http.js';
import { newId } from '../lib/ids.js';
import { offsetOf, paged } from '../lib/pagination.js';
import { rateLimit } from '../lib/rate-limit.js';
import { analyze } from '../moderation/index.js';
import { childIdsOf, getSettings, parentIdsOf, requireChildOf, usersMap } from '../services/access.js';
import { notifyUsers } from '../services/push.js';
import { addBonus, latestPending, screenTimeHistory, screenTimeStatus, tickUsage, toChoreTasks, toTimeRequest } from '../services/screen-time.js';
import { awardBehaviorXp } from '../services/progress.js';
import type { AppEnv } from '../types.js';

const zTitle = z.string().trim().min(1).max(60);
const zEmoji = z.string().trim().min(1).max(16);
const zReward = z.number().int().min(5).max(240);

function requireChild(user: UserRow) {
  if (user.role !== 'child') throw forbidden('Solo disponible para niños');
}

const clean = (text: string | undefined) => {
  if (text && analyze(text).flagged) throw inappropriate('Ese texto no está permitido en Pandi');
  return text?.trim() || null;
};

async function parentsOf(db: DB, childId: string) {
  return (await parentIdsOf(db, [childId])).get(childId) ?? [];
}

// ───────────────────────────── Kid ─────────────────────────────
// None of these routes are blocked when the time is up (the kid must be able to ask for more).

export const screenTimeRoutes = new Hono<AppEnv>();

screenTimeRoutes.get('/screen-time', async (c) => {
  const user = c.get('user');
  requireChild(user);
  return c.json(await screenTimeStatus(c.get('db'), user.id, c.get('origin')));
});

/** Usage tick for screens that don't poll /sync. Same accounting as /sync. */
screenTimeRoutes.post('/screen-time/heartbeat', rateLimit('screen-heartbeat', 30, 60_000), async (c) => {
  const db = c.get('db');
  const user = c.get('user');
  requireChild(user);
  await tickUsage(db, user.id);
  return c.json(await screenTimeStatus(db, user.id, c.get('origin')));
});

screenTimeRoutes.post('/screen-time/requests', rateLimit('time-request', 6, 10 * 60_000), async (c) => {
  const db = c.get('db');
  const user = c.get('user');
  requireChild(user);
  const input = await body(
    c,
    z.object({ minutes: z.union([z.literal(10), z.literal(15), z.literal(30), z.literal(60)]), reason: z.string().trim().max(120).optional() }).strict(),
  );
  const reason = clean(input.reason);
  if (await latestPending(db, user.id)) throw new ApiError(409, 'already_pending', 'Ya pediste más tiempo 🙏. Espera la respuesta de tus papás.');
  const [row] = await db.insert(timeRequests).values({ id: newId(), childId: user.id, minutes: input.minutes, reason }).returning();
  await notifyUsers(db, await parentsOf(db, user.id), {
    type: 'time_request',
    title: `⏰ ${user.displayName} pide ${input.minutes} minutos más de Pandi`,
    body: reason ? `"${reason}"` : 'Toca para responder: dar tiempo, decir que no o pedir una tarea.',
    data: { requestId: row!.id, childId: user.id },
  });
  return c.json(toTimeRequest(row!), 201);
});

screenTimeRoutes.post('/screen-time/tasks/:id/done', rateLimit('task-done', 20, 60_000), async (c) => {
  const db = c.get('db');
  const user = c.get('user');
  requireChild(user);
  const input = await body(c, z.object({ note: z.string().trim().max(200).optional(), mediaId: z.string().uuid().optional() }).strict());
  const [task] = await db.select().from(choreTasks).where(and(eq(choreTasks.id, param(c, 'id')), eq(choreTasks.childId, user.id))).limit(1);
  if (!task) throw notFound('Tarea');
  if (task.status !== 'open' && task.status !== 'rejected') throw conflict('Esta tarea ya fue enviada');
  const note = clean(input.note);
  if (input.mediaId) {
    if (!(await getSettings(db, user.id)).canImages) throw disabled('Tus papás desactivaron las fotos. Puedes enviar la tarea sin foto.');
    const [m] = await db.select({ ownerId: media.ownerId }).from(media).where(eq(media.id, input.mediaId)).limit(1);
    if (!m || m.ownerId !== user.id) throw notFound('Imagen');
  }
  const [updated] = await db
    .update(choreTasks)
    .set({ status: 'submitted', note, photoMediaId: input.mediaId ?? null, submittedAt: new Date(), reviewedAt: null, reviewedBy: null })
    .where(eq(choreTasks.id, task.id))
    .returning();
  await notifyUsers(db, await parentsOf(db, user.id), {
    type: 'task_submitted',
    title: `✅ ${user.displayName} terminó: ${task.emoji} ${task.title}`,
    body: note ? `"${note}"` : `Revisa y aprueba para darle ${task.rewardMinutes} minutos.`,
    data: { taskId: task.id, childId: user.id },
  });
  return c.json((await toChoreTasks(db, [updated!], c.get('origin')))[0]);
});

// ───────────────────────────── Parent ─────────────────────────────

export const parentScreenTimeRoutes = new Hono<AppEnv>();
parentScreenTimeRoutes.use('*', requireRole('parent', 'admin'));

const pageParams = { page: z.coerce.number().int().min(1).default(1), pageSize: z.coerce.number().int().min(1).max(50).default(20) };

/** The caller's children (admins: only the ones linked to them, like parents). 404 if childId is not one of them. */
async function scopeChildren(db: DB, user: UserRow, childId?: string) {
  const kids = await childIdsOf(db, user.id);
  if (childId) {
    if (!kids.includes(childId)) throw notFound('Niño/a');
    return [childId];
  }
  return kids;
}

parentScreenTimeRoutes.get('/screen-time/requests', async (c) => {
  const db = c.get('db');
  const q = query(c, z.object({ status: z.enum(['pending', 'all']).default('pending'), childId: zId.optional(), ...pageParams }));
  const kids = await scopeChildren(db, c.get('user'), q.childId);
  if (!kids.length) return c.json(paged([], 0, q.page, q.pageSize));
  const conds: SQL[] = [inArray(timeRequests.childId, kids)];
  if (q.status === 'pending') conds.push(eq(timeRequests.status, 'pending'));
  const where = and(...conds);
  const [{ total }] = (await db.select({ total: count() }).from(timeRequests).where(where)) as [{ total: number }];
  const rows = await db.select().from(timeRequests).where(where).orderBy(desc(timeRequests.createdAt)).limit(q.pageSize).offset(offsetOf(q.page, q.pageSize));
  const umap = await usersMap(db, rows.map((r) => r.childId));
  return c.json(paged(rows.map((r) => toTimeRequest(r, umap.get(r.childId))), Number(total), q.page, q.pageSize));
});

const resolveInput = z.discriminatedUnion('action', [
  z.object({ action: z.literal('approve'), minutes: zReward.optional() }).strict(),
  z.object({ action: z.literal('deny'), message: z.string().trim().max(120).optional() }).strict(),
  z
    .object({ action: z.literal('task'), taskId: zId.optional(), task: z.object({ title: zTitle, emoji: zEmoji, rewardMinutes: zReward }).strict().optional() })
    .strict()
    .refine((v) => Boolean(v.taskId) !== Boolean(v.task), 'Indica taskId o task (solo uno)'),
]);

parentScreenTimeRoutes.post('/screen-time/requests/:id/resolve', async (c) => {
  const db = c.get('db');
  const user = c.get('user');
  const [req] = await db.select().from(timeRequests).where(eq(timeRequests.id, param(c, 'id'))).limit(1);
  if (!req || !(await childIdsOf(db, user.id)).includes(req.childId)) throw notFound('Solicitud');
  const input = await body(c, resolveInput);
  if (req.status !== 'pending') throw conflict('Esta solicitud ya fue respondida');
  const now = new Date();
  let patch: Partial<typeof timeRequests.$inferInsert>;
  if (input.action === 'approve') {
    const minutes = input.minutes ?? req.minutes;
    await addBonus(db, req.childId, minutes);
    patch = { status: 'approved', grantedMinutes: minutes };
    await notifyUsers(db, [req.childId], { type: 'time_granted', title: `¡Te dieron ${minutes} minutos más! 🎉`, body: `${user.displayName} aprobó tu pedido.`, data: { requestId: req.id } });
  } else if (input.action === 'deny') {
    patch = { status: 'denied', grantedMinutes: 0 };
    await notifyUsers(db, [req.childId], {
      type: 'time_denied',
      title: 'Tus papás dijeron que no esta vez 💛',
      body: input.message || 'Mañana tendrás tiempo nuevo para jugar.',
      data: { requestId: req.id },
    });
  } else {
    let task: ChoreTaskRow | undefined;
    if (input.taskId) {
      [task] = await db.select().from(choreTasks).where(and(eq(choreTasks.id, input.taskId), eq(choreTasks.childId, req.childId))).limit(1);
      if (!task) throw notFound('Tarea');
      if (task.status !== 'open') throw conflict('Esa tarea ya no está abierta');
      [task] = await db.update(choreTasks).set({ requestId: req.id }).where(eq(choreTasks.id, task.id)).returning();
    } else {
      [task] = await db
        .insert(choreTasks)
        .values({ id: newId(), childId: req.childId, title: input.task!.title, emoji: input.task!.emoji, rewardMinutes: input.task!.rewardMinutes, requestId: req.id, createdBy: user.id })
        .returning();
    }
    patch = { status: 'task', taskId: task!.id };
    await notifyUsers(db, [req.childId], {
      type: 'task_assigned',
      title: `Para ganar ${task!.rewardMinutes} minutos: ${task!.emoji} ${task!.title}`,
      body: 'Cuando la termines, márcala como hecha en Pandi ⭐',
      data: { requestId: req.id, taskId: task!.id },
    });
  }
  const [updated] = await db.update(timeRequests).set({ ...patch, resolvedBy: user.id, resolvedAt: now }).where(eq(timeRequests.id, req.id)).returning();
  await audit(db, user.id, `screen_time.request.${input.action}`, { type: 'time_request', id: req.id }, { childId: req.childId }, c.get('ip'));
  const umap = await usersMap(db, [req.childId]);
  return c.json(toTimeRequest(updated!, umap.get(req.childId)));
});

parentScreenTimeRoutes.post('/children/:id/screen-time/bonus', async (c) => {
  const db = c.get('db');
  const user = c.get('user');
  const child = await requireChildOf(db, user, param(c, 'id'));
  const input = await body(c, z.object({ minutes: z.number().int().min(-240).max(240).refine((n) => n !== 0, 'No puede ser 0') }).strict());
  await addBonus(db, child.id, input.minutes);
  if (input.minutes > 0) {
    await notifyUsers(db, [child.id], { type: 'time_granted', title: `¡Te dieron ${input.minutes} minutos más! 🎉`, body: `Regalo de ${user.displayName}.`, data: {} });
  }
  await audit(db, user.id, 'screen_time.bonus', { type: 'user', id: child.id }, { minutes: input.minutes }, c.get('ip'));
  return c.json(await screenTimeStatus(db, child.id, c.get('origin')));
});

parentScreenTimeRoutes.get('/children/:id/screen-time', async (c) => {
  const db = c.get('db');
  const child = await requireChildOf(db, c.get('user'), param(c, 'id'));
  const q = query(c, z.object({ days: z.coerce.number().int().min(1).max(31).default(7) }));
  return c.json({ today: await screenTimeStatus(db, child.id, c.get('origin')), history: await screenTimeHistory(db, child.id, q.days) });
});

parentScreenTimeRoutes.get('/tasks', async (c) => {
  const db = c.get('db');
  const q = query(c, z.object({ childId: zId.optional(), status: z.enum(['open', 'submitted', 'approved', 'rejected']).optional(), ...pageParams }));
  const kids = await scopeChildren(db, c.get('user'), q.childId);
  if (!kids.length) return c.json(paged([], 0, q.page, q.pageSize));
  const where = and(inArray(choreTasks.childId, kids), q.status ? eq(choreTasks.status, q.status) : undefined);
  const [{ total }] = (await db.select({ total: count() }).from(choreTasks).where(where)) as [{ total: number }];
  const rows = await db.select().from(choreTasks).where(where).orderBy(desc(choreTasks.createdAt)).limit(q.pageSize).offset(offsetOf(q.page, q.pageSize));
  return c.json(paged(await toChoreTasks(db, rows, c.get('origin'), true), Number(total), q.page, q.pageSize));
});

parentScreenTimeRoutes.post('/children/:id/tasks', rateLimit('tasks-create', 30, 60_000), async (c) => {
  const db = c.get('db');
  const user = c.get('user');
  const child = await requireChildOf(db, user, param(c, 'id'));
  const input = await body(c, z.object({ title: zTitle, emoji: zEmoji, rewardMinutes: zReward, dueOn: zDay.optional() }).strict());
  const [row] = await db
    .insert(choreTasks)
    .values({ id: newId(), childId: child.id, title: input.title, emoji: input.emoji, rewardMinutes: input.rewardMinutes, dueOn: input.dueOn ?? null, createdBy: user.id })
    .returning();
  await notifyUsers(db, [child.id], {
    type: 'task_assigned',
    title: `Para ganar ${row!.rewardMinutes} minutos: ${row!.emoji} ${row!.title}`,
    body: 'Cuando la termines, márcala como hecha en Pandi ⭐',
    data: { taskId: row!.id },
  });
  return c.json((await toChoreTasks(db, [row!], c.get('origin'), true))[0], 201);
});

async function ownTask(db: DB, user: UserRow, id: string) {
  const [task] = await db.select().from(choreTasks).where(eq(choreTasks.id, id)).limit(1);
  if (!task || !(await childIdsOf(db, user.id)).includes(task.childId)) throw notFound('Tarea');
  return task;
}

parentScreenTimeRoutes.post('/tasks/:id/review', async (c) => {
  const db = c.get('db');
  const user = c.get('user');
  const task = await ownTask(db, user, param(c, 'id'));
  const input = await body(c, z.object({ approve: z.boolean(), message: z.string().trim().max(120).optional() }).strict());
  if (task.status !== 'submitted') throw conflict('La tarea todavía no fue enviada (o ya fue revisada)');
  const now = new Date();
  const [updated] = await db
    .update(choreTasks)
    .set({ status: input.approve ? 'approved' : 'rejected', reviewedAt: now, reviewedBy: user.id })
    .where(eq(choreTasks.id, task.id))
    .returning();
  if (input.approve) {
    await addBonus(db, task.childId, task.rewardMinutes);
    await awardBehaviorXp(db, task.childId, 'chore', task.id).catch(() => {}); // progress: good behavior XP + challenge
    if (task.requestId) await db.update(timeRequests).set({ grantedMinutes: task.rewardMinutes }).where(eq(timeRequests.id, task.requestId));
    await notifyUsers(db, [task.childId], {
      type: 'task_approved',
      title: `¡Bien hecho! Ganaste ${task.rewardMinutes} minutos ⭐`,
      body: input.message || `${task.emoji} ${task.title}`,
      data: { taskId: task.id },
    });
  } else {
    await notifyUsers(db, [task.childId], {
      type: 'task_rejected',
      title: `Falta un poquito: ${task.emoji} ${task.title}`,
      body: input.message || 'Revisa la tarea y vuelve a enviarla 💪',
      data: { taskId: task.id },
    });
  }
  await audit(db, user.id, `screen_time.task.${input.approve ? 'approve' : 'reject'}`, { type: 'chore_task', id: task.id }, undefined, c.get('ip'));
  return c.json((await toChoreTasks(db, [updated!], c.get('origin'), true))[0]);
});

parentScreenTimeRoutes.delete('/tasks/:id', async (c) => {
  const db = c.get('db');
  const user = c.get('user');
  const task = await ownTask(db, user, param(c, 'id'));
  await db.update(timeRequests).set({ taskId: null }).where(eq(timeRequests.taskId, task.id));
  await db.delete(choreTasks).where(eq(choreTasks.id, task.id));
  return c.json({ ok: true });
});
