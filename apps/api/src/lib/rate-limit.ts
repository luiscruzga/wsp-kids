import type { MiddlewareHandler } from 'hono';
import type { AppEnv } from '../types.js';
import { ApiError } from './errors.js';

const buckets = new Map<string, number[]>();
let lastSweep = Date.now();

function hit(key: string, windowMs: number, max: number): boolean {
  const now = Date.now();
  if (now - lastSweep > 60_000) {
    for (const [k, arr] of buckets) if (!arr.length || now - arr[arr.length - 1]! > 10 * 60_000) buckets.delete(k);
    lastSweep = now;
  }
  const arr = (buckets.get(key) ?? []).filter((t) => now - t < windowMs);
  if (arr.length >= max) {
    buckets.set(key, arr);
    return false;
  }
  arr.push(now);
  buckets.set(key, arr);
  return true;
}

/** In-memory sliding window limiter (per instance). Keyed by user when authenticated, else IP. */
export function rateLimit(name: string, max: number, windowMs = 60_000): MiddlewareHandler<AppEnv> {
  return async (c, next) => {
    if (process.env.NODE_ENV === 'test' && !process.env.RATE_LIMIT_IN_TESTS) return next();
    const user = c.get('user');
    const key = `${name}:${user?.id ?? c.get('ip') ?? 'anon'}`;
    if (!hit(key, windowMs, max)) {
      c.header('Retry-After', String(Math.ceil(windowMs / 1000)));
      throw new ApiError(429, 'rate_limited', 'Demasiadas solicitudes, espera un momento');
    }
    await next();
  };
}

export function resetRateLimits() {
  buckets.clear();
}
