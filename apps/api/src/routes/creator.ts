import { Hono } from 'hono';
import { and, count, eq, gte } from 'drizzle-orm';
import { z } from 'zod';
import { requireRole } from '../auth/middleware.js';
import type { DB } from '../db/client.js';
import { auditLog } from '../db/schema.js';
import { audit } from '../lib/audit.js';
import { ApiError, inappropriate } from '../lib/errors.js';
import { body } from '../lib/http.js';
import { rateLimit } from '../lib/rate-limit.js';
import { analyze } from '../moderation/index.js';
import { cleanSpec, creatorAiAvailable, GameGenerationError, getGameGenerator, SPEC_LIMITS, specTexts, zGameSpec } from '../services/creator-ai.js';
import type { AppEnv } from '../types.js';

/** AI games (new + changes) per kid in a rolling 24 h window. Counted in the audit log, so it holds across instances. */
export const DAILY_GAME_GENERATIONS = 20;
const ACTION = 'creator.generate';

const aiUnavailable = () => new ApiError(503, 'ai_unavailable', 'La creación de juegos con IA aún no está activada.');

async function assertDailyLimit(db: DB, userId: string) {
  const since = new Date(Date.now() - 86_400_000);
  const [row] = await db
    .select({ n: count() })
    .from(auditLog)
    .where(and(eq(auditLog.actorId, userId), eq(auditLog.action, ACTION), gte(auditLog.createdAt, since)));
  if (Number(row?.n ?? 0) >= DAILY_GAME_GENERATIONS) {
    throw new ApiError(429, 'rate_limited', `Hoy ya creaste ${DAILY_GAME_GENERATIONS} juegos con IA 🤖. Mañana puedes crear más; mientras, edítalos a mano.`);
  }
}

const generateInput = z
  .object({
    idea: z.string().trim().min(3).max(SPEC_LIMITS.idea),
    base: zGameSpec.optional(),
  })
  .strict();

/** Taller de juegos (kids only). Games live on the device; the server only turns ideas into validated specs. */
export const creatorRoutes = new Hono<AppEnv>();
creatorRoutes.use('/creator/*', requireRole('child'));

creatorRoutes.post('/creator/games/generate', rateLimit('creator-generate', 6, 60_000), async (c) => {
  const db = c.get('db');
  const user = c.get('user');
  const input = await body(c, generateInput);

  // Moderation first (also without AI): a flagged idea is never sent anywhere.
  const mod = analyze(input.idea);
  if (mod.flagged) throw inappropriate('Esa idea tiene palabras que no usamos en Pandi. ¡Prueba con otra! 🙂');
  if (input.base && specTexts(input.base).some((t) => analyze(t).flagged)) throw inappropriate('Tu juego tiene un texto que no usamos en Pandi. Cámbialo y prueba de nuevo.');

  const generate = creatorAiAvailable() ? getGameGenerator() : null;
  if (!generate) throw aiUnavailable();
  await assertDailyLimit(db, user.id);
  // Counted before the call: failed attempts also use the model.
  await audit(db, user.id, ACTION, undefined, { change: Boolean(input.base) }, c.get('ip'));

  let output: unknown;
  try {
    // `masked` hides anything that looks like personal data (phones, emails) before it leaves the server.
    ({ output } = await generate({ idea: mod.masked, base: input.base ?? null }));
  } catch (e) {
    if (e instanceof GameGenerationError) throw new ApiError(502, 'upstream', e.userMessage);
    throw e;
  }
  const spec = cleanSpec(output);
  if (!spec) throw new ApiError(502, 'upstream', 'La IA se enredó un poquito. ¡Prueba de nuevo!');
  return c.json({ spec, source: 'ai' as const });
});
