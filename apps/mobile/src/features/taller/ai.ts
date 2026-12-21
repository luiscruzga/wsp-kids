/**
 * "Crear con IA" / "Cambiar con IA": asks the API for a game spec and, when the AI is not
 * available (no key on the server, no network, busy, daily limit), builds one on the device
 * with the keyword generator so the kid always gets a game. Whatever comes back goes through
 * `normalizeSpec` before it reaches the engine.
 */
import { ApiError } from '@/lib/api';
import type { GenerateGameInput, GenerateGameResult } from '@/lib/api-types';
import { localGenerate } from './idea';
import { LIMITS, normalizeSpec, type GameSpec } from './spec';

export interface IdeaResult {
  spec: GameSpec;
  /** `ia`: made by the AI · `local`: made on the device. */
  source: 'ia' | 'local';
  /** Why the local generator was used (for a gentle toast). */
  reason?: 'apagada' | 'sin-red' | 'ocupada' | 'limite';
}

/** `request` is `useGenerateGame().mutateAsync`. Throws only when the idea itself is not allowed (422) or invalid (400): the message is kid-friendly. */
export async function generateFromIdea(request: (input: GenerateGameInput) => Promise<GenerateGameResult>, idea: string, base?: GameSpec): Promise<IdeaResult> {
  const text = idea.trim().slice(0, LIMITS.idea);
  try {
    const res = await request(base ? { idea: text, base } : { idea: text });
    return { spec: normalizeSpec(res.spec), source: 'ia' };
  } catch (e) {
    const status = e instanceof ApiError ? e.status : 0;
    if (status === 422 || status === 400 || status === 401) throw e;
    const reason: IdeaResult['reason'] = status === 0 ? 'sin-red' : status === 503 || status === 403 ? 'apagada' : status === 429 ? 'limite' : 'ocupada';
    return { spec: localGenerate(text, base), source: 'local', reason };
  }
}

export const LOCAL_REASON_TEXT: Record<NonNullable<IdeaResult['reason']>, string> = {
  apagada: 'La IA está descansando, así que lo armé con mi modo rápido. ¡Puedes editarlo!',
  'sin-red': 'No hay internet, así que lo armé con mi modo rápido. ¡Puedes editarlo!',
  ocupada: 'La IA está muy ocupada, así que lo armé con mi modo rápido. ¡Puedes editarlo!',
  limite: 'Hoy ya usaste mucho la IA, así que lo armé con mi modo rápido. ¡Puedes editarlo!',
};
