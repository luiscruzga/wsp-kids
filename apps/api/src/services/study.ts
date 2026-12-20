import { waitUntil } from '@vercel/functions';
import { and, desc, eq, inArray, lt, sql } from 'drizzle-orm';
import { z } from 'zod';
import type { DB } from '../db/client.js';
import {
  media,
  studyPackChildren,
  studyPacks,
  studyResults,
  users,
  type StudyPackRow,
  type StudyQuestionData,
  type StudySubject,
  type StudyTheme,
  type StudyVocabData,
} from '../db/schema.js';
import { newId } from '../lib/ids.js';
import { analyze } from '../moderation/index.js';
import { loadMediaBytes } from '../routes/media.js';
import { notifyUsers } from './push.js';
import { toUser } from './serialize.js';
import { BOOK_TOPICS, getStudyGenerator, StudyGenerationError, type StudySource } from './study-ai.js';

// ───────────────────────────── constants ─────────────────────────────

export const SUBJECTS = ['matematicas', 'lenguaje', 'ingles', 'historia', 'ciencias', 'otro'] as const;
export const SUBJECT_NAMES: Record<StudySubject, string> = {
  matematicas: 'Matemáticas',
  lenguaje: 'Lenguaje',
  ingles: 'Inglés',
  historia: 'Historia',
  ciencias: 'Ciencias',
  otro: 'tus materias',
};
/** Candy palette (apps/mobile/src/theme/tokens.ts `candy`), picked by subject. */
export const SUBJECT_COLOR: Record<StudySubject, string> = {
  matematicas: '#4DA8FF', // sky
  lenguaje: '#FF7AA8', // bubblegum
  ingles: '#7C5CFF', // grape
  historia: '#FFC83D', // sunshine
  ciencias: '#2EC4A6', // mint
  otro: '#FF6B3D', // tangerine
};
const SUBJECT_EMOJI: Record<StudySubject, string> = { matematicas: '🔢', lenguaje: '📚', ingles: '🗽', historia: '🏛️', ciencias: '🔬', otro: '🧠' };

export const defaultTheme = (subject: StudySubject, world: string | null = null): StudyTheme => ({ emoji: SUBJECT_EMOJI[subject], color: SUBJECT_COLOR[subject], world });

export const MIN_GENERATED_QUESTIONS = 10;
export const MIN_PUBLISH_QUESTIONS = 5;
export const STALE_GENERATION_MS = 10 * 60_000;
export const isBuiltin = (id: string) => id.startsWith('builtin:');

// ───────────────────────────── validation ─────────────────────────────

const str = (max: number) => z.string().trim().min(1).max(max);
const optText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .nullish()
    .transform((v) => v || null);

/** One question as stored/returned (also used to validate parents' edits). */
export const zStudyQuestion = z
  .object({
    id: z.string().regex(/^[\w-]{1,64}$/).optional(),
    type: z.enum(['mc', 'tf', 'fill', 'order', 'match']),
    prompt: str(300),
    options: z.array(str(120)).max(6).optional(),
    answer: z.union([z.number().int().min(0).max(5), z.boolean(), z.array(str(80)).min(1).max(8)]).optional(),
    pairs: z.array(z.object({ a: str(80), b: str(80) }).strict()).max(6).optional(),
    explanation: optText(300),
    difficulty: z.union([z.literal(1), z.literal(2), z.literal(3)]),
    topic: optText(60),
  })
  .strict()
  .superRefine((q, ctx) => {
    const bad = (message: string) => ctx.addIssue({ code: 'custom', message });
    const opts = q.options ?? [];
    switch (q.type) {
      case 'mc':
        if (opts.length < 3 || opts.length > 4) bad('mc necesita 3 o 4 alternativas');
        else if (typeof q.answer !== 'number' || q.answer >= opts.length) bad('mc: answer debe ser el índice de la alternativa correcta');
        else if (new Set(opts.map((o) => o.toLowerCase())).size !== opts.length) bad('mc: alternativas repetidas');
        break;
      case 'tf':
        if (typeof q.answer !== 'boolean') bad('tf: answer debe ser true o false');
        break;
      case 'fill':
        if (!Array.isArray(q.answer) || !q.answer.length) bad('fill: answer debe ser una lista de respuestas aceptadas');
        break;
      case 'order':
        if (opts.length < 3 || opts.length > 6) bad('order necesita entre 3 y 6 elementos');
        else if (new Set(opts).size !== opts.length) bad('order: elementos repetidos');
        break;
      case 'match':
        if (!q.pairs || q.pairs.length < 3 || q.pairs.length > 6) bad('match necesita entre 3 y 6 pares');
        break;
    }
  });
export type StudyQuestionInput = z.infer<typeof zStudyQuestion>;

export const zStudyVocab = z.object({ term: str(60), meaning: str(200), example: optText(200) }).strict();

/** Keeps only the fields that apply to the question type (and lowercases fill answers). */
function tidyQuestion(q: StudyQuestionInput, id: string): StudyQuestionData {
  const base = { id, type: q.type, prompt: q.prompt, difficulty: q.difficulty, explanation: q.explanation ?? null, topic: q.topic ?? null };
  switch (q.type) {
    case 'mc':
      return { ...base, options: q.options!, answer: q.answer as number };
    case 'tf':
      return { ...base, answer: q.answer as boolean };
    case 'fill':
      return { ...base, answer: [...new Set((q.answer as string[]).map((a) => a.toLowerCase()))] };
    case 'order':
      return { ...base, options: q.options! };
    case 'match':
      return { ...base, pairs: q.pairs! };
  }
}

const questionTexts = (q: StudyQuestionData | StudyQuestionInput) => [
  q.prompt,
  ...(q.options ?? []),
  ...(Array.isArray(q.answer) ? q.answer : []),
  ...(q.pairs ?? []).flatMap((p) => [p.a, p.b]),
  q.explanation ?? '',
  q.topic ?? '',
];
export const isFlagged = (texts: (string | null | undefined)[]) => texts.some((t) => t && analyze(t).flagged);

/** Parent-edited questions (shape already validated by zod): moderation + ids. Returns the flagged index or -1. */
export function prepareEditedQuestions(list: StudyQuestionInput[]): { questions: StudyQuestionData[]; flaggedIndex: number } {
  const seen = new Set<string>();
  const questions: StudyQuestionData[] = [];
  for (let i = 0; i < list.length; i++) {
    const q = list[i]!;
    if (isFlagged(questionTexts(q))) return { questions: [], flaggedIndex: i };
    const id = q.id && !seen.has(q.id) ? q.id : newId();
    seen.add(id);
    questions.push(tidyQuestion(q, id));
  }
  return { questions, flaggedIndex: -1 };
}

/** Lenient shape of the model output; each question is validated on its own so one bad item doesn't sink the pack. */
const zGenerated = z.object({
  title: z.string().nullish(),
  summary: z.string().nullish(),
  theme: z.object({ emoji: z.string().nullish(), world: z.string().nullish() }).nullish(),
  vocabulary: z.array(z.unknown()).nullish(),
  questions: z.array(z.unknown()),
});

/** Structured-output question shape → StudyQuestion candidate. */
function fromModelQuestion(raw: unknown): unknown {
  if (!raw || typeof raw !== 'object') return raw;
  const r = raw as Record<string, unknown>;
  const type = r.type;
  const out: Record<string, unknown> = { type, prompt: r.prompt, difficulty: r.difficulty, explanation: r.explanation ?? null, topic: r.topic ?? null };
  if (type === 'mc') Object.assign(out, { options: r.options, answer: r.answerIndex ?? r.answer });
  if (type === 'tf') out.answer = r.answerBool ?? r.answer;
  if (type === 'fill') out.answer = r.answers ?? r.answer;
  if (type === 'order') out.options = r.options;
  if (type === 'match') out.pairs = r.pairs;
  return out;
}

export interface NormalizedPack {
  title: string | null;
  summary: string;
  theme: { emoji: string | null; world: string | null };
  vocabulary: StudyVocabData[];
  questions: StudyQuestionData[];
  dropped: number;
}

const firstEmoji = (s: string | null | undefined) => s?.match(/\p{Extended_Pictographic}(\uFE0F|\u200D\p{Extended_Pictographic})*/u)?.[0] ?? null;

/**
 * Validates and cleans the model output: malformed, duplicated or flagged questions/vocabulary are dropped and ids are
 * assigned server-side. Throws StudyGenerationError when fewer than MIN_GENERATED_QUESTIONS valid questions remain.
 */
export function normalizeGenerated(output: unknown, kind: 'material' | 'book' = 'material'): NormalizedPack {
  const parsed = zGenerated.safeParse(output);
  if (!parsed.success) throw new StudyGenerationError('La IA devolvió un resultado incompleto. Intenta de nuevo.', 'bad top-level shape');
  const g = parsed.data;
  const questions: StudyQuestionData[] = [];
  let dropped = 0;
  for (const raw of g.questions.slice(0, 80)) {
    const r = zStudyQuestion.safeParse(fromModelQuestion(raw));
    if (!r.success || isFlagged(questionTexts(r.data)) || questions.some((q) => q.prompt.toLowerCase() === r.data.prompt.toLowerCase())) {
      dropped++;
      continue;
    }
    const q = tidyQuestion(r.data, newId());
    if (kind === 'book' && !(BOOK_TOPICS as readonly string[]).includes(q.topic ?? '')) q.topic = q.type === 'order' ? 'orden' : 'hechos';
    questions.push(q);
    if (questions.length >= 40) break;
  }
  const vocabulary: StudyVocabData[] = [];
  for (const raw of g.vocabulary ?? []) {
    const r = zStudyVocab.safeParse(raw);
    if (!r.success || isFlagged([r.data.term, r.data.meaning, r.data.example])) continue;
    if (vocabulary.some((v) => v.term.toLowerCase() === r.data.term.toLowerCase())) continue;
    vocabulary.push({ term: r.data.term, meaning: r.data.meaning, example: r.data.example ?? null });
    if (vocabulary.length >= 30) break;
  }
  let summary = (g.summary ?? '').trim();
  if (summary.length > 600) summary = `${summary.slice(0, 597).replace(/\s+\S*$/, '')}…`;
  if (isFlagged([summary])) summary = '';
  let world = (g.theme?.world ?? '').trim().slice(0, 60) || null;
  if (world && isFlagged([world])) world = null;
  let title = (g.title ?? '').trim().slice(0, 80) || null;
  if (title && isFlagged([title])) title = null;
  if (questions.length < MIN_GENERATED_QUESTIONS) {
    throw new StudyGenerationError(
      questions.length === 0
        ? 'No encontramos contenido para hacer preguntas. Revisa que las fotos se lean bien o pega el texto.'
        : `Solo pudimos crear ${questions.length} preguntas con este material. Agrega más páginas o texto e intenta de nuevo.`,
      `only ${questions.length} valid questions (${dropped} dropped)`,
    );
  }
  return { title, summary, theme: { emoji: firstEmoji(g.theme?.emoji), world }, vocabulary, questions, dropped };
}

// ───────────────────────────── progress ─────────────────────────────

export function starsFor(correct: number, total: number): 0 | 1 | 2 | 3 {
  if (total <= 0) return 0;
  const r = correct / total;
  return r >= 0.95 ? 3 : r >= 0.75 ? 2 : r >= 0.5 ? 1 : 0;
}

export type StudyProgress = { packId: string; plays: number; bestScore: number; stars: 0 | 1 | 2 | 3; lastPlayedAt: string | null };

/** Progress per pack for one child (packs never played are absent). */
export async function progressMap(db: DB, childId: string, packIds: string[]): Promise<Map<string, StudyProgress>> {
  const map = new Map<string, StudyProgress>();
  if (!packIds.length) return map;
  const rows = await db
    .select({
      packId: studyResults.packId,
      plays: sql<number>`count(*)::int`,
      bestScore: sql<number>`max(${studyResults.score})::int`,
      stars: sql<number>`max(${studyResults.stars})::int`,
      lastPlayedAt: sql<Date | string | null>`max(${studyResults.createdAt})`,
    })
    .from(studyResults)
    .where(and(eq(studyResults.childId, childId), inArray(studyResults.packId, packIds)))
    .groupBy(studyResults.packId);
  for (const r of rows) {
    map.set(r.packId, {
      packId: r.packId,
      plays: Number(r.plays),
      bestScore: Number(r.bestScore),
      stars: Math.max(0, Math.min(3, Number(r.stars))) as 0 | 1 | 2 | 3,
      lastPlayedAt: r.lastPlayedAt ? new Date(r.lastPlayedAt).toISOString() : null,
    });
  }
  return map;
}

// ───────────────────────────── serialization ─────────────────────────────

export async function childIdsOfPacks(db: DB, packIds: string[]) {
  const map = new Map<string, string[]>();
  if (!packIds.length) return map;
  const rows = await db.select().from(studyPackChildren).where(inArray(studyPackChildren.packId, packIds));
  for (const r of rows) map.set(r.packId, [...(map.get(r.packId) ?? []), r.childId]);
  return map;
}

/** Packs stuck in 'generating' for > 10 min (function killed, crash…) become 'failed' when read. */
export async function expireStale(db: DB, rows: StudyPackRow[]): Promise<StudyPackRow[]> {
  const cutoff = new Date(Date.now() - STALE_GENERATION_MS);
  const stale = rows.filter((r) => r.status === 'generating' && r.updatedAt < cutoff);
  if (!stale.length) return rows;
  const error = 'La creación tardó demasiado. Intenta de nuevo con "Volver a generar".';
  const now = new Date();
  await db
    .update(studyPacks)
    .set({ status: 'failed', error, updatedAt: now })
    .where(and(inArray(studyPacks.id, stale.map((s) => s.id)), eq(studyPacks.status, 'generating'), lt(studyPacks.updatedAt, cutoff)));
  const ids = new Set(stale.map((s) => s.id));
  return rows.map((r) => (ids.has(r.id) ? { ...r, status: 'failed' as const, error, updatedAt: now } : r));
}

type SerializeOpts = { full: boolean; viewerChildId?: string };

export async function toStudyPacks(db: DB, rows: StudyPackRow[], opts: SerializeOpts) {
  const kids = await childIdsOfPacks(db, rows.map((r) => r.id));
  const ownerIds = [...new Set(rows.map((r) => r.ownerId))];
  const owners = new Map((ownerIds.length ? await db.select().from(users).where(inArray(users.id, ownerIds)) : []).map((u) => [u.id, u]));
  const progress = opts.viewerChildId ? await progressMap(db, opts.viewerChildId, rows.map((r) => r.id)) : null;
  return rows.map((r) => {
    const owner = owners.get(r.ownerId);
    const base = {
      id: r.id,
      title: r.title,
      subject: r.subject,
      grade: r.grade,
      kind: r.kind,
      status: r.status,
      error: r.error,
      // kids only see themselves in childIds
      childIds: opts.viewerChildId ? [opts.viewerChildId] : (kids.get(r.id) ?? []),
      summary: r.summary,
      theme: r.theme,
      questionCount: r.questions.length,
      sourceCount: r.sourceMediaIds.length + (r.sourceText ? 1 : 0),
      createdBy: owner ? toUser(owner) : null,
      createdAt: r.createdAt.toISOString(),
      updatedAt: r.updatedAt.toISOString(),
    };
    if (opts.full) return { ...base, vocabulary: r.vocabulary, questions: r.questions };
    return progress ? { ...base, myProgress: progress.get(r.id) ?? null } : base;
  });
}

export async function toStudyPack(db: DB, row: StudyPackRow) {
  return (await toStudyPacks(db, [row], { full: true }))[0]!;
}

// ───────────────────────────── background generation ─────────────────────────────

const jobs = new Set<Promise<void>>();

/** Keeps the work alive after the response: `waitUntil` on Vercel, a detached promise locally. */
export function runInBackground(p: Promise<void>) {
  const tracked: Promise<void> = p
    .catch((e) => console.error('[study] background job failed', (e as Error).message))
    .finally(() => {
      jobs.delete(tracked);
    });
  jobs.add(tracked);
  if (process.env.VERCEL) waitUntil(tracked);
}

/** Test helper: wait for every pending generation. */
export async function waitForStudyJobs() {
  while (jobs.size) await Promise.all([...jobs]);
}

function ageBand(birthdays: (string | null)[]): string | null {
  const now = new Date();
  const ages = birthdays
    .filter((b): b is string => Boolean(b))
    .map((b) => {
      const d = new Date(`${b}T00:00:00Z`);
      let a = now.getUTCFullYear() - d.getUTCFullYear();
      if (now.getUTCMonth() < d.getUTCMonth() || (now.getUTCMonth() === d.getUTCMonth() && now.getUTCDate() < d.getUTCDate())) a--;
      return a;
    })
    .filter((a) => a >= 3 && a <= 18);
  if (!ages.length) return null;
  const lo = Math.min(...ages);
  const hi = Math.max(...ages);
  return lo === hi ? `${lo} años` : `${lo} a ${hi} años`;
}

/** Runs the AI generation for a pack in 'generating' state and stores the result ('draft') or the error ('failed'). */
export async function generatePack(db: DB, packId: string): Promise<void> {
  const [pack] = await db.select().from(studyPacks).where(eq(studyPacks.id, packId)).limit(1);
  if (!pack || pack.status !== 'generating') return;
  const startedAt = pack.updatedAt;
  // Only write if nobody restarted/deleted the pack meanwhile.
  const finish = (patch: Partial<typeof studyPacks.$inferInsert>) =>
    db
      .update(studyPacks)
      .set({ ...patch, updatedAt: new Date() })
      .where(and(eq(studyPacks.id, packId), eq(studyPacks.status, 'generating'), eq(studyPacks.updatedAt, startedAt)))
      .returning({ id: studyPacks.id });
  try {
    const generator = getStudyGenerator();
    if (!generator) throw new StudyGenerationError('La creación de juegos con IA aún no está activada.');
    const sources: StudySource[] = [];
    if (pack.sourceMediaIds.length) {
      const rows = await db.select().from(media).where(and(inArray(media.id, pack.sourceMediaIds), eq(media.kind, 'study'), eq(media.ownerId, pack.ownerId)));
      const byId = new Map(rows.map((m) => [m.id, m]));
      for (const id of pack.sourceMediaIds) {
        const m = byId.get(id);
        const bytes = m ? await loadMediaBytes(m) : null;
        if (!m || !bytes) continue;
        if (m.mime === 'application/pdf') sources.push({ type: 'pdf', data: bytes.toString('base64') });
        else sources.push({ type: 'image', mime: m.mime as 'image/jpeg' | 'image/png' | 'image/webp', data: bytes.toString('base64') });
      }
    }
    if (!sources.length && !pack.sourceText) throw new StudyGenerationError('No encontramos el material subido. Vuelve a crear el juego.');
    const kidIds = (await childIdsOfPacks(db, [packId])).get(packId) ?? [];
    const kidRows = kidIds.length ? await db.select({ birthday: users.birthday }).from(users).where(inArray(users.id, kidIds)) : [];
    const result = await generator({
      subject: pack.subject,
      grade: pack.grade,
      kind: pack.kind,
      title: pack.title,
      focus: pack.focus,
      ageBand: ageBand(kidRows.map((k) => k.birthday)),
      sources,
      text: pack.sourceText,
    });
    const norm = normalizeGenerated(result.output, pack.kind);
    const done = await finish({
      status: 'draft',
      error: null,
      summary: norm.summary || null,
      theme: { ...defaultTheme(pack.subject, norm.theme.world), ...(norm.theme.emoji ? { emoji: norm.theme.emoji } : {}) },
      vocabulary: norm.vocabulary,
      questions: norm.questions,
      generatedAt: new Date(),
      model: result.model.slice(0, 60),
    });
    if (done.length) {
      await notifyUsers(db, [pack.ownerId], {
        type: 'study_pack_ready',
        title: `🧠 Listo para revisar: ${pack.title}`,
        body: `Creamos ${norm.questions.length} preguntas. Revísalas y publícalas para tus peques.`,
        data: { packId },
      });
    }
  } catch (e) {
    const msg = e instanceof StudyGenerationError ? e.userMessage : 'Ocurrió un error al crear el juego. Intenta de nuevo.';
    console.warn('[study] generation failed', packId, (e as Error).message.slice(0, 200));
    const done = await finish({ status: 'failed', error: msg });
    if (done.length) await notifyUsers(db, [pack.ownerId], { type: 'study_pack_failed', title: `No pudimos crear: ${pack.title}`, body: msg, data: { packId } }, false);
  }
}

/** Results for the parent's "recent practice" list. */
export async function recentResults(db: DB, childId: string, limit = 20) {
  const rows = await db.select().from(studyResults).where(eq(studyResults.childId, childId)).orderBy(desc(studyResults.createdAt)).limit(limit);
  const realIds = [...new Set(rows.map((r) => r.packId).filter((id) => !isBuiltin(id)))];
  const titles = new Map(
    (realIds.length ? await db.select({ id: studyPacks.id, title: studyPacks.title }).from(studyPacks).where(inArray(studyPacks.id, realIds)) : []).map((p) => [p.id, p.title]),
  );
  return rows.map((r) => ({
    packId: r.packId,
    packTitle: r.packTitle ?? titles.get(r.packId) ?? (isBuiltin(r.packId) ? 'Juego de Pandi' : 'Juego eliminado'),
    game: r.game,
    score: r.score,
    correct: r.correct,
    total: r.total,
    at: r.createdAt.toISOString(),
  }));
}
