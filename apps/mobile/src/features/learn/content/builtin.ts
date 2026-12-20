/**
 * Built-in packs that work 100% offline, with the same StudyPack shape as the parent-made ones.
 * Id format: `builtin:<subject>:<topic>:<grade>`.
 */
import type { StudyPack, StudyPackSummary, StudyQuestion, StudyVocab, Subject } from '@/lib/api-types';
import { hashString } from '../rng';
import { subjectMeta } from '../subjects';
import { bankQuestions, type GlossaryItem } from './build';
import { CIENCIAS_BANK, CIENCIAS_GLOSSARY, CIENCIAS_TOPICS } from './ciencias';
import { ENGLISH_SETS, englishQuestions, englishVocab } from './english';
import { HISTORIA_BANK, HISTORIA_GLOSSARY, HISTORIA_TOPICS } from './historia';
import { LENGUAJE_BANKS, LENGUAJE_GLOSSARY, LENGUAJE_TOPICS, STORIES } from './lenguaje';
import { MATH_GLOSSARY, MATH_TOPICS, mathQuestions } from './math';

export const BUILTIN_PREFIX = 'builtin:';
export const isBuiltin = (id: string | null | undefined) => !!id && id.startsWith(BUILTIN_PREFIX);

interface Entry {
  subject: Subject;
  topic: string;
  title: string;
  emoji: string;
  world: string;
  minGrade: number;
  kind?: 'material' | 'book';
  summary?: (grade: number) => string;
  build: (grade: number, id: string) => { questions: StudyQuestion[]; vocabulary: StudyVocab[] };
}

const glossary = (list: GlossaryItem[], topic: string, grade: number): StudyVocab[] =>
  list.filter((x) => x.topic === topic && x.g <= grade).map(({ term, meaning, example }) => ({ term, meaning, example }));

const ENTRIES: Entry[] = [
  ...MATH_TOPICS.map<Entry>((t) => ({
    subject: 'matematicas',
    topic: t.id,
    title: t.title,
    emoji: t.emoji,
    world: t.world,
    minGrade: t.minGrade,
    summary: (g) => `Ejercicios de ${t.title.toLowerCase()} para ${g}° básico. ¡Se crean nuevos cada vez!`,
    build: (g, id) => ({ questions: mathQuestions(t.id, g, hashString(id), 60, `m-${t.id}-${g}`), vocabulary: glossary(MATH_GLOSSARY, t.id, g) }),
  })),
  ...LENGUAJE_TOPICS.map<Entry>((t) => ({
    subject: 'lenguaje',
    topic: t.id,
    title: t.title,
    emoji: t.emoji,
    world: t.world,
    minGrade: t.minGrade,
    summary: () => `Repasa ${t.title.toLowerCase()} jugando.`,
    build: (g) => ({ questions: bankQuestions(`l-${t.id}`, LENGUAJE_BANKS[t.id], (it) => it.g <= g), vocabulary: glossary(LENGUAJE_GLOSSARY, t.id, g) }),
  })),
  ...STORIES.map<Entry>((s) => ({
    subject: 'lenguaje',
    topic: `cuento-${s.id}`,
    title: s.title,
    emoji: s.emoji,
    world: s.world,
    minGrade: s.minGrade,
    kind: 'book',
    summary: () => s.text,
    build: () => ({ questions: bankQuestions(`c-${s.id}`, s.questions), vocabulary: s.vocab.map(({ term, meaning, example }) => ({ term, meaning, example })) }),
  })),
  ...ENGLISH_SETS.map<Entry>((set) => ({
    subject: 'ingles',
    topic: set.id,
    title: set.title,
    emoji: set.emoji,
    world: set.world,
    minGrade: 1,
    summary: () => `${set.words.length} palabras: ${set.words.slice(0, 5).map((w) => `${w.emoji} ${w.en}`).join(', ')}…`,
    build: (g) => ({ questions: englishQuestions(set, g), vocabulary: englishVocab(set) }),
  })),
  ...HISTORIA_TOPICS.map<Entry>((t) => ({
    subject: 'historia',
    topic: t.id,
    title: t.title,
    emoji: t.emoji,
    world: t.world,
    minGrade: t.minGrade,
    summary: () => `Preguntas de ${t.title.toLowerCase()}.`,
    build: (g) => ({ questions: bankQuestions(`h-${t.id}`, HISTORIA_BANK, (it) => it.topic === t.id && it.g <= g), vocabulary: glossary(HISTORIA_GLOSSARY, t.id, g) }),
  })),
  ...CIENCIAS_TOPICS.map<Entry>((t) => ({
    subject: 'ciencias',
    topic: t.id,
    title: t.title,
    emoji: t.emoji,
    world: t.world,
    minGrade: t.minGrade,
    summary: () => `Preguntas de ${t.title.toLowerCase()}.`,
    build: (g) => ({ questions: bankQuestions(`s-${t.id}`, CIENCIAS_BANK, (it) => it.topic === t.id && it.g <= g), vocabulary: glossary(CIENCIAS_GLOSSARY, t.id, g) }),
  })),
];

const STAMP = '2026-01-01T00:00:00.000Z';
/** packs with fewer questions are hidden for that grade */
export const MIN_QUESTIONS = 8;

function header(e: Entry, grade: number): Omit<StudyPack, 'questions' | 'vocabulary' | 'questionCount'> {
  const meta = subjectMeta(e.subject);
  return {
    id: `${BUILTIN_PREFIX}${e.subject}:${e.topic}:${grade}`,
    title: e.title,
    subject: e.subject,
    grade: `${grade}° básico`,
    kind: e.kind ?? 'material',
    status: 'published',
    error: null,
    childIds: [],
    summary: null,
    theme: { emoji: e.emoji, color: meta.color, world: e.world },
    sourceCount: 0,
    createdBy: null,
    createdAt: STAMP,
    updatedAt: STAMP,
  };
}

const cache = new Map<string, StudyPack>();

function parseId(id: string): { entry: Entry; grade: number } | null {
  if (!isBuiltin(id)) return null;
  const [, subject, topic, g] = id.split(':');
  const grade = Number(g);
  const entry = ENTRIES.find((e) => e.subject === subject && e.topic === topic);
  if (!entry || !(grade >= 1 && grade <= 6)) return null;
  return { entry, grade };
}

export function getBuiltinPack(id: string): StudyPack | null {
  const hit = cache.get(id);
  if (hit) return hit;
  const parsed = parseId(id);
  if (!parsed) return null;
  const { entry, grade } = parsed;
  const h = header(entry, grade);
  const { questions, vocabulary } = entry.build(grade, h.id);
  const pack: StudyPack = { ...h, summary: entry.summary?.(grade) ?? null, questions, vocabulary, questionCount: questions.length };
  cache.set(id, pack);
  return pack;
}

/** Built-in packs for a grade (optionally one subject), lightweight (no questions). */
export function builtinCatalog(grade: number, subject?: Subject | null): StudyPackSummary[] {
  return ENTRIES.filter((e) => e.minGrade <= grade && (!subject || e.subject === subject))
    .map((e) => getBuiltinPack(header(e, grade).id)!)
    .filter((p) => p.questionCount >= MIN_QUESTIONS)
    .map(({ questions: _q, vocabulary: _v, ...summary }) => summary);
}

/** Every built-in pack id (all grades) — used by the checks. */
export function allBuiltinIds(): string[] {
  const ids: string[] = [];
  for (const e of ENTRIES) for (let g = e.minGrade; g <= 6; g++) ids.push(header(e, g).id);
  return ids;
}
