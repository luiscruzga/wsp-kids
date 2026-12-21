/**
 * Pluggable AI provider (study packs, "Taller de juegos" and the parents' weekly summary).
 *
 * Choose the provider with env vars (see .env.example):
 *   AI_PROVIDER   anthropic | google | openai | deepseek | qwen | kimi | glm | openrouter | compatible
 *                 (empty: detected from whichever key is present: ANTHROPIC_API_KEY, GEMINI_API_KEY, OPENAI_API_KEY)
 *   AI_API_KEY    key for the chosen provider (or the provider's own variable, e.g. GEMINI_API_KEY)
 *   AI_MODEL      main model (study packs). AI_MODEL_FAST: quick tasks (games, summary). Defaults per provider.
 *   AI_BASE_URL   OpenAI-compatible endpoint (required for `compatible`, optional override for presets)
 *   AI_VISION     true/false: the model can read photos. AI_PDF: it can read PDFs.
 *
 * Claude keeps using the native Anthropic SDK in the study/creator services (effort + server-side fallback);
 * every other provider goes through the Vercel AI SDK with `generateJson` below.
 */
import { createAnthropic } from '@ai-sdk/anthropic';
import { createGoogleGenerativeAI } from '@ai-sdk/google';
import { createOpenAI } from '@ai-sdk/openai';
import { createOpenAICompatible } from '@ai-sdk/openai-compatible';
import { APICallError, generateText, jsonSchema, NoObjectGeneratedError, Output, type LanguageModel, type UserContent } from 'ai';

export const AI_PROVIDERS = ['anthropic', 'google', 'openai', 'deepseek', 'qwen', 'kimi', 'glm', 'openrouter', 'compatible'] as const;
export type AiProvider = (typeof AI_PROVIDERS)[number];

export interface AiConfig {
  provider: AiProvider;
  apiKey: string;
  baseURL: string | null;
  /** Main model: study packs. */
  model: string;
  /** Quick model: kid-facing games and the parents' summary. */
  fastModel: string;
  vision: boolean;
  pdf: boolean;
}

interface Preset {
  keyVars: string[];
  baseURL?: string;
  model?: string;
  fastModel?: string;
  vision: boolean;
  pdf: boolean;
}

/**
 * Defaults per provider. Hosted providers with a stable "latest" alias get a default model; for the rest
 * AI_MODEL is required (their catalogs change often and a stale default would fail silently).
 */
const PRESETS: Record<AiProvider, Preset> = {
  anthropic: { keyVars: ['ANTHROPIC_API_KEY'], model: 'claude-opus-5-5', fastModel: 'claude-haiku-5-5', vision: true, pdf: true },
  google: { keyVars: ['GEMINI_API_KEY', 'GOOGLE_GENERATIVE_AI_API_KEY', 'GOOGLE_API_KEY'], model: 'gemini-pro-latest', fastModel: 'gemini-flash-latest', vision: true, pdf: true },
  openai: { keyVars: ['OPENAI_API_KEY'], vision: true, pdf: true },
  deepseek: { keyVars: ['DEEPSEEK_API_KEY'], baseURL: 'https://api.deepseek.com/v1', vision: false, pdf: false },
  qwen: { keyVars: ['DASHSCOPE_API_KEY', 'QWEN_API_KEY'], baseURL: 'https://dashscope-intl.aliyuncs.com/compatible-mode/v1', vision: false, pdf: false },
  kimi: { keyVars: ['MOONSHOT_API_KEY', 'KIMI_API_KEY'], baseURL: 'https://api.moonshot.ai/v1', vision: false, pdf: false },
  glm: { keyVars: ['ZHIPU_API_KEY', 'ZAI_API_KEY', 'GLM_API_KEY'], baseURL: 'https://api.z.ai/api/paas/v4', vision: false, pdf: false },
  openrouter: { keyVars: ['OPENROUTER_API_KEY'], baseURL: 'https://openrouter.ai/api/v1', vision: false, pdf: false },
  compatible: { keyVars: [], vision: false, pdf: false },
};

/** Order used to auto-detect the provider when AI_PROVIDER is empty. */
const DETECT: AiProvider[] = ['anthropic', 'google', 'openai', 'deepseek', 'qwen', 'kimi', 'glm', 'openrouter'];

type Env = Record<string, string | undefined>;
const val = (e: Env, k: string) => (e[k] ?? '').trim();
const flag = (v: string, def: boolean) => (v ? ['1', 'true', 'yes', 'on'].includes(v.toLowerCase()) : def);

/**
 * Reads the AI settings. Returns null when nothing usable is configured (AI features answer `ai_unavailable`).
 * Misconfiguration (unknown provider, missing model or base URL) logs a warning and returns null.
 */
export function resolveAiConfig(e: Env = process.env): AiConfig | null {
  const raw = val(e, 'AI_PROVIDER').toLowerCase();
  const alias: Record<string, AiProvider> = { claude: 'anthropic', gemini: 'google', chatgpt: 'openai', moonshot: 'kimi', zhipu: 'glm', dashscope: 'qwen' };
  let provider: AiProvider | null = null;
  if (raw) {
    const p = alias[raw] ?? raw;
    if (!(AI_PROVIDERS as readonly string[]).includes(p)) {
      console.warn(`[ai] AI_PROVIDER="${raw}" no es válido. Usa: ${AI_PROVIDERS.join(', ')}`);
      return null;
    }
    provider = p as AiProvider;
  } else {
    provider = DETECT.find((p) => PRESETS[p].keyVars.some((k) => val(e, k))) ?? null;
    if (!provider) return null;
  }
  const preset = PRESETS[provider];
  const apiKey = val(e, 'AI_API_KEY') || preset.keyVars.map((k) => val(e, k)).find(Boolean) || '';
  if (!apiKey) {
    console.warn(`[ai] AI_PROVIDER=${provider} sin clave: define AI_API_KEY${preset.keyVars.length ? ` o ${preset.keyVars[0]}` : ''}.`);
    return null;
  }
  const baseURL = val(e, 'AI_BASE_URL').replace(/\/+$/, '') || preset.baseURL || null;
  if (provider === 'compatible' && !baseURL) {
    console.warn('[ai] AI_PROVIDER=compatible requiere AI_BASE_URL (endpoint compatible con OpenAI, termina en /v1).');
    return null;
  }
  const model = val(e, 'AI_MODEL') || preset.model || '';
  if (!model) {
    console.warn(`[ai] AI_PROVIDER=${provider} requiere AI_MODEL (nombre del modelo en ese proveedor).`);
    return null;
  }
  return {
    provider,
    apiKey,
    baseURL,
    model,
    fastModel: val(e, 'AI_MODEL_FAST') || (val(e, 'AI_MODEL') ? model : preset.fastModel || model),
    vision: flag(val(e, 'AI_VISION'), preset.vision),
    pdf: flag(val(e, 'AI_PDF'), preset.pdf),
  };
}

let cached: AiConfig | null | undefined;
let override: AiConfig | null | undefined;

/** Current AI settings (read once from the environment). */
export function aiConfig(): AiConfig | null {
  if (override !== undefined) return override;
  if (cached === undefined) cached = resolveAiConfig();
  return cached;
}

/** Test hook: force a config (null = no AI). Pass undefined to go back to the environment. */
export function setAiConfig(c: AiConfig | null | undefined) {
  override = c;
}

/** Providers that honor a JSON schema natively (constrained output). The rest get JSON mode + the schema in the prompt. */
const NATIVE_SCHEMA: ReadonlySet<AiProvider> = new Set(['anthropic', 'google', 'openai']);

export function languageModel(cfg: AiConfig, tier: 'main' | 'fast'): LanguageModel {
  const id = tier === 'main' ? cfg.model : cfg.fastModel;
  switch (cfg.provider) {
    case 'anthropic':
      return createAnthropic({ apiKey: cfg.apiKey, ...(cfg.baseURL ? { baseURL: cfg.baseURL } : {}) })(id);
    case 'google':
      return createGoogleGenerativeAI({ apiKey: cfg.apiKey, ...(cfg.baseURL ? { baseURL: cfg.baseURL } : {}) })(id);
    case 'openai':
      return createOpenAI({ apiKey: cfg.apiKey, ...(cfg.baseURL ? { baseURL: cfg.baseURL } : {}) })(id);
    default:
      return createOpenAICompatible({ name: cfg.provider, apiKey: cfg.apiKey, baseURL: cfg.baseURL! })(id);
  }
}

/** Why a generation failed, so each feature can show its own friendly message. */
export type AiFailure = 'too_large' | 'busy' | 'rejected' | 'network' | 'refusal' | 'truncated' | 'unparseable';

export class AiError extends Error {
  constructor(
    public reason: AiFailure,
    detail: string,
  ) {
    super(detail);
  }
}

/** Parses JSON that may come wrapped in a ```json fence or with text around it. */
export function parseLooseJson(text: string): unknown {
  const t = text.trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '');
  try {
    return JSON.parse(t);
  } catch {
    const a = t.indexOf('{');
    const b = t.lastIndexOf('}');
    if (a >= 0 && b > a) {
      try {
        return JSON.parse(t.slice(a, b + 1));
      } catch {
        /* fall through */
      }
    }
  }
  throw new AiError('unparseable', 'unparseable JSON');
}

export interface GenerateJsonOptions {
  cfg: AiConfig;
  tier: 'main' | 'fast';
  system: string;
  content: UserContent;
  schema: Record<string, unknown>;
  maxOutputTokens: number;
  timeoutMs: number;
  /** Log prefix, e.g. "study-ai". */
  tag: string;
  /** Tests only: use this model instead of building one from `cfg`. */
  model?: LanguageModel;
}

/** One structured-output call through the AI SDK. Returns the raw parsed JSON (callers validate it). */
export async function generateJson(o: GenerateJsonOptions): Promise<{ output: unknown; model: string }> {
  const native = NATIVE_SCHEMA.has(o.cfg.provider);
  const instructions = native
    ? o.system
    : `${o.system}\n\nAnswer ONLY with one JSON object (no markdown, no text before or after) that matches this JSON Schema:\n${JSON.stringify(o.schema)}`;
  try {
    const res = await generateText({
      model: o.model ?? languageModel(o.cfg, o.tier),
      instructions,
      messages: [{ role: 'user', content: o.content }],
      output: native ? Output.object({ schema: jsonSchema(o.schema) }) : Output.json(),
      maxOutputTokens: o.maxOutputTokens,
      maxRetries: 1,
      timeout: o.timeoutMs,
    });
    if (res.finishReason === 'content-filter') throw new AiError('refusal', 'content-filter');
    if (res.finishReason === 'length') throw new AiError('truncated', 'max tokens');
    return { output: res.output, model: res.response.modelId || (o.tier === 'main' ? o.cfg.model : o.cfg.fastModel) };
  } catch (e) {
    if (e instanceof AiError) throw e;
    // The model answered but the text did not match the schema exactly: callers clean it up, so take what parses.
    if (NoObjectGeneratedError.isInstance(e)) {
      if (e.finishReason === 'length') throw new AiError('truncated', 'max tokens');
      if (e.finishReason === 'content-filter') throw new AiError('refusal', 'content-filter');
      if (e.text) return { output: parseLooseJson(e.text), model: e.response?.modelId || o.cfg.model };
      throw new AiError('unparseable', 'no output');
    }
    const api = APICallError.isInstance(e) ? e : APICallError.isInstance((e as { lastError?: unknown })?.lastError) ? ((e as { lastError: APICallError }).lastError) : null;
    if (api) {
      const status = api.statusCode ?? 0;
      console.error(`[${o.tag}] ${o.cfg.provider} api error`, status, api.message.slice(0, 300));
      if (status === 413) throw new AiError('too_large', `api ${status}`);
      if (status === 429 || status === 529 || status >= 500) throw new AiError('busy', `api ${status}`);
      throw new AiError('rejected', `api ${status}`);
    }
    console.error(`[${o.tag}] ${o.cfg.provider} request failed`, (e as Error).message?.slice(0, 300));
    throw new AiError('network', (e as Error).message ?? 'request failed');
  }
}
