import type { ContentfulStatusCode } from 'hono/utils/http-status';

export type ErrorCode =
  | 'not_found'
  | 'forbidden'
  | 'validation'
  | 'unauthorized'
  | 'rate_limited'
  | 'conflict'
  | 'quiet_hours'
  | 'disabled'
  | 'not_kid_safe'
  | 'inappropriate'
  | 'upstream'
  | 'time_up'
  | 'already_pending'
  | 'ai_unavailable'
  | 'friend_no_pack'
  | 'slow_down'
  | 'locked'
  | 'blocked'
  | 'school_unavailable'
  | 'school_login_failed'
  | 'school_expired'
  | 'internal';

export class ApiError extends Error {
  constructor(
    public status: ContentfulStatusCode,
    public code: ErrorCode,
    message: string,
    public details?: unknown,
  ) {
    super(message);
  }
}

export const notFound = (what = 'Recurso') => new ApiError(404, 'not_found', `${what} no encontrado`);
export const forbidden = (msg = 'No tienes permiso para hacer esto') => new ApiError(403, 'forbidden', msg);
export const unauthorized = (msg = 'Debes iniciar sesión') => new ApiError(401, 'unauthorized', msg);
export const conflict = (msg: string) => new ApiError(409, 'conflict', msg);
export const badRequest = (msg: string, details?: unknown) => new ApiError(400, 'validation', msg, details);
export const disabled = (msg: string, status: ContentfulStatusCode = 403) => new ApiError(status, 'disabled', msg);
export const notKidSafe = (msg = 'Este juego no es apto para peques') => new ApiError(422, 'not_kid_safe', msg);
export const inappropriate = (msg = 'Ese texto no está permitido en Pandi') => new ApiError(422, 'inappropriate', msg);
export const upstream = (msg = 'No pudimos consultar la tienda, intenta más tarde') => new ApiError(502, 'upstream', msg);
