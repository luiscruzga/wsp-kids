import { describe, expect, it } from 'vitest';
import { MockLanguageModelV4 } from 'ai/test';
import { AiError, generateJson, parseLooseJson, resolveAiConfig, type AiConfig } from '../src/lib/ai.js';
import { buildSdkContent, StudyGenerationError, type StudyGenerationInput } from '../src/services/study-ai.js';

describe('resolveAiConfig', () => {
  it('returns null when nothing is configured', () => {
    expect(resolveAiConfig({})).toBeNull();
  });

  it('keeps working with only ANTHROPIC_API_KEY (previous setup)', () => {
    expect(resolveAiConfig({ ANTHROPIC_API_KEY: 'sk-ant' })).toMatchObject({ provider: 'anthropic', apiKey: 'sk-ant', model: 'claude-opus-5-5', vision: true, pdf: true });
  });

  it('detects Gemini from GEMINI_API_KEY with default models', () => {
    expect(resolveAiConfig({ GEMINI_API_KEY: 'g' })).toMatchObject({ provider: 'google', model: 'gemini-pro-latest', fastModel: 'gemini-flash-latest', vision: true, pdf: true });
  });

  it('accepts friendly aliases and a generic AI_API_KEY', () => {
    expect(resolveAiConfig({ AI_PROVIDER: 'Gemini', AI_API_KEY: 'k', AI_MODEL: 'gemini-x' })).toMatchObject({ provider: 'google', apiKey: 'k', model: 'gemini-x', fastModel: 'gemini-x' });
    expect(resolveAiConfig({ AI_PROVIDER: 'chatgpt', AI_API_KEY: 'k', AI_MODEL: 'm', AI_MODEL_FAST: 'f' })).toMatchObject({ provider: 'openai', model: 'm', fastModel: 'f' });
  });

  it('uses presets for OpenAI-compatible providers and requires a model', () => {
    expect(resolveAiConfig({ AI_PROVIDER: 'deepseek', DEEPSEEK_API_KEY: 'd' })).toBeNull();
    expect(resolveAiConfig({ AI_PROVIDER: 'deepseek', DEEPSEEK_API_KEY: 'd', AI_MODEL: 'deepseek-chat' })).toMatchObject({
      provider: 'deepseek',
      baseURL: 'https://api.deepseek.com/v1',
      vision: false,
      pdf: false,
    });
    expect(resolveAiConfig({ AI_PROVIDER: 'qwen', AI_API_KEY: 'q', AI_MODEL: 'qwen-vl', AI_VISION: 'true' })).toMatchObject({ vision: true, pdf: false });
  });

  it('requires a base URL for a generic compatible endpoint and rejects unknown providers', () => {
    expect(resolveAiConfig({ AI_PROVIDER: 'compatible', AI_API_KEY: 'k', AI_MODEL: 'm' })).toBeNull();
    expect(resolveAiConfig({ AI_PROVIDER: 'compatible', AI_API_KEY: 'k', AI_MODEL: 'm', AI_BASE_URL: 'http://localhost:11434/v1/' })).toMatchObject({ baseURL: 'http://localhost:11434/v1' });
    expect(resolveAiConfig({ AI_PROVIDER: 'skynet', AI_API_KEY: 'k' })).toBeNull();
    expect(resolveAiConfig({ AI_PROVIDER: 'openai', AI_MODEL: 'm' })).toBeNull();
  });
});

describe('parseLooseJson', () => {
  it('reads fenced or surrounded JSON and fails clearly otherwise', () => {
    expect(parseLooseJson('```json\n{"a":1}\n```')).toEqual({ a: 1 });
    expect(parseLooseJson('Aquí va: {"a":2} ¡listo!')).toEqual({ a: 2 });
    expect(() => parseLooseJson('nada')).toThrow(AiError);
  });
});

describe('buildSdkContent', () => {
  const input: StudyGenerationInput = {
    subject: 'ciencias',
    grade: '4° básico',
    kind: 'material',
    title: 'Plantas',
    focus: null,
    ageBand: null,
    sources: [{ type: 'image', mime: 'image/png', data: 'aGk=' }],
    text: 'Las plantas hacen fotosíntesis.',
  };

  it('sends photos, text and the task as parts', () => {
    const parts = buildSdkContent(input, { vision: true, pdf: true });
    expect(Array.isArray(parts) && parts.map((p) => p.type)).toEqual(['image', 'text', 'text']);
  });

  it('explains when the configured model cannot read photos or PDFs', () => {
    expect(() => buildSdkContent(input, { vision: false, pdf: false })).toThrow(StudyGenerationError);
    try {
      buildSdkContent({ ...input, sources: [{ type: 'pdf', data: 'aGk=' }] }, { vision: true, pdf: false });
      expect.unreachable();
    } catch (e) {
      expect((e as StudyGenerationError).userMessage).toMatch(/fotos de las páginas/);
    }
    expect(buildSdkContent({ ...input, sources: [] }, { vision: false, pdf: false })).toHaveLength(2);
  });
});

describe('generateJson', () => {
  const usage = {
    inputTokens: { total: 10, noCache: 10, cacheRead: 0, cacheWrite: 0 },
    outputTokens: { total: 5, text: 5, reasoning: 0 },
  };
  const result = (text: string, finish: 'stop' | 'length' | 'content-filter' = 'stop') => ({
    content: [{ type: 'text' as const, text }],
    finishReason: { unified: finish, raw: finish },
    usage,
    warnings: [],
    response: { modelId: 'mock-1' },
  });
  const schema = { type: 'object', additionalProperties: false, required: ['ok'], properties: { ok: { type: 'boolean' } } };
  const run = (cfg: Partial<AiConfig>, model: MockLanguageModelV4) =>
    generateJson({
      cfg: { provider: 'google', apiKey: 'k', baseURL: null, model: 'm', fastModel: 'f', vision: true, pdf: true, ...cfg },
      tier: 'main',
      system: 'sys',
      content: 'hola',
      schema,
      maxOutputTokens: 100,
      timeoutMs: 5_000,
      tag: 'test',
      model,
    });

  it('sends the schema natively to Gemini/OpenAI/Claude', async () => {
    const model = new MockLanguageModelV4({ doGenerate: result('{"ok":true}') });
    await expect(run({}, model)).resolves.toEqual({ output: { ok: true }, model: 'mock-1' });
    expect(model.doGenerateCalls[0]!.responseFormat).toMatchObject({ type: 'json', schema });
  });

  it('puts the schema in the instructions for JSON-mode providers', async () => {
    const model = new MockLanguageModelV4({ doGenerate: result('```json\n{"ok":false}\n```') });
    await expect(run({ provider: 'deepseek', baseURL: 'https://x/v1' }, model)).resolves.toMatchObject({ output: { ok: false } });
    const call = model.doGenerateCalls[0]!;
    expect(call.responseFormat).toMatchObject({ type: 'json' });
    expect(JSON.stringify(call.prompt)).toContain('JSON Schema');
  });

  it('keeps output that parses but misses the schema (callers clean it up)', async () => {
    const model = new MockLanguageModelV4({ doGenerate: result('{"ok":"sí","extra":1}') });
    await expect(run({}, model)).resolves.toMatchObject({ output: { ok: 'sí', extra: 1 } });
  });

  it('maps truncation and safety stops to friendly reasons', async () => {
    await expect(run({}, new MockLanguageModelV4({ doGenerate: result('{"ok":', 'length') }))).rejects.toMatchObject({ reason: 'truncated' });
    await expect(run({}, new MockLanguageModelV4({ doGenerate: result('', 'content-filter') }))).rejects.toMatchObject({ reason: 'refusal' });
  });
});
