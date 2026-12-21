import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { createApp } from '../src/create-app.js';
import { setAiConfig } from '../src/lib/ai.js';
import { getDb } from '../src/db/client.js';
import { studyPacks } from '../src/db/schema.js';
import { seed } from '../src/db/seed-data.js';
import { normalizeGenerated, starsFor, waitForStudyJobs } from '../src/services/study.js';
import { setStudyGenerator, StudyGenerationError, studyOutputSchema, type StudyGenerationInput } from '../src/services/study-ai.js';

const app = createApp();

async function call(path: string, opts: { method?: string; body?: unknown; token?: string } = {}) {
  const res = await app.request(path, {
    method: opts.method ?? 'GET',
    headers: { 'content-type': 'application/json', ...(opts.token ? { authorization: `Bearer ${opts.token}` } : {}) },
    body: opts.body ? JSON.stringify(opts.body) : undefined,
  });
  const text = await res.text();
  return { status: res.status, body: text ? JSON.parse(text) : null };
}
const login = async (identifier: string) => (await call('/v1/auth/mock/login', { method: 'POST', body: { identifier, password: 'pandi1234', quick: true } })).body.token as string;
const meId = async (token: string) => (await call('/v1/me', { token })).body.id as string;

// Model-shaped questions (structured-output schema)
const mcQ = (i: number) => ({ type: 'mc', prompt: `¿Cuánto es ${i} + 1?`, options: [`${i + 1}`, `${i + 2}`, `${i + 3}`], answerIndex: 0, answerBool: null, answers: [], pairs: [], difficulty: 1, explanation: 'Sumamos uno.', topic: 'Suma' });
const VALID_MIXED = [
  { type: 'tf', prompt: 'El sol es una estrella.', options: [], answerIndex: null, answerBool: true, answers: [], pairs: [], difficulty: 1, explanation: 'Sí lo es.', topic: null },
  { type: 'fill', prompt: 'Dos más dos es ___', options: [], answerIndex: null, answerBool: null, answers: ['Cuatro', '4'], pairs: [], difficulty: 1, explanation: '2 + 2 = 4', topic: null },
  { type: 'order', prompt: 'Ordena de menor a mayor', options: ['1', '2', '3'], answerIndex: null, answerBool: null, answers: [], pairs: [], difficulty: 2, explanation: 'Contando.', topic: null },
  { type: 'match', prompt: 'Une', options: [], answerIndex: null, answerBool: null, answers: [], pairs: [{ a: 'cat', b: 'gato' }, { a: 'dog', b: 'perro' }, { a: 'sun', b: 'sol' }], difficulty: 2, explanation: 'Vocabulario.', topic: null },
];
const MALFORMED = [
  { type: 'mc', prompt: 'Sin alternativas', options: ['a'], answerIndex: 0, difficulty: 1, explanation: 'x' }, // < 3 options
  { type: 'mc', prompt: 'Índice malo', options: ['a', 'b', 'c'], answerIndex: 7, difficulty: 1, explanation: 'x' },
  { type: 'tf', prompt: 'Sin respuesta', answerBool: null, difficulty: 1, explanation: 'x' },
  { type: 'match', prompt: 'Pocos pares', pairs: [{ a: 'a', b: 'b' }], difficulty: 1, explanation: 'x' },
  { type: 'xx', prompt: 'Tipo raro', difficulty: 1 },
  { type: 'tf', prompt: 'Dificultad mala', answerBool: true, difficulty: 9, explanation: 'x' },
  { type: 'tf', prompt: 'Eres un weon', answerBool: true, difficulty: 1, explanation: 'x' }, // flagged by moderation
];
const output = (questions: unknown[]) => ({ title: 'Repaso', summary: 'Un resumen corto y amable.', theme: { emoji: '🧪', world: 'El laboratorio' }, vocabulary: [{ term: 'Suma', meaning: 'Juntar cantidades', example: null }], questions });

let lastInput: StudyGenerationInput | null = null;
let nextOutput: unknown = output([...Array.from({ length: 12 }, (_, i) => mcQ(i)), ...VALID_MIXED, ...MALFORMED]);
const fake = async (input: StudyGenerationInput) => {
  lastInput = input;
  if (nextOutput instanceof Error) throw nextOutput;
  return { output: nextOutput, model: 'fake-model' };
};

let luis: string, carla: string, pedro: string, andrea: string;
let sofia: string, emi: string, mati: string, jose: string;
let sofiaId: string, emiId: string, valenId: string, joseId: string;

beforeAll(async () => {
  // Independent of any AI key in the developer's shell.
  setAiConfig(null);
  await seed(await getDb());
  [luis, carla, pedro, andrea] = await Promise.all(['papa.luis@pandi.dev', 'mama.carla@pandi.dev', 'papa.pedro@pandi.dev', 'mama.andrea@pandi.dev'].map(login));
  [sofia, emi, mati, jose] = await Promise.all(['sofia', 'emi', 'mati', 'jose'].map(login));
  [sofiaId, emiId, joseId] = await Promise.all([sofia, emi, jose].map(meId));
  valenId = await meId(await login('valen'));
});
afterAll(() => {
  setStudyGenerator(null);
  setAiConfig(undefined);
});

describe('AI availability and media', () => {
  it('responds 503 ai_unavailable without an AI provider', async () => {
    const r = await call('/v1/parent/study-packs', { method: 'POST', token: luis, body: { title: 'X', subject: 'otro', kind: 'material', childIds: [sofiaId], text: 'hola' } });
    expect(r.status).toBe(503);
    expect(r.body.error).toMatchObject({ code: 'ai_unavailable', message: 'La creación de juegos con IA aún no está activada.' });
    // everything else keeps working
    expect((await call('/v1/parent/study-packs', { token: luis })).status).toBe(200);
  });

  it("rejects purpose 'study' for kids and PDFs outside study", async () => {
    const pdf = Buffer.from('%PDF-1.4\n% demo pdf for tests\n').toString('base64');
    const kid = await call('/v1/media', { method: 'POST', token: sofia, body: { dataBase64: pdf, mime: 'application/pdf', purpose: 'study' } });
    expect(kid.status).toBe(403);
    const chatPdf = await call('/v1/media', { method: 'POST', token: luis, body: { dataBase64: pdf, mime: 'application/pdf' } });
    expect(chatPdf.status).toBe(400);
    const ok = await call('/v1/media', { method: 'POST', token: luis, body: { dataBase64: pdf, mime: 'application/pdf', purpose: 'study' } });
    expect(ok.status).toBe(201);
  });
});

describe('generated output validation', () => {
  it('drops malformed and flagged questions, assigns ids, lowercases fill answers', () => {
    const n = normalizeGenerated(output([...Array.from({ length: 12 }, (_, i) => mcQ(i)), ...VALID_MIXED, ...MALFORMED]));
    expect(n.questions).toHaveLength(16);
    expect(n.dropped).toBe(MALFORMED.length);
    expect(new Set(n.questions.map((q) => q.id)).size).toBe(16);
    expect(n.questions.find((q) => q.type === 'fill')!.answer).toEqual(['cuatro', '4']);
    expect(n.questions.find((q) => q.type === 'tf')).not.toHaveProperty('options');
  });

  it('fails with fewer than 10 valid questions', () => {
    expect(() => normalizeGenerated(output([...Array.from({ length: 9 }, (_, i) => mcQ(i)), ...MALFORMED]))).toThrow(StudyGenerationError);
  });

  it('book packs get a book topic and the schema enforces it', () => {
    const n = normalizeGenerated(output(Array.from({ length: 10 }, (_, i) => mcQ(i))), 'book');
    expect(n.questions.every((q) => q.topic === 'hechos')).toBe(true);
    expect(JSON.stringify(studyOutputSchema('book'))).toContain('quien-lo-dijo');
    expect(JSON.stringify(studyOutputSchema('material'))).not.toContain('quien-lo-dijo');
  });

  it('stars math', () => {
    expect([starsFor(4, 10), starsFor(5, 10), starsFor(7, 10), starsFor(15, 20), starsFor(18, 20), starsFor(19, 20), starsFor(0, 0)]).toEqual([0, 1, 1, 2, 2, 3, 0]);
  });
});

describe('parent packs', () => {
  let packId: string;

  it('creates a pack (202 generating) and the background generation ends in draft', async () => {
    setStudyGenerator(fake);
    const r = await call('/v1/parent/study-packs', {
      method: 'POST',
      token: luis,
      body: { title: 'Sistema solar', subject: 'ciencias', grade: '4° básico', kind: 'material', childIds: [sofiaId], text: 'Los planetas giran alrededor del Sol.', focus: 'planetas' },
    });
    expect(r.status).toBe(202);
    expect(r.body).toMatchObject({ status: 'generating', childIds: [sofiaId], questions: [], sourceCount: 1, theme: { color: '#2EC4A6' } });
    packId = r.body.id;
    await waitForStudyJobs();
    expect(lastInput).toMatchObject({ subject: 'ciencias', grade: '4° básico', text: 'Los planetas giran alrededor del Sol.', focus: 'planetas' });
    expect(JSON.stringify(lastInput)).not.toMatch(/Sofía|pandi\.dev/);
    const got = await call(`/v1/parent/study-packs/${packId}`, { token: luis });
    expect(got.body).toMatchObject({ status: 'draft', error: null, questionCount: 16, summary: 'Un resumen corto y amable.', theme: { emoji: '🧪', color: '#2EC4A6', world: 'El laboratorio' } });
    expect(got.body.vocabulary).toHaveLength(1);
  });

  it('marks the pack failed when the generator returns too few questions', async () => {
    nextOutput = output(Array.from({ length: 5 }, (_, i) => mcQ(i)));
    const r = await call('/v1/parent/study-packs', { method: 'POST', token: luis, body: { title: 'Poquito', subject: 'otro', kind: 'material', childIds: [sofiaId], text: 'abc' } });
    await waitForStudyJobs();
    const got = await call(`/v1/parent/study-packs/${r.body.id}`, { token: luis });
    expect(got.body.status).toBe('failed');
    expect(got.body.error).toMatch(/5 preguntas/);
    nextOutput = output(Array.from({ length: 12 }, (_, i) => mcQ(i)));
  });

  it('marks stale generating packs as failed when read', async () => {
    const db = await getDb();
    await db.update(studyPacks).set({ status: 'generating', updatedAt: new Date(Date.now() - 11 * 60_000) }).where(eq(studyPacks.id, packId));
    const got = await call(`/v1/parent/study-packs/${packId}`, { token: luis });
    expect(got.body.status).toBe('failed');
    const re = await call(`/v1/parent/study-packs/${packId}/regenerate`, { method: 'POST', token: luis, body: { focus: 'solo planetas' } });
    expect(re.status).toBe(202);
    expect(re.body.status).toBe('generating');
    await waitForStudyJobs();
    expect((await call(`/v1/parent/study-packs/${packId}`, { token: luis })).body).toMatchObject({ status: 'draft', questionCount: 12 });
  });

  it('validates input: other family kids 404, foreign media 404, needs material', async () => {
    const base = { title: 'X', subject: 'otro', kind: 'material' };
    expect((await call('/v1/parent/study-packs', { method: 'POST', token: luis, body: { ...base, childIds: [joseId], text: 'a' } })).status).toBe(404);
    expect((await call('/v1/parent/study-packs', { method: 'POST', token: luis, body: { ...base, childIds: [sofiaId] } })).status).toBe(400);
    const missing = '00000000-0000-4000-8000-000000000000';
    expect((await call('/v1/parent/study-packs', { method: 'POST', token: luis, body: { ...base, childIds: [sofiaId], mediaIds: [missing] } })).status).toBe(404);
    expect((await call('/v1/parent/study-packs', { method: 'POST', token: luis, body: { ...base, childIds: [sofiaId], text: 'a', extra: 1 } })).status).toBe(400);
  });

  it('authz: other family 404, co-parent ok, kids only see published packs assigned to them', async () => {
    expect((await call(`/v1/parent/study-packs/${packId}`, { token: pedro })).status).toBe(404);
    expect((await call(`/v1/parent/study-packs/${packId}`, { method: 'PATCH', token: pedro, body: { title: 'hack' } })).status).toBe(404);
    expect((await call(`/v1/parent/study-packs/${packId}`, { method: 'DELETE', token: andrea })).status).toBe(404);
    expect((await call(`/v1/parent/study-packs/${packId}`, { token: carla })).status).toBe(200);
    expect((await call(`/v1/parent/study-packs?childId=${joseId}`, { token: luis })).status).toBe(404);
    const list = await call(`/v1/parent/study-packs?sort=createdAt&order=desc&childId=${sofiaId}&page=1&pageSize=10`, { token: carla });
    expect(list.body.items.some((p: { id: string }) => p.id === packId)).toBe(true);
    expect(list.body.items[0]).not.toHaveProperty('questions');
    expect((await call(`/v1/parent/study-packs?childId=${sofiaId}`, { token: pedro })).status).toBe(404);
    // draft → invisible for the kid
    expect((await call(`/v1/study-packs/${packId}`, { token: sofia })).status).toBe(404);
    expect((await call('/v1/study-packs', { token: sofia })).body.items.some((p: { id: string }) => p.id === packId)).toBe(false);
  });

  it('publishing requires ≥ 5 questions, moderates edits and notifies the kids', async () => {
    const full = (await call(`/v1/parent/study-packs/${packId}`, { token: luis })).body;
    const few = await call(`/v1/parent/study-packs/${packId}`, { method: 'PATCH', token: luis, body: { questions: full.questions.slice(0, 4), status: 'published' } });
    expect(few.status).toBe(409);
    const bad = full.questions.slice(0, 6).map((q: Record<string, unknown>, i: number) => (i === 2 ? { ...q, prompt: 'eres un weon' } : q));
    const flagged = await call(`/v1/parent/study-packs/${packId}`, { method: 'PATCH', token: luis, body: { questions: bad } });
    expect(flagged.status).toBe(422);
    const invalid = await call(`/v1/parent/study-packs/${packId}`, { method: 'PATCH', token: luis, body: { questions: [{ type: 'mc', prompt: 'x', options: ['a'], answer: 0, difficulty: 1 }] } });
    expect(invalid.status).toBe(400);
    const ok = await call(`/v1/parent/study-packs/${packId}`, { method: 'PATCH', token: luis, body: { questions: full.questions.slice(0, 8), status: 'published', childIds: [sofiaId, emiId] } });
    expect(ok.status).toBe(200);
    expect(ok.body).toMatchObject({ status: 'published', questionCount: 8 });
    expect(ok.body.childIds.sort()).toEqual([sofiaId, emiId].sort());
    const notes = await call('/v1/notifications', { token: emi });
    expect(notes.body.items.some((n: { type: string; title: string }) => n.type === 'study_pack' && n.title.includes('Ciencias'))).toBe(true);
    const kidView = await call(`/v1/study-packs/${packId}`, { token: sofia });
    expect(kidView.status).toBe(200);
    expect(kidView.body.childIds).toEqual([sofiaId]);
    expect((await call(`/v1/study-packs/${packId}`, { token: jose })).status).toBe(404);
    expect((await call(`/v1/study-packs/${packId}`, { token: luis })).status).toBe(403);
  });

  it('results → progress and stars; parent sees them', async () => {
    const r1 = await call(`/v1/study-packs/${packId}/results`, { method: 'POST', token: sofia, body: { game: 'trivia', score: 120, correct: 6, total: 8, durationSec: 90, missedIds: ['v:planeta'] } });
    expect(r1.status).toBe(200);
    expect(r1.body).toMatchObject({ packId, plays: 1, bestScore: 120, stars: 2 });
    const r2 = await call(`/v1/study-packs/${packId}/results`, { method: 'POST', token: sofia, body: { game: 'memory', score: 80, correct: 8, total: 8, durationSec: 60 } });
    expect(r2.body).toMatchObject({ plays: 2, bestScore: 120, stars: 3 });
    expect((await call(`/v1/study-packs/${packId}/results`, { method: 'POST', token: sofia, body: { game: 'trivia', score: 1, correct: 9, total: 8, durationSec: 1 } })).status).toBe(400);
    expect((await call(`/v1/study-packs/${packId}/results`, { method: 'POST', token: jose, body: { game: 'trivia', score: 1, correct: 1, total: 8, durationSec: 1 } })).status).toBe(404);
    const list = await call('/v1/study-packs', { token: sofia });
    expect(list.body.items.find((p: { id: string }) => p.id === packId).myProgress).toMatchObject({ plays: 2, stars: 3 });

    expect((await call('/v1/study/builtin-results', { method: 'POST', token: sofia, body: { packId: 'builtin:tablas', title: 'Tablas de multiplicar', subject: 'matematicas', game: 'cards', score: 50, correct: 5, total: 10, durationSec: 30 } })).status).toBe(204);
    expect((await call('/v1/study/builtin-results', { method: 'POST', token: luis, body: { packId: 'builtin:tablas', title: 'T', subject: 'matematicas', game: 'cards', score: 1, correct: 1, total: 1, durationSec: 1 } })).status).toBe(403);
    expect((await call('/v1/study/builtin-results', { method: 'POST', token: sofia, body: { packId: 'tablas', title: 'T', subject: 'matematicas', game: 'cards', score: 1, correct: 1, total: 1, durationSec: 1 } })).status).toBe(400);

    const study = await call(`/v1/parent/children/${sofiaId}/study`, { token: carla });
    expect(study.status).toBe(200);
    expect(study.body.packs.find((p: { id: string }) => p.id === packId).progress).toMatchObject({ plays: 2, bestScore: 120, stars: 3 });
    expect(study.body.recent[0]).toMatchObject({ packId: 'builtin:tablas', packTitle: 'Tablas de multiplicar', game: 'cards', correct: 5, total: 10 });
    expect(study.body.recent[1]).toMatchObject({ packId, packTitle: 'Sistema solar', game: 'memory' });
    expect((await call(`/v1/parent/children/${sofiaId}/study`, { token: pedro })).status).toBe(404);
  });

  it('deletes the pack (204) and its source media', async () => {
    const r = await call(`/v1/parent/study-packs/${packId}`, { method: 'DELETE', token: luis });
    expect(r.status).toBe(204);
    expect((await call(`/v1/parent/study-packs/${packId}`, { token: luis })).status).toBe(404);
    expect((await call(`/v1/study-packs/${packId}`, { token: sofia })).status).toBe(404);
  });
});

describe('challenges', () => {
  let packId: string;
  let qids: string[];
  let challengeId: string;

  beforeAll(async () => {
    const items = (await call('/v1/study-packs', { token: sofia })).body.items;
    packId = items.find((p: { title: string }) => p.title.startsWith('Fracciones')).id;
    qids = (await call(`/v1/study-packs/${packId}`, { token: sofia })).body.questions.slice(0, 5).map((q: { id: string }) => q.id);
  });

  it('rejects non-friends (404), friends without the pack (403 friend_no_pack) and foreign questions (400)', async () => {
    const base = { packId, questionIds: qids, score: 300 };
    expect((await call('/v1/study/challenges', { method: 'POST', token: sofia, body: { ...base, toUserId: joseId } })).status).toBe(404); // pending friendship
    const noPack = await call('/v1/study/challenges', { method: 'POST', token: sofia, body: { ...base, toUserId: valenId } });
    expect(noPack.status).toBe(403);
    expect(noPack.body.error).toMatchObject({ code: 'friend_no_pack', message: 'Tu amigo no tiene este juego todavía' });
    expect((await call('/v1/study/challenges', { method: 'POST', token: sofia, body: { ...base, toUserId: emiId, questionIds: [...qids.slice(0, 4), 'nope'] } })).status).toBe(400);
    expect((await call('/v1/study/challenges', { method: 'POST', token: sofia, body: { ...base, toUserId: emiId, questionIds: qids.slice(0, 4) } })).status).toBe(400);
  });

  it('creates a challenge and only the recipient can answer, once', async () => {
    const r = await call('/v1/study/challenges', { method: 'POST', token: sofia, body: { packId, toUserId: emiId, questionIds: qids, score: 300 } });
    expect(r.status).toBe(201);
    expect(r.body).toMatchObject({ pack: { id: packId, subject: 'matematicas' }, from: { id: sofiaId }, to: { id: emiId }, fromScore: 300, toScore: null, status: 'pending' });
    challengeId = r.body.id;
    expect((await call('/v1/study/challenges', { token: emi })).body.items[0].id).toBe(challengeId);
    expect((await call(`/v1/study/challenges/${challengeId}/result`, { method: 'POST', token: sofia, body: { score: 1 } })).status).toBe(404);
    expect((await call(`/v1/study/challenges/${challengeId}/result`, { method: 'POST', token: mati, body: { score: 1 } })).status).toBe(404);
    const done = await call(`/v1/study/challenges/${challengeId}/result`, { method: 'POST', token: emi, body: { score: 450 } });
    expect(done.status).toBe(200);
    expect(done.body).toMatchObject({ status: 'done', toScore: 450 });
    expect((await call(`/v1/study/challenges/${challengeId}/result`, { method: 'POST', token: emi, body: { score: 500 } })).status).toBe(409);
    const notes = await call('/v1/notifications', { token: sofia });
    expect(notes.body.items.some((n: { type: string }) => n.type === 'study_challenge_result')).toBe(true);
  });
});

describe('daily generation limit', () => {
  it('allows 10 generations per adult per day, then 429', async () => {
    setStudyGenerator(fake);
    const andreaKid = valenId;
    const mk = () => call('/v1/parent/study-packs', { method: 'POST', token: andrea, body: { title: 'Límite', subject: 'otro', kind: 'material', childIds: [andreaKid], text: 'abc' } });
    for (let i = 0; i < 10; i++) expect((await mk()).status).toBe(202);
    const over = await mk();
    expect(over.status).toBe(429);
    expect(over.body.error.code).toBe('rate_limited');
    await waitForStudyJobs();
  });
});
