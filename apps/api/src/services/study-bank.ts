/**
 * Shared question bank for the built-in study packs.
 *
 * Built-in packs live in the app (offline). When a kid has already seen every question of one, the app asks for
 * new ones: they are generated once with the configured AI, moderated, de-duplicated and stored here, so every
 * other kid playing that pack (same subject, topic and grade) gets them too.
 */
import { and, asc, count, desc, eq, gte } from 'drizzle-orm';
import type { DB } from '../db/client.js';
import { studyBankQuestions, type StudyQuestionData } from '../db/schema.js';
import { getStudyGenerator, type StudySubjectName } from './study-ai.js';
import { normalizeGenerated, SUBJECT_NAMES } from './study.js';

export const BANK_PACK_RE = /^builtin:(matematicas|lenguaje|ingles|historia|ciencias|otro):([a-z0-9-]{1,40}):([1-8])$/;
/** New questions kept per generation. */
export const BANK_BATCH = 15;
/** Stop growing a pack past this size. */
export const BANK_MAX_PER_PACK = 400;
/** Questions one kid may trigger per rolling day (≈ 3 generations). */
export const BANK_DAILY_PER_CHILD = BANK_BATCH * 3;
/** Two kids finishing the same pack at once: the second one just gets what the first made. */
export const BANK_COOLDOWN_MS = 2 * 60_000;

export interface BankPack {
  subject: StudySubjectName;
  topic: string;
  grade: number;
}

/** Parses a built-in pack id. Reading-book packs (stories) are excluded: the AI doesn't have the story. */
export function parseBankPack(packId: string): BankPack | null {
  const m = BANK_PACK_RE.exec(packId);
  if (!m || m[2]!.startsWith('cuento-')) return null;
  return { subject: m[1] as StudySubjectName, topic: m[2]!, grade: Number(m[3]) };
}

const keyOf = (prompt: string) => prompt.toLowerCase().replace(/\s+/g, ' ').trim().slice(0, 300);

export async function bankPage(db: DB, packId: string, page: number, pageSize: number) {
  const where = and(eq(studyBankQuestions.packId, packId), eq(studyBankQuestions.enabled, true));
  const [rows, [{ n }]] = await Promise.all([
    db
      .select({ question: studyBankQuestions.question })
      .from(studyBankQuestions)
      .where(where)
      .orderBy(asc(studyBankQuestions.createdAt), asc(studyBankQuestions.id))
      .limit(pageSize)
      .offset((page - 1) * pageSize),
    db.select({ n: count() }).from(studyBankQuestions).where(where),
  ]);
  return { items: rows.map((r) => r.question), total: Number(n) };
}

export type BankResult = { added: StudyQuestionData[]; reason?: 'recent' | 'full' | 'daily_limit' };

export async function generateBankQuestions(
  db: DB,
  input: { packId: string; pack: BankPack; title: string; examples: string[]; userId: string },
): Promise<BankResult> {
  const { packId, pack } = input;
  const [{ n: total }] = await db.select({ n: count() }).from(studyBankQuestions).where(eq(studyBankQuestions.packId, packId));
  if (Number(total) >= BANK_MAX_PER_PACK) return { added: [], reason: 'full' };
  const [last] = await db.select({ at: studyBankQuestions.createdAt }).from(studyBankQuestions).where(eq(studyBankQuestions.packId, packId)).orderBy(desc(studyBankQuestions.createdAt)).limit(1);
  if (last && Date.now() - last.at.getTime() < BANK_COOLDOWN_MS) return { added: [], reason: 'recent' };
  const [{ n: mine }] = await db
    .select({ n: count() })
    .from(studyBankQuestions)
    .where(and(eq(studyBankQuestions.createdBy, input.userId), gte(studyBankQuestions.createdAt, new Date(Date.now() - 86_400_000))));
  if (Number(mine) >= BANK_DAILY_PER_CHILD) return { added: [], reason: 'daily_limit' };

  const generator = getStudyGenerator();
  if (!generator) throw new Error('ai unavailable');
  const existing = await db.select({ key: studyBankQuestions.promptKey, q: studyBankQuestions.question }).from(studyBankQuestions).where(eq(studyBankQuestions.packId, packId)).limit(BANK_MAX_PER_PACK);
  const known = new Set([...existing.map((e) => e.key), ...input.examples.map(keyOf)]);
  const avoid = [...input.examples, ...existing.slice(-30).map((e) => e.q.prompt)].slice(0, 45);

  const text = [
    `Tema de un juego integrado de Pandi (no es material subido por un apoderado).`,
    `Asignatura: ${SUBJECT_NAMES[pack.subject]}. Tema: ${input.title} (${pack.topic}). Curso: ${pack.grade}° básico, currículum chileno.`,
    `Crea entre 15 y 20 preguntas NUEVAS sobre este tema, variadas (alternativas, verdadero o falso, completar, ordenar y unir), con varias un poco más desafiantes (dificultad 2 y 3).`,
    avoid.length ? `Estas preguntas ya existen: no las repitas ni las parafrasees.\n${avoid.map((p) => `- ${p}`).join('\n')}` : '',
  ]
    .filter(Boolean)
    .join('\n\n');
  const { output, model } = await generator({
    subject: pack.subject,
    grade: `${pack.grade}° básico`,
    kind: 'material',
    title: input.title,
    focus: 'Preguntas nuevas y un poco más desafiantes que las de ejemplo.',
    ageBand: null,
    sources: [],
    text,
  });
  const norm = normalizeGenerated(output, 'material');
  const fresh: StudyQuestionData[] = [];
  for (const q of norm.questions) {
    const k = keyOf(q.prompt);
    if (known.has(k)) continue;
    known.add(k);
    fresh.push(q);
    if (fresh.length >= BANK_BATCH) break;
  }
  if (!fresh.length) return { added: [] };
  const inserted = await db
    .insert(studyBankQuestions)
    .values(fresh.map((q) => ({ id: q.id, packId, promptKey: keyOf(q.prompt), question: q, createdBy: input.userId, model })))
    .onConflictDoNothing()
    .returning({ question: studyBankQuestions.question });
  return { added: inserted.map((r) => r.question) };
}
