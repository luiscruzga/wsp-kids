import { Hono } from 'hono';
import { and, asc, count, desc, eq, gte, inArray, lt, or, sql, type SQL } from 'drizzle-orm';
import { z } from 'zod';
import { requireRole } from '../auth/middleware.js';
import type { DB } from '../db/client.js';
import { auditLog, media, studyChallenges, studyPackChildren, studyPacks, studyResults, type StudyChallengeRow, type StudyPackRow, type UserRow } from '../db/schema.js';
import { audit } from '../lib/audit.js';
import { ApiError, badRequest, conflict, forbidden, inappropriate, notFound } from '../lib/errors.js';
import { body, param, query, zId } from '../lib/http.js';
import { newId } from '../lib/ids.js';
import { offsetOf, paged } from '../lib/pagination.js';
import { rateLimit } from '../lib/rate-limit.js';
import { deleteMedia } from './media.js';
import { approvedFriendIds, childIdsOf, requireChildOf, usersMap } from '../services/access.js';
import { notifyUsers } from '../services/push.js';
import { toUser } from '../services/serialize.js';
import {
  childIdsOfPacks,
  defaultTheme,
  expireStale,
  generatePack,
  isFlagged,
  MIN_PUBLISH_QUESTIONS,
  prepareEditedQuestions,
  progressMap,
  recentResults,
  runInBackground,
  starsFor,
  SUBJECT_COLOR,
  SUBJECT_NAMES,
  SUBJECTS,
  toStudyPack,
  toStudyPacks,
  zStudyQuestion,
  zStudyVocab,
} from '../services/study.js';
import { StudyGenerationError, studyAiAvailable } from '../services/study-ai.js';
import { bankPage, generateBankQuestions, parseBankPack } from '../services/study-bank.js';
import type { AppEnv } from '../types.js';

/** Max generations (create + regenerate) per adult in a rolling 24 h window. */
export const DAILY_GENERATIONS = 10;
/** Raw bytes of material per generation (base64 inflates ×4/3; the Claude request limit is 32 MB). */
const MAX_SOURCE_BYTES = 23 * 1024 * 1024;
const CHALLENGE_TTL_MS = 7 * 86_400_000;

const aiUnavailable = () => new ApiError(503, 'ai_unavailable', 'La creación de juegos con IA aún no está activada.');
const zSubject = z.enum(SUBJECTS);
const zTitle = z.string().trim().min(1).max(80);
const zFocus = z.string().trim().max(300);
const zGame = z
  .string()
  .trim()
  .min(1)
  .max(30)
  .regex(/^[a-z0-9_-]+$/, 'Nombre de juego inválido');
const resultFields = {
  game: zGame,
  score: z.number().int().min(0).max(1_000_000),
  correct: z.number().int().min(0).max(200),
  total: z.number().int().min(1).max(200),
  durationSec: z.number().int().min(0).max(86_400),
  /** question ids or vocabulary ids (`v:<term>`) */
  missedIds: z.array(z.string().min(1).max(80)).max(200).optional(),
};
const correctLeTotal = (v: { correct: number; total: number }) => v.correct <= v.total;

function requireChild(user: UserRow) {
  if (user.role !== 'child') throw forbidden('Solo disponible para niños');
}

function cleanOrThrow(text: string | null | undefined, what: string) {
  if (text && isFlagged([text])) throw inappropriate(`${what} tiene un texto no permitido en Pandi`);
  return text?.trim() || null;
}

async function assertDailyLimit(db: DB, userId: string) {
  const since = new Date(Date.now() - 86_400_000);
  const [row] = await db
    .select({ n: count() })
    .from(auditLog)
    .where(and(eq(auditLog.actorId, userId), eq(auditLog.action, 'study_pack.generate'), gte(auditLog.createdAt, since)));
  if (Number(row?.n ?? 0) >= DAILY_GENERATIONS) {
    throw new ApiError(429, 'rate_limited', `Ya creaste ${DAILY_GENERATIONS} juegos hoy 🙂. Podrás crear más mañana.`);
  }
}

/** Pack visible to an adult: owner, or co-parent of one of the assigned kids. Foreign → 404. */
async function parentPack(db: DB, user: UserRow, id: string): Promise<StudyPackRow> {
  const [row] = await db.select().from(studyPacks).where(eq(studyPacks.id, id)).limit(1);
  if (!row) throw notFound('Juego');
  if (row.ownerId !== user.id) {
    const kids = await childIdsOf(db, user.id);
    const assigned = (await childIdsOfPacks(db, [row.id])).get(row.id) ?? [];
    if (!assigned.some((k) => kids.includes(k))) throw notFound('Juego');
  }
  return (await expireStale(db, [row]))[0]!;
}

async function notifyNewPack(db: DB, pack: StudyPackRow, kidIds: string[]) {
  await notifyUsers(db, kidIds, {
    type: 'study_pack',
    title: `¡Nuevo juego para repasar ${SUBJECT_NAMES[pack.subject]}! 🧠`,
    body: pack.title,
    data: { packId: pack.id },
  });
}

// ───────────────────────────── Parent ─────────────────────────────

export const parentStudyRoutes = new Hono<AppEnv>();
parentStudyRoutes.use('*', requireRole('parent', 'admin'));

const createInput = z
  .object({
    title: zTitle,
    subject: zSubject,
    grade: z.string().trim().max(20).nullish(),
    kind: z.enum(['material', 'book']),
    childIds: z.array(zId).min(1).max(10),
    mediaIds: z.array(z.string().uuid()).max(12).optional(),
    text: z.string().trim().max(20_000).optional(),
    focus: zFocus.optional(),
  })
  .strict()
  .refine((v) => Boolean(v.mediaIds?.length || v.text), { message: 'Sube fotos/PDF o pega un texto', path: ['mediaIds'] });

parentStudyRoutes.post('/study-packs', rateLimit('study-create', 10, 60_000), async (c) => {
  const db = c.get('db');
  const user = c.get('user');
  if (!studyAiAvailable()) throw aiUnavailable();
  const input = await body(c, createInput);
  const title = cleanOrThrow(input.title, 'El título')!;
  const focus = cleanOrThrow(input.focus, 'El enfoque');
  const childIds = [...new Set(input.childIds)];
  const kids = await childIdsOf(db, user.id);
  if (childIds.some((id) => !kids.includes(id))) throw notFound('Niño/a');
  const mediaIds = [...new Set(input.mediaIds ?? [])];
  let bytes = Buffer.byteLength(input.text ?? '');
  if (mediaIds.length) {
    const rows = await db
      .select({ id: media.id, size: media.size })
      .from(media)
      .where(and(inArray(media.id, mediaIds), eq(media.ownerId, user.id), eq(media.kind, 'study')));
    if (rows.length !== mediaIds.length) throw notFound('Material');
    bytes += rows.reduce((s, r) => s + r.size, 0);
  }
  if (bytes > MAX_SOURCE_BYTES) {
    throw new ApiError(413, 'validation', 'El material es demasiado grande (máx. ~23 MB en total). Usa menos fotos o un PDF más corto.');
  }
  await assertDailyLimit(db, user.id);
  const now = new Date();
  const [pack] = await db
    .insert(studyPacks)
    .values({
      id: newId(),
      ownerId: user.id,
      title,
      subject: input.subject,
      grade: input.grade?.trim() || null,
      kind: input.kind,
      status: 'generating',
      theme: defaultTheme(input.subject),
      sourceMediaIds: mediaIds,
      sourceText: input.text || null,
      focus,
      createdAt: now,
      updatedAt: now,
    })
    .returning();
  await db.insert(studyPackChildren).values(childIds.map((childId) => ({ packId: pack!.id, childId })));
  await audit(db, user.id, 'study_pack.generate', { type: 'study_pack', id: pack!.id }, { sources: mediaIds.length, text: Boolean(input.text) }, c.get('ip'));
  runInBackground(generatePack(db, pack!.id));
  return c.json(await toStudyPack(db, pack!), 202);
});

parentStudyRoutes.get('/study-packs', async (c) => {
  const db = c.get('db');
  const user = c.get('user');
  const q = query(
    c,
    z.object({
      childId: zId.optional(),
      subject: zSubject.optional(),
      status: z.enum(['generating', 'draft', 'published', 'failed']).optional(),
      page: z.coerce.number().int().min(1).max(100000).default(1),
      pageSize: z.coerce.number().int().min(1).max(50).default(20),
      sort: z.enum(['createdAt', 'title']).default('createdAt'),
      order: z.enum(['asc', 'desc']).default('desc'),
    }),
  );
  const kids = await childIdsOf(db, user.id);
  const conds: SQL[] = [];
  if (q.childId) {
    if (!kids.includes(q.childId)) throw notFound('Niño/a');
    conds.push(inArray(studyPacks.id, db.select({ id: studyPackChildren.packId }).from(studyPackChildren).where(eq(studyPackChildren.childId, q.childId))));
  } else {
    const visible: SQL[] = [eq(studyPacks.ownerId, user.id)];
    if (kids.length) visible.push(inArray(studyPacks.id, db.select({ id: studyPackChildren.packId }).from(studyPackChildren).where(inArray(studyPackChildren.childId, kids))));
    conds.push(or(...visible)!);
  }
  if (q.subject) conds.push(eq(studyPacks.subject, q.subject));
  if (q.status) conds.push(eq(studyPacks.status, q.status));
  const where = and(...conds);
  const [{ total }] = (await db.select({ total: count() }).from(studyPacks).where(where)) as [{ total: number }];
  const col = q.sort === 'title' ? sql`lower(${studyPacks.title})` : studyPacks.createdAt;
  const rows = await db
    .select()
    .from(studyPacks)
    .where(where)
    .orderBy(q.order === 'asc' ? asc(col) : desc(col), desc(studyPacks.id))
    .limit(q.pageSize)
    .offset(offsetOf(q.page, q.pageSize));
  return c.json(paged(await toStudyPacks(db, await expireStale(db, rows), { full: false }), Number(total), q.page, q.pageSize));
});

parentStudyRoutes.get('/study-packs/:id', async (c) => {
  const db = c.get('db');
  return c.json(await toStudyPack(db, await parentPack(db, c.get('user'), param(c, 'id'))));
});

const patchInput = z
  .object({
    title: zTitle.optional(),
    childIds: z.array(zId).min(1).max(10).optional(),
    status: z.enum(['draft', 'published']).optional(),
    questions: z.array(zStudyQuestion).max(80).optional(),
    vocabulary: z.array(zStudyVocab).max(60).optional(),
  })
  .strict()
  .refine((v) => Object.values(v).some((x) => x !== undefined), 'Nada que actualizar');

parentStudyRoutes.patch('/study-packs/:id', async (c) => {
  const db = c.get('db');
  const user = c.get('user');
  const pack = await parentPack(db, user, param(c, 'id'));
  const input = await body(c, patchInput);
  if (pack.status === 'generating' && (input.status || input.questions || input.vocabulary)) throw conflict('El juego todavía se está creando. Espera un momento.');
  const patch: Partial<typeof studyPacks.$inferInsert> = { updatedAt: new Date() };
  if (input.title) patch.title = cleanOrThrow(input.title, 'El título')!;
  if (input.questions) {
    const { questions, flaggedIndex } = prepareEditedQuestions(input.questions);
    if (flaggedIndex >= 0) throw inappropriate(`La pregunta ${flaggedIndex + 1} tiene un texto no permitido en Pandi`);
    patch.questions = questions;
    if (pack.status === 'failed') Object.assign(patch, { status: 'draft', error: null });
  }
  if (input.vocabulary) {
    const idx = input.vocabulary.findIndex((v) => isFlagged([v.term, v.meaning, v.example]));
    if (idx >= 0) throw inappropriate(`La palabra ${idx + 1} del vocabulario tiene un texto no permitido en Pandi`);
    patch.vocabulary = input.vocabulary.map((v) => ({ term: v.term, meaning: v.meaning, example: v.example ?? null }));
  }
  const finalQuestions = patch.questions ?? pack.questions;
  if (input.status === 'published') {
    if (pack.status === 'failed' && !input.questions) throw conflict('Este juego no se pudo crear. Vuelve a generarlo o escribe preguntas.');
    if (finalQuestions.length < MIN_PUBLISH_QUESTIONS) throw conflict(`Necesitas al menos ${MIN_PUBLISH_QUESTIONS} preguntas para publicar`);
  }
  if (input.status) patch.status = input.status;

  const before = (await childIdsOfPacks(db, [pack.id])).get(pack.id) ?? [];
  let after = before;
  if (input.childIds) {
    const kids = await childIdsOf(db, user.id);
    const wanted = [...new Set(input.childIds)];
    if (wanted.some((id) => !kids.includes(id))) throw notFound('Niño/a');
    // keep kids of other families (co-parents) that this adult can't manage
    after = [...new Set([...wanted, ...before.filter((id) => !kids.includes(id))])];
    await db.delete(studyPackChildren).where(eq(studyPackChildren.packId, pack.id));
    await db.insert(studyPackChildren).values(after.map((childId) => ({ packId: pack.id, childId })));
  }
  const [updated] = await db.update(studyPacks).set(patch).where(eq(studyPacks.id, pack.id)).returning();
  const nowPublished = updated!.status === 'published';
  if (nowPublished && pack.status !== 'published') await notifyNewPack(db, updated!, after);
  else if (nowPublished) await notifyNewPack(db, updated!, after.filter((id) => !before.includes(id)));
  if (input.status && input.status !== pack.status) await audit(db, user.id, `study_pack.${input.status}`, { type: 'study_pack', id: pack.id }, undefined, c.get('ip'));
  return c.json(await toStudyPack(db, updated!));
});

parentStudyRoutes.post('/study-packs/:id/regenerate', rateLimit('study-create', 10, 60_000), async (c) => {
  const db = c.get('db');
  const user = c.get('user');
  const pack = await parentPack(db, user, param(c, 'id'));
  if (!studyAiAvailable()) throw aiUnavailable();
  const input = await body(c, z.object({ focus: zFocus.optional() }).strict());
  if (pack.status === 'generating') throw conflict('El juego ya se está creando');
  const focus = input.focus !== undefined ? cleanOrThrow(input.focus, 'El enfoque') : pack.focus;
  await assertDailyLimit(db, user.id);
  const [updated] = await db
    .update(studyPacks)
    .set({ status: 'generating', error: null, focus, updatedAt: new Date() })
    .where(eq(studyPacks.id, pack.id))
    .returning();
  await audit(db, user.id, 'study_pack.generate', { type: 'study_pack', id: pack.id }, { regenerate: true }, c.get('ip'));
  runInBackground(generatePack(db, pack.id));
  return c.json(await toStudyPack(db, updated!), 202);
});

parentStudyRoutes.delete('/study-packs/:id', async (c) => {
  const db = c.get('db');
  const user = c.get('user');
  const pack = await parentPack(db, user, param(c, 'id'));
  if (pack.sourceMediaIds.length) {
    const own = await db
      .select({ id: media.id })
      .from(media)
      .where(and(inArray(media.id, pack.sourceMediaIds), eq(media.ownerId, pack.ownerId), eq(media.kind, 'study')));
    await deleteMedia(db, own.map((m) => m.id));
  }
  await db.delete(studyResults).where(eq(studyResults.packId, pack.id));
  await db.delete(studyChallenges).where(eq(studyChallenges.packId, pack.id));
  await db.delete(studyPacks).where(eq(studyPacks.id, pack.id));
  await audit(db, user.id, 'study_pack.delete', { type: 'study_pack', id: pack.id }, undefined, c.get('ip'));
  return c.body(null, 204);
});

parentStudyRoutes.get('/children/:id/study', async (c) => {
  const db = c.get('db');
  const child = await requireChildOf(db, c.get('user'), param(c, 'id'));
  const rows = await db
    .select()
    .from(studyPacks)
    .where(inArray(studyPacks.id, db.select({ id: studyPackChildren.packId }).from(studyPackChildren).where(eq(studyPackChildren.childId, child.id))))
    .orderBy(desc(studyPacks.createdAt))
    .limit(50);
  const packs = await toStudyPacks(db, await expireStale(db, rows), { full: false });
  const progress = await progressMap(db, child.id, rows.map((r) => r.id));
  return c.json({
    packs: packs.map((p) => ({ ...p, progress: progress.get(p.id) ?? null })),
    recent: await recentResults(db, child.id, 20),
  });
});

// ───────────────────────────── Kid ─────────────────────────────

export const studyRoutes = new Hono<AppEnv>();

/** Published pack assigned to the kid, else 404. */
async function kidPack(db: DB, childId: string, id: string): Promise<StudyPackRow> {
  const [row] = await db
    .select({ pack: studyPacks })
    .from(studyPacks)
    .innerJoin(studyPackChildren, and(eq(studyPackChildren.packId, studyPacks.id), eq(studyPackChildren.childId, childId)))
    .where(and(eq(studyPacks.id, id), eq(studyPacks.status, 'published')))
    .limit(1);
  if (!row) throw notFound('Juego');
  return row.pack;
}

studyRoutes.get('/study-packs', async (c) => {
  const db = c.get('db');
  const user = c.get('user');
  requireChild(user);
  const rows = await db
    .select({ pack: studyPacks })
    .from(studyPacks)
    .innerJoin(studyPackChildren, and(eq(studyPackChildren.packId, studyPacks.id), eq(studyPackChildren.childId, user.id)))
    .where(eq(studyPacks.status, 'published'))
    .orderBy(desc(studyPacks.createdAt))
    .limit(50);
  return c.json({ items: await toStudyPacks(db, rows.map((r) => r.pack), { full: false, viewerChildId: user.id }) });
});

studyRoutes.get('/study-packs/:id', async (c) => {
  const db = c.get('db');
  const user = c.get('user');
  requireChild(user);
  const pack = await kidPack(db, user.id, param(c, 'id'));
  const [out] = await toStudyPacks(db, [pack], { full: true, viewerChildId: user.id });
  return c.json(out);
});

studyRoutes.post('/study-packs/:id/results', rateLimit('study-results', 30, 60_000), async (c) => {
  const db = c.get('db');
  const user = c.get('user');
  requireChild(user);
  const pack = await kidPack(db, user.id, param(c, 'id'));
  const input = await body(c, z.object(resultFields).strict().refine(correctLeTotal, 'correct no puede ser mayor que total'));
  await db.insert(studyResults).values({
    id: newId(),
    packId: pack.id,
    childId: user.id,
    game: input.game,
    score: input.score,
    correct: input.correct,
    total: input.total,
    stars: starsFor(input.correct, input.total),
    durationSec: input.durationSec,
    missedIds: input.missedIds ?? [],
  });
  return c.json((await progressMap(db, user.id, [pack.id])).get(pack.id));
});

/** Practice of built-in packs (they live only in the app): stored so parents see it in the child's "recent" list. */
studyRoutes.post('/study/builtin-results', rateLimit('study-results', 30, 60_000), async (c) => {
  const db = c.get('db');
  const user = c.get('user');
  requireChild(user);
  const input = await body(
    c,
    z
      .object({
        packId: z.string().max(80).regex(/^builtin:[\w:.-]+$/, 'packId debe empezar con builtin:'),
        title: zTitle,
        subject: zSubject,
        ...resultFields,
      })
      .strict()
      .refine(correctLeTotal, 'correct no puede ser mayor que total'),
  );
  await db.insert(studyResults).values({
    id: newId(),
    packId: input.packId,
    childId: user.id,
    packTitle: cleanOrThrow(input.title, 'El título') ?? 'Juego de Pandi',
    packSubject: input.subject,
    game: input.game,
    score: input.score,
    correct: input.correct,
    total: input.total,
    stars: starsFor(input.correct, input.total),
    durationSec: input.durationSec,
    missedIds: input.missedIds ?? [],
  });
  return c.body(null, 204);
});

// ── Shared question bank for built-in packs ──

const zBankPackId = z.string().max(80).regex(/^builtin:[\w:.-]+$/, 'packId debe empezar con builtin:');

/** AI-made questions that extend a built-in pack (shared by every kid). Paginated, oldest first. */
studyRoutes.get('/study/bank', async (c) => {
  const db = c.get('db');
  const q = query(c, z.object({ packId: zBankPackId, page: z.coerce.number().int().min(1).max(1000).default(1), pageSize: z.coerce.number().int().min(1).max(50).default(50) }).strict());
  const { items, total } = await bankPage(db, q.packId, q.page, q.pageSize);
  return c.json(paged(items, total, q.page, q.pageSize));
});

/** The kid has seen every question of a built-in pack: create new ones with AI and keep them in the shared bank. */
studyRoutes.post('/study/bank/generate', rateLimit('study-bank', 4, 10 * 60_000), async (c) => {
  const db = c.get('db');
  const user = c.get('user');
  requireChild(user);
  const input = await body(c, z.object({ packId: zBankPackId, title: zTitle, examples: z.array(z.string().trim().min(1).max(300)).max(15).default([]) }).strict());
  const pack = parseBankPack(input.packId);
  if (!pack) throw badRequest('Este juego no admite preguntas nuevas');
  if (!studyAiAvailable()) throw aiUnavailable();
  const title = cleanOrThrow(input.title, 'El título') ?? 'Juego de Pandi';
  try {
    const out = await generateBankQuestions(db, { packId: input.packId, pack, title, examples: input.examples.filter((e) => !isFlagged([e])), userId: user.id });
    return c.json({ added: out.added.length, items: out.added, reason: out.reason ?? null }, out.added.length ? 201 : 200);
  } catch (e) {
    if (e instanceof StudyGenerationError) throw new ApiError(502, 'upstream', 'No pudimos crear preguntas nuevas ahora. Intenta más tarde.');
    throw e;
  }
});

// ── Challenges (async, between approved friends) ──

async function toChallenges(db: DB, rows: StudyChallengeRow[]) {
  const packIds = [...new Set(rows.map((r) => r.packId))];
  const packs = new Map(
    (packIds.length
      ? await db
          .select({ id: studyPacks.id, title: studyPacks.title, subject: studyPacks.subject, theme: studyPacks.theme })
          .from(studyPacks)
          .where(inArray(studyPacks.id, packIds))
      : []
    ).map((p) => [p.id, p]),
  );
  const umap = await usersMap(db, rows.flatMap((r) => [r.fromId, r.toId]));
  const now = Date.now();
  return rows
    .filter((r) => umap.has(r.fromId) && umap.has(r.toId))
    .map((r) => ({
      id: r.id,
      pack: packs.get(r.packId) ?? { id: r.packId, title: 'Juego eliminado', subject: 'otro' as const, theme: { emoji: '🧠', color: SUBJECT_COLOR.otro, world: null } },
      from: toUser(umap.get(r.fromId)!),
      to: toUser(umap.get(r.toId)!),
      questionIds: r.questionIds,
      fromScore: r.fromScore,
      toScore: r.toScore,
      status: r.status === 'pending' && r.expiresAt.getTime() < now ? ('expired' as const) : r.status,
      createdAt: r.createdAt.toISOString(),
    }));
}

studyRoutes.post('/study/challenges', rateLimit('study-challenge', 20, 10 * 60_000), async (c) => {
  const db = c.get('db');
  const user = c.get('user');
  requireChild(user);
  const input = await body(
    c,
    z
      .object({
        packId: zId,
        toUserId: zId,
        questionIds: z.array(z.string().min(1).max(64)).min(5).max(20),
        score: z.number().int().min(0).max(1_000_000),
      })
      .strict(),
  );
  const pack = await kidPack(db, user.id, input.packId);
  if (input.toUserId === user.id || !(await approvedFriendIds(db, user.id)).includes(input.toUserId)) throw notFound('Amigo/a');
  const assigned = (await childIdsOfPacks(db, [pack.id])).get(pack.id) ?? [];
  if (!assigned.includes(input.toUserId)) throw new ApiError(403, 'friend_no_pack', 'Tu amigo no tiene este juego todavía');
  const questionIds = [...new Set(input.questionIds)];
  const valid = new Set(pack.questions.map((q) => q.id));
  if (questionIds.length < 5 || questionIds.some((id) => !valid.has(id))) throw badRequest('Algunas preguntas no son de este juego');
  const now = new Date();
  const [row] = await db
    .insert(studyChallenges)
    .values({ id: newId(), packId: pack.id, fromId: user.id, toId: input.toUserId, questionIds, fromScore: input.score, createdAt: now, expiresAt: new Date(now.getTime() + CHALLENGE_TTL_MS) })
    .returning();
  await notifyUsers(db, [input.toUserId], {
    type: 'study_challenge',
    title: `🧠 ¡${user.displayName} te desafió en ${pack.title}!`,
    body: `Hizo ${input.score} puntos. ¿Puedes superarlo?`,
    data: { challengeId: row!.id, packId: pack.id },
  });
  return c.json((await toChallenges(db, [row!]))[0], 201);
});

studyRoutes.get('/study/challenges', async (c) => {
  const db = c.get('db');
  const user = c.get('user');
  requireChild(user);
  const now = new Date();
  const mine = or(eq(studyChallenges.fromId, user.id), eq(studyChallenges.toId, user.id))!;
  await db.update(studyChallenges).set({ status: 'expired' }).where(and(mine, eq(studyChallenges.status, 'pending'), lt(studyChallenges.expiresAt, now)));
  const rows = await db
    .select()
    .from(studyChallenges)
    .where(and(mine, gte(studyChallenges.createdAt, new Date(now.getTime() - 30 * 86_400_000))))
    .orderBy(desc(studyChallenges.createdAt))
    .limit(50);
  return c.json({ items: await toChallenges(db, rows) });
});

studyRoutes.post('/study/challenges/:id/result', rateLimit('study-results', 30, 60_000), async (c) => {
  const db = c.get('db');
  const user = c.get('user');
  requireChild(user);
  const [ch] = await db.select().from(studyChallenges).where(eq(studyChallenges.id, param(c, 'id'))).limit(1);
  if (!ch || ch.toId !== user.id) throw notFound('Desafío');
  const input = await body(c, z.object({ score: z.number().int().min(0).max(1_000_000) }).strict());
  if (ch.status === 'done') throw conflict('Ya respondiste este desafío');
  if (ch.status === 'expired' || ch.expiresAt.getTime() < Date.now()) {
    await db.update(studyChallenges).set({ status: 'expired' }).where(eq(studyChallenges.id, ch.id));
    throw conflict('Este desafío ya expiró');
  }
  const [updated] = await db
    .update(studyChallenges)
    .set({ toScore: input.score, status: 'done', completedAt: new Date() })
    .where(and(eq(studyChallenges.id, ch.id), eq(studyChallenges.status, 'pending')))
    .returning();
  if (!updated) throw conflict('Ya respondiste este desafío');
  const [p] = await db.select({ title: studyPacks.title }).from(studyPacks).where(eq(studyPacks.id, ch.packId)).limit(1);
  const title = p?.title ?? 'el juego';
  const name = user.displayName;
  const n =
    input.score > ch.fromScore
      ? { title: `🏆 ${name} superó tu puntaje en ${title}`, body: `${name}: ${input.score} · Tú: ${ch.fromScore}. ¡Pide la revancha!` }
      : input.score === ch.fromScore
        ? { title: `🤝 ¡Empate con ${name} en ${title}!`, body: `Los dos hicieron ${input.score} puntos.` }
        : { title: `🎉 ¡Ganaste el desafío contra ${name}!`, body: `Tú: ${ch.fromScore} · ${name}: ${input.score} en ${title}.` };
  await notifyUsers(db, [ch.fromId], { type: 'study_challenge_result', ...n, data: { challengeId: ch.id, packId: ch.packId } });
  return c.json((await toChallenges(db, [updated]))[0]);
});
