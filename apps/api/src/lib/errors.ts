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
