import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { createApp } from '../src/create-app.js';
import { setAiConfig } from '../src/lib/ai.js';
import { getDb } from '../src/db/client.js';
import { studyBankQuestions } from '../src/db/schema.js';
import { seed } from '../src/db/seed-data.js';
import { parseBankPack } from '../src/services/study-bank.js';
import { setStudyGenerator, type StudyGenerationInput } from '../src/services/study-ai.js';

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

const mcQ = (i: number, tag: string) => ({ type: 'mc', prompt: `¿Qué planeta es el número ${i} desde el Sol? (${tag})`, options: [`Opción ${i}`, `Otra ${i}`, `Tercera ${i}`], answerIndex: 0, answerBool: null, answers: [], pairs: [], difficulty: 2, explanation: 'Contamos desde el Sol.', topic: 'Sistema solar' });
const output = (tag: string, n = 18) => ({ title: 'x', summary: 'x', theme: { emoji: '🪐', world: 'x' }, vocabulary: [], questions: [...Array.from({ length: n }, (_, i) => mcQ(i, tag)), { ...mcQ(99, tag), prompt: 'Eres un weon' }] });

let lastInput: StudyGenerationInput | null = null;
let tag = 'a';
const PACK = 'builtin:ciencias:sistema-solar:4';
let sofia: string, emi: string, luis: string;

beforeAll(async () => {
  setAiConfig(null);
  await seed(await getDb());
  [sofia, emi, luis] = await Promise.all(['sofia', 'emi', 'papa.luis@pandi.dev'].map(login));
  setStudyGenerator(async (input) => {
    lastInput = input;
    return { output: output(tag), model: 'fake-model' };
  });
});
afterAll(() => {
  setStudyGenerator(null);
  setAiConfig(undefined);
});

describe('shared question bank for built-in packs', () => {
  it('parses only real built-in ids (not stories)', () => {
    expect(parseBankPack(PACK)).toEqual({ subject: 'ciencias', topic: 'sistema-solar', grade: 4 });
    expect(parseBankPack('builtin:lenguaje:cuento-zorro:3')).toBeNull();
    expect(parseBankPack('builtin:ciencias:x:9')).toBeNull();
    expect(parseBankPack('abc')).toBeNull();
  });

  it('generates new questions, moderates them and shares them with every kid', async () => {
    const r = await call('/v1/study/bank/generate', { method: 'POST', token: sofia, body: { packId: PACK, title: 'El sistema solar', examples: ['¿Cuál es el planeta más grande?'] } });
    expect(r.status).toBe(201);
    expect(r.body.added).toBe(15);
    expect(r.body.items.every((q: { prompt: string }) => !q.prompt.includes('weon'))).toBe(true);
    expect(lastInput?.subject).toBe('ciencias');
    expect(lastInput?.grade).toBe('4° básico');
    expect(lastInput?.text).toContain('¿Cuál es el planeta más grande?');
    // another kid (other family) sees them
    const list = await call(`/v1/study/bank?packId=${encodeURIComponent(PACK)}&pageSize=50`, { token: emi });
    expect(list.status).toBe(200);
    expect(list.body.total).toBe(15);
    expect(list.body.items[0]).toMatchObject({ type: 'mc', difficulty: 2 });
    expect(list.body.pageSize).toBe(50);
  });

  it('does not generate twice in a row for the same pack (cooldown)', async () => {
    tag = 'b';
    const r = await call('/v1/study/bank/generate', { method: 'POST', token: emi, body: { packId: PACK, title: 'El sistema solar' } });
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({ added: 0, reason: 'recent' });
  });

  it('skips duplicates of questions already in the bank', async () => {
    const db = await getDb();
    await db.update(studyBankQuestions).set({ createdAt: new Date(Date.now() - 3 * 60_000) }).where(eq(studyBankQuestions.packId, PACK));
    tag = 'a'; // same prompts as the first batch
    const r = await call('/v1/study/bank/generate', { method: 'POST', token: emi, body: { packId: PACK, title: 'El sistema solar' } });
    expect(r.status).toBe(201);
    expect(r.body.added).toBe(3); // 18 valid, the first 15 already exist
  });

  it('only kids generate; validation and AI errors', async () => {
    expect((await call('/v1/study/bank/generate', { method: 'POST', token: luis, body: { packId: PACK, title: 'X' } })).status).toBe(403);
    expect((await call('/v1/study/bank/generate', { method: 'POST', token: sofia, body: { packId: 'builtin:lenguaje:cuento-zorro:3', title: 'X' } })).status).toBe(400);
    expect((await call('/v1/study/bank/generate', { method: 'POST', token: sofia, body: { packId: PACK, title: 'X', extra: 1 } })).status).toBe(400);
    expect((await call('/v1/study/bank?packId=nope', { token: sofia })).status).toBe(400);
    expect((await call(`/v1/study/bank?packId=${encodeURIComponent(PACK)}&pageSize=500`, { token: sofia })).status).toBe(400);
    setStudyGenerator(async () => ({ output: { questions: [] }, model: 'x' }));
    const other = 'builtin:historia:pueblos:5';
    const r = await call('/v1/study/bank/generate', { method: 'POST', token: sofia, body: { packId: other, title: 'Pueblos originarios' } });
    expect(r.status).toBe(502);
    expect(r.body.error.code).toBe('upstream');
  });
});
