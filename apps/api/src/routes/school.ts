/**
 * "Colegio" (Betel+ integration): parents link the school account, kids answer the homework check before playing.
 * Contract: docs/api-contract.md → "Colegio".
 */
import { awardBehaviorXp } from '../services/progress.js';
import { Hono } from 'hono';
import { and, asc, count, desc, eq, inArray, isNotNull, or, type SQL } from 'drizzle-orm';
import { z } from 'zod';
import { requireRole } from '../auth/middleware.js';
import type { DB } from '../db/client.js';
import { schoolChecks, schoolChildLinks, schoolConfirmations, schoolDuties, schoolLinks, type UserRow } from '../db/schema.js';
import { audit } from '../lib/audit.js';
import { ApiError, conflict, forbidden, notFound } from '../lib/errors.js';
import { hmac } from '../lib/crypto.js';
import { body, param, query, zId } from '../lib/http.js';
import { newId } from '../lib/ids.js';
import { offsetOf, paged } from '../lib/pagination.js';
import { rutBody, sameRun } from '../lib/rut.js';
import { rateLimit } from '../lib/rate-limit.js';
import { analyze } from '../moderation/index.js';
import { childIdsOf, parentIdsOf, requireChildOf, usersMap } from '../services/access.js';
import { betelAvailable, betelProfiles, betelSchools, betelSignIn, BetelExpiredError, type BetelProfile } from '../services/betel.js';
import { notifyUsers } from '../services/push.js';
import {
  answersFor,
  childLinksFor,
  donePhrase,
  joinEs,
  kidSchoolStatus,
  linkFor,
  MANUAL_SYNC_MIN_MS,
  markLinkExpired,
  pendingPhrase,
  sealToken,
  syncChild,
  toCheck,
  toChildSchool,
  toDuty,
  todayInTz,
  toSchoolLink,
} from '../services/school.js';
import { unseal } from '../lib/secret-box.js';
import type { AppEnv } from '../types.js';

const pageParams = { page: z.coerce.number().int().min(1).default(1), pageSize: z.coerce.number().int().min(1).max(50).default(20) };

function requireAvailable() {
  if (!betelAvailable()) throw new ApiError(503, 'school_unavailable', 'La conexión con el colegio todavía no está disponible en Pandi.');
}

// ───────────────────────────── Kid ─────────────────────────────

export const schoolRoutes = new Hono<AppEnv>();

function requireChild(user: UserRow) {
  if (user.role !== 'child') throw forbidden('Solo disponible para niños');
}

/** Gate status + "Mis deberes". Refreshes from Betel+ at most every 30 min (waits up to 6 s, else uses the cache). */
schoolRoutes.get('/school', async (c) => {
  const user = c.get('user');
  requireChild(user);
  return c.json(await kidSchoolStatus(c.get('db'), user.id, { sync: true }));
});

const checkInput = z
  .object({
    game: z.string().trim().max(60).optional(),
    answers: z.array(z.object({ key: z.string().min(1).max(120), answer: z.enum(['done', 'not_yet']) }).strict()).max(30),
    request: z.boolean().optional(),
  })
  .strict();

schoolRoutes.post('/school/checks', rateLimit('school-check', 20, 10 * 60_000), async (c) => {
  const db = c.get('db');
  const user = c.get('user');
  requireChild(user);
  const input = await body(c, checkInput);
  const status = await kidSchoolStatus(db, user.id);
  if (!status.linked || !status.enabled) return c.json({ check: null, canPlay: true, status });
  const today = status.today;
  const gateKeys = new Set(status.gate.map((d) => d.key));
  const now = new Date();
  const confirmedBefore = [...(await answersFor(db, user.id, today)).values()].includes('done');
  for (const a of input.answers) {
    if (!gateKeys.has(a.key)) continue; // stale or foreign keys are ignored
    await db
      .insert(schoolConfirmations)
      .values({ childId: user.id, dutyKey: a.key, day: today, answer: a.answer })
      .onConflictDoUpdate({ target: [schoolConfirmations.childId, schoolConfirmations.dutyKey, schoolConfirmations.day], set: { answer: a.answer, updatedAt: now } });
  }
  const answers = await answersFor(db, user.id, today);
  const items = status.gate.map((d) => ({ dutyKey: d.key, kind: d.kind, title: d.title, subject: d.subject, dueOn: d.dueOn, answer: (answers.get(d.key) ?? 'not_yet') as 'done' | 'not_yet' }));
  const missing = items.filter((i) => i.answer !== 'done');
  const canPlay = status.mode === 'remind' || missing.length === 0 || status.approvedToday;
  const outcome = canPlay ? 'play' : input.request ? 'request' : 'not_yet';
  if (outcome === 'request' && status.pendingRequest) throw new ApiError(409, 'already_pending', 'Ya les pediste permiso 🙏. Espera la respuesta de tus papás.');
  const game = input.game && !analyze(input.game).flagged ? input.game : null;
  const [row] = await db
    .insert(schoolChecks)
    .values({ id: newId(), childId: user.id, day: today, game, items, mode: status.mode, outcome, requestStatus: outcome === 'request' ? 'pending' : null })
    .returning();

  const parents = (await parentIdsOf(db, [user.id])).get(user.id) ?? [];
  const done = items.filter((i) => i.answer === 'done');
  if (outcome === 'play' && items.length) {
    // reward honest homework confirmations (capped per day in progress rules; one grant per check day)
    // only the first 'done' confirmation of the day earns XP
    if (done.length && !confirmedBefore) {
      await awardBehaviorXp(db, user.id, 'homework', row!.id).catch(() => null);
    }
    const confirmed = done.length ? `Confirmó: ${joinEs(done.map((i) => donePhrase(i, today)))}.` : '';
    const left = missing.length ? ` Aún le falta: ${joinEs(missing.map((i) => pendingPhrase(i, today)))}.` : '';
    await notifyUsers(db, parents, {
      type: 'school_play',
      title: `🎮 ${user.displayName} va a jugar${game ? ` ${game}` : ''}`,
      body: `${confirmed}${left}`.trim() || 'Respondió sus deberes del colegio.',
      data: { childId: user.id, checkId: row!.id },
    });
  } else if (outcome === 'request') {
    await notifyUsers(db, parents, {
      type: 'school_play_request',
      title: `🙋 ${user.displayName} pide permiso para jugar`,
      body: `Todavía no termina: ${joinEs(missing.map((i) => pendingPhrase(i, today)))}. Toca para responder.`,
      data: { childId: user.id, checkId: row!.id },
    });
  }
  return c.json({ check: toCheck(row!), canPlay, status: await kidSchoolStatus(db, user.id) }, 201);
});

// ───────────────────────────── Parent ─────────────────────────────

export const parentSchoolRoutes = new Hono<AppEnv>();
parentSchoolRoutes.use('/school/*', requireRole('parent', 'admin'));
parentSchoolRoutes.use('/school', requireRole('parent', 'admin'));

async function ownLink(db: DB, user: UserRow, id: string) {
  const [link] = await db.select().from(schoolLinks).where(and(eq(schoolLinks.id, id), eq(schoolLinks.parentId, user.id))).limit(1);
  if (!link) throw notFound('Cuenta del colegio');
  return link;
}

/** Live student list of a link. Marks the link as expired on 401. */
async function linkProfiles(db: DB, link: typeof schoolLinks.$inferSelect): Promise<BetelProfile[]> {
  const token = link.status === 'active' ? unseal(link.tokenEnc) : null;
  if (!token) throw new BetelExpiredError();
  try {
    return await betelProfiles(token);
  } catch (e) {
    if (e instanceof BetelExpiredError) await markLinkExpired(db, link);
    throw e;
  }
}

async function childStatus(db: DB, child: UserRow) {
  const cl = await linkFor(db, child.id);
  const [link] = cl ? await db.select().from(schoolLinks).where(eq(schoolLinks.id, cl.linkId)).limit(1) : [];
  const [{ n }] = (await db
    .select({ n: count() })
    .from(schoolChecks)
    .where(and(eq(schoolChecks.childId, child.id), eq(schoolChecks.requestStatus, 'pending')))) as [{ n: number }];
  return toChildSchool(child, cl, link, Number(n));
}

/** The kid's RUT (stored sealed) for matching, or null. */
const kidRut = (u: UserRow) => unseal(u.rutEnc);

/**
 * Profile as sent to the app: without the student's RUN, plus the kid it belongs to (by RUT) when known.
 * `assignedChildId` is set when the student is already associated with one of the viewer's kids.
 */
function publicProfile(p: BetelProfile, kids: UserRow[], assigned: Map<string, string>) {
  const { studentRun, ...rest } = p;
  const match = kids.find((k) => {
    const rut = kidRut(k);
    return rut ? sameRun(rut, studentRun) : false;
  });
  return { ...rest, suggestedChildId: match?.id ?? null, assignedChildId: assigned.get(p.id) ?? null };
}

/** Kids of `user` (as rows) with the Betel profile each one is associated with in `linkId`. */
async function kidsForLink(db: DB, user: UserRow, linkId: string) {
  const ids = await childIdsOf(db, user.id);
  const umap = await usersMap(db, ids);
  const kids = ids.map((id) => umap.get(id)).filter((u): u is UserRow => !!u && u.role === 'child');
  const rows = ids.length
    ? await db.select({ childId: schoolChildLinks.childId, linkId: schoolChildLinks.linkId, profileId: schoolChildLinks.betelProfileId }).from(schoolChildLinks).where(inArray(schoolChildLinks.childId, ids))
    : [];
  const assigned = new Map(rows.filter((r) => r.linkId === linkId).map((r) => [r.profileId, r.childId]));
  const linkedKids = new Set(rows.map((r) => r.childId));
  return { kids, assigned, linkedKids };
}

/** Associates a kid with a student of a link (replacing any previous association) and syncs it. */
async function assignProfile(db: DB, user: UserRow, child: UserRow, link: typeof schoolLinks.$inferSelect, profile: BetelProfile, ip: string | undefined) {
  const [taken] = await db
    .select({ childId: schoolChildLinks.childId })
    .from(schoolChildLinks)
    .where(and(eq(schoolChildLinks.linkId, link.id), eq(schoolChildLinks.betelProfileId, profile.id)))
    .limit(1);
  if (taken && taken.childId !== child.id) throw conflict('Ese alumno ya está asociado a otro de tus peques.');
  const now = new Date();
  const values = { linkId: link.id, betelProfileId: profile.id, studentName: profile.studentName || profile.alias, courseName: profile.courseName, lastSyncAt: null, lastSyncStatus: 'never' as const, lastSyncError: null, updatedAt: now };
  await db.insert(schoolChildLinks).values({ childId: child.id, ...values }).onConflictDoUpdate({ target: schoolChildLinks.childId, set: values });
  await db.delete(schoolDuties).where(eq(schoolDuties.childId, child.id));
  await syncChild(db, child.id, { force: true, waitMs: 10_000 });
  await audit(db, user.id, 'school.child.assign', { type: 'user', id: child.id }, { linkId: link.id }, ip);
}

parentSchoolRoutes.get('/school', async (c) => {
  const db = c.get('db');
  const user = c.get('user');
  const available = betelAvailable();
  const kids = await childIdsOf(db, user.id);
  const cls = await childLinksFor(db, kids);
  const linkIds = [...new Set([...cls.values()].map((r) => r.linkId))];
  const links = await db
    .select()
    .from(schoolLinks)
    .where(linkIds.length ? or(eq(schoolLinks.parentId, user.id), inArray(schoolLinks.id, linkIds)) : eq(schoolLinks.parentId, user.id))
    .orderBy(asc(schoolLinks.createdAt));
  const linkMap = new Map(links.map((l) => [l.id, l]));
  const umap = await usersMap(db, kids);
  const pending = kids.length
    ? await db
        .select({ childId: schoolChecks.childId, n: count() })
        .from(schoolChecks)
        .where(and(inArray(schoolChecks.childId, kids), eq(schoolChecks.requestStatus, 'pending')))
        .groupBy(schoolChecks.childId)
    : [];
  const pend = new Map(pending.map((p) => [p.childId, Number(p.n)]));
  const children = kids
    .map((id) => umap.get(id))
    .filter((u): u is UserRow => !!u && u.role === 'child')
    .map((u) => {
      const cl = cls.get(u.id);
      const rut = kidRut(u);
      // the portal user is the student's RUN without check digit: lets the app prefill the link form
      return { ...toChildSchool(u, cl, cl ? linkMap.get(cl.linkId) : undefined, pend.get(u.id) ?? 0), portalUser: rut ? rutBody(rut) : null };
    });
  return c.json({ available, schools: available ? await betelSchools() : [], links: links.map((l) => toSchoolLink(l, user.id)), children });
});

const linkInput = z
  .object({
    schoolHost: z.string().trim().toLowerCase().regex(/^[a-z0-9-]{2,40}$/, 'Colegio inválido'),
    username: z.string().trim().regex(/^\d{5,9}$/, 'Escribe el RUN sin puntos, sin guion y sin dígito verificador'),
    password: z.string().min(1).max(100),
  })
  .strict();

parentSchoolRoutes.post('/school/links', rateLimit('school-link', 6, 10 * 60_000), async (c) => {
  requireAvailable();
  const db = c.get('db');
  const user = c.get('user');
  const input = await body(c, linkInput);
  const { token } = await betelSignIn(input);
  // The password stops here: only the Betel+ session token is stored (encrypted).
  const accountHash = hmac(`school:${input.schoolHost}:${input.username}`);
  const usernameHint = `•••• ${input.username.slice(-3)}`;
  const now = new Date();
  const [existing] = await db.select().from(schoolLinks).where(and(eq(schoolLinks.parentId, user.id), eq(schoolLinks.accountHash, accountHash))).limit(1);
  let link;
  if (existing) {
    [link] = await db.update(schoolLinks).set({ tokenEnc: sealToken(token), status: 'active', updatedAt: now }).where(eq(schoolLinks.id, existing.id)).returning();
    await db.update(schoolChildLinks).set({ lastSyncStatus: 'never', lastSyncError: null, updatedAt: now }).where(eq(schoolChildLinks.linkId, existing.id));
  } else {
    [link] = await db.insert(schoolLinks).values({ id: newId(), parentId: user.id, schoolHost: input.schoolHost, accountHash, usernameHint, tokenEnc: sealToken(token) }).returning();
  }
  await audit(db, user.id, existing ? 'school.relink' : 'school.link', { type: 'school_link', id: link!.id }, { schoolHost: input.schoolHost }, c.get('ip'));
  const profiles = await betelProfiles(token).catch(() => [] as BetelProfile[]);
  // Kids with a RUT that matches a student of this account (and no school yet) are associated right away.
  let { kids, assigned, linkedKids } = await kidsForLink(db, user, link!.id);
  const autoAssigned: string[] = [];
  for (const p of profiles) {
    if (assigned.has(p.id)) continue;
    const kid = kids.find((k) => !linkedKids.has(k.id) && !autoAssigned.includes(k.id) && sameRun(kidRut(k) ?? '', p.studentRun));
    if (!kid) continue;
    try {
      await assignProfile(db, user, kid, link!, p, c.get('ip'));
      autoAssigned.push(kid.id);
    } catch (e) {
      console.warn('[school] auto-assign failed', (e as Error)?.message);
    }
  }
  if (autoAssigned.length) ({ assigned } = await kidsForLink(db, user, link!.id));
  return c.json({ link: toSchoolLink(link!, user.id), profiles: profiles.map((p) => publicProfile(p, kids, assigned)), autoAssigned }, existing ? 200 : 201);
});

parentSchoolRoutes.get('/school/links/:id/profiles', async (c) => {
  requireAvailable();
  const db = c.get('db');
  const user = c.get('user');
  const link = await ownLink(db, user, param(c, 'id'));
  const profiles = await linkProfiles(db, link);
  const { kids, assigned } = await kidsForLink(db, user, link.id);
  return c.json({ items: profiles.map((p) => publicProfile(p, kids, assigned)) });
});

parentSchoolRoutes.delete('/school/links/:id', async (c) => {
  const db = c.get('db');
  const user = c.get('user');
  const link = await ownLink(db, user, param(c, 'id'));
  const mapped = await db.select({ childId: schoolChildLinks.childId }).from(schoolChildLinks).where(eq(schoolChildLinks.linkId, link.id));
  if (mapped.length) await db.delete(schoolDuties).where(inArray(schoolDuties.childId, mapped.map((m) => m.childId)));
  // Don't call Betel+ sign-out: it would close every session of that account (also the parent's own Betel+ app).
  await db.delete(schoolLinks).where(eq(schoolLinks.id, link.id));
  await audit(db, user.id, 'school.unlink', { type: 'school_link', id: link.id }, undefined, c.get('ip'));
  return c.body(null, 204);
});

parentSchoolRoutes.put('/school/children/:id', async (c) => {
  requireAvailable();
  const db = c.get('db');
  const user = c.get('user');
  const child = await requireChildOf(db, user, param(c, 'id'));
  const input = await body(c, z.object({ linkId: zId, betelProfileId: z.string().min(1).max(64) }).strict());
  const link = await ownLink(db, user, input.linkId);
  const profile = (await linkProfiles(db, link)).find((p) => p.id === input.betelProfileId);
  if (!profile) throw notFound('Alumno');
  await assignProfile(db, user, child, link, profile, c.get('ip'));
  return c.json(await childStatus(db, child));
});

parentSchoolRoutes.delete('/school/children/:id', async (c) => {
  const db = c.get('db');
  const user = c.get('user');
  const child = await requireChildOf(db, user, param(c, 'id'));
  await db.delete(schoolChildLinks).where(eq(schoolChildLinks.childId, child.id));
  await db.delete(schoolDuties).where(eq(schoolDuties.childId, child.id));
  await audit(db, user.id, 'school.child.unassign', { type: 'user', id: child.id }, undefined, c.get('ip'));
  return c.json(await childStatus(db, child));
});

parentSchoolRoutes.patch('/school/children/:id/settings', async (c) => {
  const db = c.get('db');
  const user = c.get('user');
  const child = await requireChildOf(db, user, param(c, 'id'));
  const input = await body(c, z.object({ gateEnabled: z.boolean().optional(), mode: z.enum(['strict', 'remind']).optional(), daysAhead: z.number().int().min(1).max(3).optional() }).strict());
  const cl = await linkFor(db, child.id);
  if (!cl) throw conflict('Primero vincula a tu peque con su cuenta del colegio.');
  await db
    .update(schoolChildLinks)
    .set({
      ...(input.gateEnabled !== undefined ? { gateEnabled: input.gateEnabled } : {}),
      ...(input.mode ? { gateMode: input.mode } : {}),
      ...(input.daysAhead ? { daysAhead: input.daysAhead } : {}),
      updatedAt: new Date(),
    })
    .where(eq(schoolChildLinks.childId, child.id));
  await audit(db, user.id, 'school.settings', { type: 'user', id: child.id }, input, c.get('ip'));
  return c.json(await childStatus(db, child));
});

parentSchoolRoutes.post('/school/children/:id/sync', async (c) => {
  requireAvailable();
  const db = c.get('db');
  const child = await requireChildOf(db, c.get('user'), param(c, 'id'));
  const cl = await linkFor(db, child.id);
  if (!cl) throw notFound('Vínculo con el colegio');
  if (cl.lastSyncAt && Date.now() - cl.lastSyncAt.getTime() < MANUAL_SYNC_MIN_MS && cl.lastSyncStatus !== 'never') {
    throw new ApiError(429, 'rate_limited', 'Los datos del colegio se actualizaron hace poco. Intenta en unos minutos.');
  }
  await syncChild(db, child.id, { force: true, waitMs: 15_000 });
  return c.json(await childStatus(db, child));
});

parentSchoolRoutes.get('/school/children/:id/duties', async (c) => {
  const db = c.get('db');
  const child = await requireChildOf(db, c.get('user'), param(c, 'id'));
  const q = query(c, z.object({ kind: z.enum(['test', 'assignment', 'bring', 'sign', 'other']).optional(), ...pageParams }));
  if (await linkFor(db, child.id)) await syncChild(db, child.id, { waitMs: 6_000 });
  const where = and(eq(schoolDuties.childId, child.id), q.kind ? eq(schoolDuties.kind, q.kind) : undefined);
  const [{ total }] = (await db.select({ total: count() }).from(schoolDuties).where(where)) as [{ total: number }];
  const rows = await db.select().from(schoolDuties).where(where).orderBy(asc(schoolDuties.dueOn), asc(schoolDuties.dutyKey)).limit(q.pageSize).offset(offsetOf(q.page, q.pageSize));
  const answers = await answersFor(db, child.id, todayInTz());
  return c.json(paged(rows.map((d) => toDuty(d, answers.get(d.dutyKey) ?? null)), Number(total), q.page, q.pageSize));
});

parentSchoolRoutes.get('/school/checks', async (c) => {
  const db = c.get('db');
  const user = c.get('user');
  const q = query(c, z.object({ childId: zId.optional(), outcome: z.enum(['play', 'not_yet', 'request']).optional(), pending: z.enum(['true', 'false']).optional(), ...pageParams }));
  let kids = await childIdsOf(db, user.id);
  if (q.childId) {
    if (!kids.includes(q.childId)) throw notFound('Niño/a');
    kids = [q.childId];
  }
  if (!kids.length) return c.json(paged([], 0, q.page, q.pageSize));
  const conds: SQL[] = [inArray(schoolChecks.childId, kids)];
  if (q.outcome) conds.push(eq(schoolChecks.outcome, q.outcome));
  if (q.pending === 'true') conds.push(eq(schoolChecks.requestStatus, 'pending'));
  const where = and(...conds);
  const [{ total }] = (await db.select({ total: count() }).from(schoolChecks).where(where)) as [{ total: number }];
  const rows = await db.select().from(schoolChecks).where(where).orderBy(desc(schoolChecks.createdAt)).limit(q.pageSize).offset(offsetOf(q.page, q.pageSize));
  const umap = await usersMap(db, rows.map((r) => r.childId));
  return c.json(paged(rows.map((r) => toCheck(r, umap.get(r.childId))), Number(total), q.page, q.pageSize));
});

parentSchoolRoutes.post('/school/checks/:id/resolve', async (c) => {
  const db = c.get('db');
  const user = c.get('user');
  const [row] = await db.select().from(schoolChecks).where(and(eq(schoolChecks.id, param(c, 'id')), isNotNull(schoolChecks.requestStatus))).limit(1);
  if (!row || !(await childIdsOf(db, user.id)).includes(row.childId)) throw notFound('Solicitud');
  const input = await body(c, z.object({ approve: z.boolean(), message: z.string().trim().max(120).optional() }).strict());
  if (row.requestStatus !== 'pending') throw conflict('Esta solicitud ya fue respondida');
  const note = input.message && !analyze(input.message).flagged ? input.message : null;
  const [updated] = await db
    .update(schoolChecks)
    .set({ requestStatus: input.approve ? 'approved' : 'denied', decisionNote: note, resolvedBy: user.id, resolvedAt: new Date() })
    .where(eq(schoolChecks.id, row.id))
    .returning();
  await notifyUsers(
    db,
    [row.childId],
    input.approve
      ? { type: 'school_play_approved', title: '¡Tienes permiso para jugar hoy! 🎮', body: note || `${user.displayName} dijo que sí. ¡Que lo pases bien!`, data: { checkId: row.id } }
      : { type: 'school_play_denied', title: 'Primero los deberes 💛', body: note || `${user.displayName} prefiere que termines tus deberes antes de jugar.`, data: { checkId: row.id } },
  );
  await audit(db, user.id, `school.request.${input.approve ? 'approve' : 'deny'}`, { type: 'school_check', id: row.id }, { childId: row.childId }, c.get('ip'));
  const umap = await usersMap(db, [row.childId]);
  return c.json(toCheck(updated!, umap.get(row.childId)));
});
