/**
 * Server-to-server client for the Betel+ API (the owner's app that reads the "Betel Colegios" school portal).
 * Contract: betel repo `apps/api/docs/API.md`. Only what Pandi needs: sign-in, config, profiles and the agenda.
 *
 * Privacy: request bodies (portal password) are never logged; errors carry only status/code. The student's RUN from
 * Betel+ is kept in memory only to match a kid whose RUT the parent gave Pandi (`studentRun`); it is never stored nor
 * sent to the app (routes strip it with `publicProfile`).
 * Betel+ runs its own 30-min sync against the portal, so Pandi never asks it to sync and never opens message details
 * (opening one marks it as read in the real portal).
 */
import { env } from '../env.js';
import { ApiError } from '../lib/errors.js';

export interface BetelProfile {
  id: string;
  alias: string;
  schoolHost: string;
  studentName: string;
  courseName: string;
  lastSyncAt: string | null;
  lastSyncStatus: string;
  /** server-side only: never in a response */
  studentRun: string | null;
}
export interface BetelEvent { id: string; kind: 'event' | 'class'; title: string; description: string; startsAt: string; endsAt: string | null }
export interface BetelMessage {
  id: string;
  subjectName: string;
  title: string;
  sentAt: string | null;
  task: { status: 'pending' | 'done'; label: string | null; dueOn: string | null } | null;
}
export interface BetelSuggestion { messageId: string; messageTitle: string; subjectName: string; kind: 'sign' | 'bring' | 'pay' | 'deliver' | 'meeting' | 'study'; label: string; dueOn: string | null; items: string[] }
export interface BetelAgenda {
  today: string;
  week: { from: string; to: string; evaluations: BetelEvent[]; events: BetelEvent[] };
  tasks: BetelMessage[];
  suggestions: BetelSuggestion[];
}

type FetchFn = (input: string, init?: RequestInit) => Promise<Response>;
let fetchImpl: FetchFn = (input, init) => fetch(input, init);

/** Tests: replace the HTTP layer (no network in tests). Pass null to restore. */
export function __setBetelFetch(fn: FetchFn | null) {
  fetchImpl = fn ?? ((input, init) => fetch(input, init));
}

export const betelAvailable = () => Boolean(env.betelApiUrl);

/** 401 from Betel+ on a data call: the stored token is no longer valid. */
export class BetelExpiredError extends ApiError {
  constructor() {
    super(409, 'school_expired', 'La conexión con el colegio venció. Vuelve a vincular la cuenta.');
  }
}

const unavailable = () => new ApiError(502, 'school_unavailable', 'No pudimos conectar con el colegio. Intenta más tarde.');

async function request<T>(path: string, opts: { method?: 'GET' | 'POST'; token?: string; body?: unknown; timeoutMs?: number } = {}): Promise<T> {
  if (!env.betelApiUrl) throw new ApiError(503, 'school_unavailable', 'La conexión con el colegio no está disponible.');
  const headers: Record<string, string> = { accept: 'application/json' };
  if (opts.body !== undefined) headers['content-type'] = 'application/json';
  if (opts.token) headers.authorization = `Bearer ${opts.token}`;
  let res: Response;
  try {
    res = await fetchImpl(`${env.betelApiUrl}${path}`, {
      method: opts.method ?? 'GET',
      headers,
      body: opts.body === undefined ? undefined : JSON.stringify(opts.body),
      signal: AbortSignal.timeout(opts.timeoutMs ?? 15_000),
    });
  } catch (e) {
    // Never include the request (it may carry the password).
    console.warn(`[betel] ${opts.method ?? 'GET'} ${path.split('?')[0]} falló: ${(e as Error)?.name ?? 'error'}`);
    throw unavailable();
  }
  const text = await res.text().catch(() => '');
  let json: any = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    /* not json */
  }
  if (res.ok) return json as T;
  const code: string = json?.error?.code ?? '';
  const message = typeof json?.error?.message === 'string' ? json.error.message.slice(0, 200) : '';
  if (res.status === 401 && opts.token) throw new BetelExpiredError();
  if (res.status === 422 && code === 'betel_login_failed') throw new ApiError(422, 'school_login_failed', message || 'El colegio rechazó el usuario o la clave.');
  if (res.status === 400 || res.status === 422) throw new ApiError(400, 'validation', message || 'Revisa el colegio, el usuario y la clave.');
  if (res.status === 429) throw new ApiError(429, 'rate_limited', 'Hubo muchos intentos seguidos. Espera unos minutos y vuelve a intentar.');
  if (res.status === 404) throw new ApiError(404, 'not_found', 'No encontramos ese alumno en la cuenta del colegio.');
  console.warn(`[betel] ${opts.method ?? 'GET'} ${path.split('?')[0]} → ${res.status} ${code}`);
  throw unavailable();
}

/** Signs in to Betel+ with the portal credentials. Returns only the session token (30 days). */
export async function betelSignIn(input: { schoolHost: string; username: string; password: string }): Promise<{ token: string }> {
  // First sign-in may wait up to 25 s for Betel+'s initial sync.
  const r = await request<{ token: string }>('/v1/auth/sign-in', { method: 'POST', body: input, timeoutMs: 35_000 });
  if (!r?.token || typeof r.token !== 'string') throw unavailable();
  return { token: r.token };
}

export async function betelProfiles(token: string): Promise<BetelProfile[]> {
  const r = await request<{ items: Record<string, unknown>[] }>('/v1/profiles', { token });
  // Keep only what Pandi needs (no credentials; the RUN only for matching, see the header).
  return (r?.items ?? []).map((p) => ({
    id: String(p.id),
    alias: String(p.alias ?? ''),
    schoolHost: String(p.schoolHost ?? ''),
    studentName: String(p.studentName ?? ''),
    courseName: String(p.courseName ?? ''),
    lastSyncAt: (p.lastSyncAt as string | null) ?? null,
    lastSyncStatus: String(p.lastSyncStatus ?? 'never'),
    studentRun: typeof p.studentRun === 'string' && p.studentRun ? p.studentRun : null,
  }));
}

export async function betelAgenda(token: string, profileId: string): Promise<BetelAgenda> {
  return request<BetelAgenda>(`/v1/profiles/${encodeURIComponent(profileId)}/agenda`, { token });
}

let schoolsCache: { at: number; items: { host: string; name: string }[] } | null = null;

/** Schools offered by Betel+ (`GET /v1/config`), cached 1 h. Falls back to the demo school. */
export async function betelSchools(): Promise<{ host: string; name: string }[]> {
  if (schoolsCache && Date.now() - schoolsCache.at < 3_600_000) return schoolsCache.items;
  try {
    const r = await request<{ schools?: { host: string; name: string }[] }>('/v1/config', { timeoutMs: 6_000 });
    const items = (r?.schools ?? []).filter((s) => typeof s?.host === 'string' && /^[a-z0-9-]{2,40}$/.test(s.host)).map((s) => ({ host: s.host, name: String(s.name ?? s.host).slice(0, 80) }));
    schoolsCache = { at: Date.now(), items: items.length ? items : [{ host: 'demo', name: 'Colegio de demostración' }] };
  } catch {
    return [{ host: 'demo', name: 'Colegio de demostración' }];
  }
  return schoolsCache.items;
}

export function __resetBetelCache() {
  schoolsCache = null;
}
