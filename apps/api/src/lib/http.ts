import type { Context } from 'hono';
import { z } from 'zod';
import { ApiError, badRequest } from './errors.js';

function fail(err: z.ZodError): never {
  const details = err.issues.map((i) => ({ path: i.path.join('.'), message: i.message }));
  const first = details[0];
  throw badRequest(first ? `Dato inválido: ${first.path || 'body'} (${first.message})` : 'Datos inválidos', details);
}

export async function body<T extends z.ZodType>(c: Context, schema: T): Promise<z.infer<T>> {
  let raw: unknown;
  try {
    raw = await c.req.json();
  } catch {
    throw new ApiError(400, 'validation', 'El cuerpo debe ser JSON válido');
  }
  const r = schema.safeParse(raw);
  if (!r.success) fail(r.error);
  return r.data;
}

export function query<T extends z.ZodType>(c: Context, schema: T): z.infer<T> {
  const r = schema.safeParse(c.req.query());
  if (!r.success) fail(r.error);
  return r.data;
}

export function param(c: Context, name: string): string {
  const v = c.req.param(name);
  if (!v || v.length > 64 || !/^[\w-]+$/.test(v)) throw badRequest(`Parámetro inválido: ${name}`);
  return v;
}

export const zId = z.string().min(1).max(64).regex(/^[\w-]+$/);
export const zHHMM = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);
export const zDay = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
export const zBool = z.union([z.boolean(), z.enum(['true', 'false']).transform((v) => v === 'true')]);
