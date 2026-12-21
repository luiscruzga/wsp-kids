/**
 * "Colegio": school duties from Betel+ and the homework check before playing.
 * School data is only shown to the child and their parents: never sent to AI, other kids or logs.
 */
import { and, asc, desc, eq, inArray, notInArray } from 'drizzle-orm';
import type { DB } from '../db/client.js';
import {
  schoolChecks,
  schoolChildLinks,
  schoolConfirmations,
  schoolDuties,
  schoolLinks,
  type SchoolCheckRow,
  type SchoolChildLinkRow,
  type SchoolDutyRow,
  type SchoolLinkRow,
  type UserRow,
} from '../db/schema.js';
import { ApiError } from '../lib/errors.js';
import { seal, unseal } from '../lib/secret-box.js';
import { zonedParts } from '../lib/time.js';
import { toUser } from './serialize.js';
import { betelAgenda, betelAvailable, BetelExpiredError, type BetelAgenda } from './betel.js';
import { notifyUsers } from './push.js';

export type DutyKind = SchoolDutyRow['kind'];
export type DutyInput = Pick<SchoolDutyRow, 'dutyKey' | 'kind' | 'title' | 'subject' | 'dueOn' | 'source'>;

/** Minimum time between automatic refreshes from Betel+ (respect the third-party portal). */
export const SYNC_TTL_MS = 30 * 60_000;
/** Minimum time between manual refreshes requested by a parent. */
export const MANUAL_SYNC_MIN_MS = 5 * 60_000;
/** Duties that block play (the rest are reminders in "Mis deberes"). */
export const GATE_KINDS: DutyKind[] = ['test', 'assignment'];

// ───────────────────────────── dates ─────────────────────────────

export const todayInTz = () => zonedParts().date;

export function addDaysIso(day: string, n: number): string {
  const d = new Date(`${day}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}
/** 0 = Sunday … 6 = Saturday */
const weekdayOf = (day: string) => new Date(`${day}T12:00:00Z`).getUTCDay();

/** `n` school days (Mon–Fri) after `day`: on Friday with n = 2 → Tuesday. */
export function addSchoolDays(day: string, n: number): string {
  let d = day;
  let left = n;
  while (left > 0) {
    d = addDaysIso(d, 1);
    const w = weekdayOf(d);
    if (w !== 0 && w !== 6) left--;
  }
  return d;
}

/** Duties due from tomorrow up to `daysAhead` school days ahead. */
export function gateWindow(today: string, daysAhead: number) {
  return { from: addDaysIso(today, 1), to: addSchoolDays(today, Math.min(3, Math.max(1, daysAhead))) };
}

const WEEKDAYS = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];
const ddmm = (day: string) => `${day.slice(8, 10)}-${day.slice(5, 7)}`;

/** "hoy", "mañana", "pasado mañana" or "jueves 12-03". */
export function whenLabel(dueOn: string | null, today: string): string {
  if (!dueOn) return 'sin fecha';
  if (dueOn === today) return 'hoy';
  if (dueOn === addDaysIso(today, 1)) return 'mañana';
  if (dueOn === addDaysIso(today, 2)) return 'pasado mañana';
  return `${WEEKDAYS[weekdayOf(dueOn)]} ${ddmm(dueOn)}`;
}

// ───────────────────────────── normalization ─────────────────────────────

const fold = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
const clip = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);

const EVAL_TITLE =
  /^\s*(?:prueba|evaluaci[oó]n|control(?: de lectura)?|test|disertaci[oó]n|examen|interrogaci[oó]n|ensayo|entrega(?: de trabajo)?|trabajo|presentaci[oó]n|exposici[oó]n|informe|guía evaluada|guia evaluada)(?:\s+\w+)?\s+(?:de|del)\s+(.+)$/i;

/** "Prueba de Matemática" → "Matemática". Empty if it can't be told. */
export function subjectFromTitle(title: string): string {
  return EVAL_TITLE.exec(title)?.[1]?.trim() ?? '';
}

/** Evaluation title → test (study) or assignment (finish/deliver/prepare). */
export function kindFromTitle(title: string): 'test' | 'assignment' {
  return /entrega|trabajo|informe|proyecto|maqueta|disertacion|presentacion|exposicion|tarea|guia/.test(fold(title)) ? 'assignment' : 'test';
}

/** School subject name → Pandi's Aprender subject (to open "Repasar jugando"). */
export function pandiSubjectOf(subject: string): 'matematicas' | 'lenguaje' | 'ingles' | 'historia' | 'ciencias' | null {
  const s = fold(subject);
  if (!s) return null;
  if (/matem/.test(s)) return 'matematicas';
  if (/lengua|literatura|lectura|comunicacion/.test(s)) return 'lenguaje';
  if (/ingles|english/.test(s)) return 'ingles';
  if (/histori|geograf|sociales/.test(s)) return 'historia';
  if (/cienci|biolog|quimic|fisica|natural/.test(s)) return 'ciencias';
  return null;
}

function kindFromTaskLabel(label: string): DutyKind {
  const f = fold(label);
  if (/firma|autoriza/.test(f)) return 'sign';
  if (/traer|llevar|material/.test(f)) return 'bring';
  if (/prueba|estudiar|control|evaluacion/.test(f)) return 'test';
  return 'assignment';
}

const ACTION_KIND: Record<string, DutyKind | null> = { study: 'test', deliver: 'assignment', bring: 'bring', sign: 'sign', pay: null, meeting: null };

/**
 * Betel+ agenda → normalized duties. Uses only data Betel+ already has (calendar evaluations, tasks the family marked
 * as pending, and actions detected in communications); it never opens message details.
 */
export function normalizeAgenda(agenda: BetelAgenda, today: string): DutyInput[] {
  const out = new Map<string, DutyInput>();
  const horizon = addDaysIso(today, 21);
  const inRange = (d: string | null) => d === null || (d >= today && d <= horizon);
  const add = (d: DutyInput) => {
    if (!inRange(d.dueOn) || out.has(d.dutyKey) || out.size >= 60) return;
    out.set(d.dutyKey, { ...d, title: clip(d.title.trim() || 'Pendiente del colegio', 140), subject: clip(d.subject.trim(), 80) });
  };
  for (const e of agenda.week?.evaluations ?? []) {
    add({ dutyKey: `ev:${e.id}`, kind: kindFromTitle(e.title), title: e.title, subject: subjectFromTitle(e.title), dueOn: e.startsAt?.slice(0, 10) || null, source: 'event' });
  }
  for (const e of agenda.week?.events ?? []) {
    if (/traer|llevar|materiales/.test(fold(e.title))) add({ dutyKey: `ev:${e.id}`, kind: 'bring', title: e.title, subject: '', dueOn: e.startsAt?.slice(0, 10) || null, source: 'event' });
  }
  for (const m of agenda.tasks ?? []) {
    if (!m.task || m.task.status !== 'pending') continue;
    const label = m.task.label || m.title;
    add({ dutyKey: `msg:${m.id}`, kind: kindFromTaskLabel(label), title: label, subject: m.subjectName || '', dueOn: m.task.dueOn, source: 'task' });
  }
  const tests = [...out.values()].filter((d) => d.kind === 'test' || d.kind === 'assignment');
  for (const s of agenda.suggestions ?? []) {
    const kind = ACTION_KIND[s.kind];
    if (!kind || out.has(`msg:${s.messageId}`)) continue;
    // Same subject and day as a calendar evaluation → it's the same thing.
    if ((kind === 'test' || kind === 'assignment') && tests.some((t) => t.dueOn === s.dueOn && s.subjectName && fold(t.subject || t.title).includes(fold(s.subjectName)))) continue;
    add({ dutyKey: `act:${s.messageId}:${s.kind}`, kind, title: s.label, subject: s.subjectName || '', dueOn: s.dueOn, source: 'action' });
  }
  return [...out.values()].sort((a, b) => (a.dueOn ?? '9999').localeCompare(b.dueOn ?? '9999'));
}

// ───────────────────────────── sync ─────────────────────────────

const inflight = new Map<string, Promise<void>>();

export async function linkFor(db: DB, childId: string): Promise<SchoolChildLinkRow | undefined> {
  const [row] = await db.select().from(schoolChildLinks).where(eq(schoolChildLinks.childId, childId)).limit(1);
  return row;
}

export async function markLinkExpired(db: DB, link: SchoolLinkRow) {
  if (link.status === 'expired') return;
  await db.update(schoolLinks).set({ status: 'expired', tokenEnc: null, updatedAt: new Date() }).where(eq(schoolLinks.id, link.id));
  await db.update(schoolChildLinks).set({ lastSyncStatus: 'expired', lastSyncError: 'La conexión con el colegio venció.', updatedAt: new Date() }).where(eq(schoolChildLinks.linkId, link.id));
  await notifyUsers(
    db,
    [link.parentId],
    { type: 'school_link_expired', title: '🏫 La conexión con el colegio venció', body: 'Vuelve a vincular la cuenta del colegio en Pandi para seguir viendo pruebas y tareas.', data: { linkId: link.id } },
    false,
  );
}

async function doSync(db: DB, cl: SchoolChildLinkRow) {
  const [link] = await db.select().from(schoolLinks).where(eq(schoolLinks.id, cl.linkId)).limit(1);
  if (!link) return;
  const token = link.status === 'active' ? unseal(link.tokenEnc) : null;
  if (!token) {
    await db.update(schoolChildLinks).set({ lastSyncStatus: 'expired', lastSyncError: 'La conexión con el colegio venció.', updatedAt: new Date() }).where(eq(schoolChildLinks.childId, cl.childId));
    return;
  }
  try {
    const agenda = await betelAgenda(token, cl.betelProfileId);
    const duties = normalizeAgenda(agenda, todayInTz());
    const keys = duties.map((d) => d.dutyKey);
    await db.delete(schoolDuties).where(and(eq(schoolDuties.childId, cl.childId), keys.length ? notInArray(schoolDuties.dutyKey, keys) : undefined));
    const now = new Date();
    for (const d of duties) {
      await db
        .insert(schoolDuties)
        .values({ ...d, childId: cl.childId, updatedAt: now })
        .onConflictDoUpdate({ target: [schoolDuties.childId, schoolDuties.dutyKey], set: { kind: d.kind, title: d.title, subject: d.subject, dueOn: d.dueOn, source: d.source, updatedAt: now } });
    }
    await db.update(schoolChildLinks).set({ lastSyncAt: now, lastSyncStatus: 'ok', lastSyncError: null, updatedAt: now }).where(eq(schoolChildLinks.childId, cl.childId));
  } catch (e) {
    if (e instanceof BetelExpiredError) return markLinkExpired(db, link);
    const msg = e instanceof ApiError ? e.message : 'No pudimos leer los datos del colegio.';
    // Keep the previous duties; just record the error. lastSyncAt also moves so we don't hammer Betel+.
    await db.update(schoolChildLinks).set({ lastSyncAt: new Date(), lastSyncStatus: 'error', lastSyncError: msg, updatedAt: new Date() }).where(eq(schoolChildLinks.childId, cl.childId));
    if (!(e instanceof ApiError)) console.warn('[school] sync falló', (e as Error)?.name);
  }
}

/**
 * Refreshes the child's duties from Betel+ when older than SYNC_TTL_MS (or `force`). One sync per child at a time.
 * With `waitMs`, gives up waiting (the sync continues) and the caller uses the cached list.
 */
export async function syncChild(db: DB, childId: string, opts: { force?: boolean; waitMs?: number } = {}) {
  if (!betelAvailable()) return;
  const cl = await linkFor(db, childId);
  if (!cl) return;
  const fresh = cl.lastSyncAt && Date.now() - cl.lastSyncAt.getTime() < SYNC_TTL_MS;
  if (fresh && !opts.force && cl.lastSyncStatus !== 'never') return;
  let p = inflight.get(childId);
  if (!p) {
    p = doSync(db, cl).finally(() => inflight.delete(childId));
    inflight.set(childId, p);
  }
  if (opts.waitMs) await Promise.race([p, new Promise((r) => setTimeout(r, opts.waitMs))]);
  else await p;
}

// ───────────────────────────── link helpers ─────────────────────────────

export function sealToken(token: string) {
  return seal(token);
}

export function toSchoolLink(l: SchoolLinkRow, viewerId: string) {
  return { id: l.id, schoolHost: l.schoolHost, usernameHint: l.usernameHint, status: l.status, mine: l.parentId === viewerId, createdAt: l.createdAt.toISOString(), updatedAt: l.updatedAt.toISOString() };
}

export function toChildSchool(child: UserRow, cl: SchoolChildLinkRow | undefined, link: SchoolLinkRow | undefined, pendingRequests: number) {
  return {
    childId: child.id,
    child: toUser(child),
    link: cl ? { linkId: cl.linkId, betelProfileId: cl.betelProfileId, studentName: cl.studentName, courseName: cl.courseName, schoolHost: link?.schoolHost ?? '', status: link?.status ?? 'expired' } : null,
    settings: { gateEnabled: cl?.gateEnabled ?? true, mode: cl?.gateMode ?? 'strict', daysAhead: cl?.daysAhead ?? 2 },
    sync: { lastSyncAt: cl?.lastSyncAt?.toISOString() ?? null, status: cl?.lastSyncStatus ?? 'never', error: cl?.lastSyncError ?? null },
    pendingRequests,
  };
}

export function toDuty(d: SchoolDutyRow, answer: 'done' | 'not_yet' | null) {
  return { key: d.dutyKey, kind: d.kind, title: d.title, subject: d.subject, pandiSubject: pandiSubjectOf(d.subject || d.title), dueOn: d.dueOn, source: d.source, answerToday: answer };
}

export function toCheck(r: SchoolCheckRow, child?: UserRow) {
  return {
    id: r.id,
    childId: r.childId,
    ...(child ? { child: toUser(child) } : {}),
    day: r.day,
    game: r.game,
    items: r.items.map((i) => ({ ...i, pandiSubject: pandiSubjectOf(i.subject || i.title) })),
    mode: r.mode,
    outcome: r.outcome,
    requestStatus: r.requestStatus,
    decisionNote: r.decisionNote,
    createdAt: r.createdAt.toISOString(),
    resolvedAt: r.resolvedAt?.toISOString() ?? null,
  };
}

export async function answersFor(db: DB, childId: string, day: string) {
  const rows = await db.select().from(schoolConfirmations).where(and(eq(schoolConfirmations.childId, childId), eq(schoolConfirmations.day, day)));
  return new Map(rows.map((r) => [r.dutyKey, r.answer]));
}

// ───────────────────────────── kid status ─────────────────────────────

export async function kidSchoolStatus(db: DB, childId: string, opts: { sync?: boolean } = {}) {
  const today = todayInTz();
  const cl = betelAvailable() ? await linkFor(db, childId) : undefined;
  const base = { linked: false, enabled: false, mode: 'strict' as 'strict' | 'remind', daysAhead: 2, window: gateWindow(today, 2), today, needsCheck: false, approvedToday: false, pendingRequest: null as ReturnType<typeof toCheck> | null, gate: [] as ReturnType<typeof toDuty>[], upcoming: [] as ReturnType<typeof toDuty>[], lastSyncAt: null as string | null };
  if (!cl) return base;
  if (opts.sync) await syncChild(db, childId, { waitMs: 6_000 });
  const fresh = (await linkFor(db, childId)) ?? cl;
  const window = gateWindow(today, fresh.daysAhead);
  const duties = await db.select().from(schoolDuties).where(eq(schoolDuties.childId, childId)).orderBy(asc(schoolDuties.dueOn));
  const answers = await answersFor(db, childId, today);
  const checks = await db.select().from(schoolChecks).where(and(eq(schoolChecks.childId, childId), eq(schoolChecks.day, today))).orderBy(desc(schoolChecks.createdAt)).limit(30);
  const approvedToday = checks.some((c) => c.requestStatus === 'approved');
  const pending = checks.find((c) => c.requestStatus === 'pending');
  const gate = duties.filter((d) => GATE_KINDS.includes(d.kind) && d.dueOn && d.dueOn >= window.from && d.dueOn <= window.to);
  const weekEnd = addDaysIso(today, 7);
  const upcoming = duties.filter((d) => !d.dueOn || (d.dueOn >= today && d.dueOn <= weekEnd)).slice(0, 12);
  const enabled = fresh.gateEnabled;
  const needsCheck =
    enabled && !approvedToday && (fresh.gateMode === 'strict' ? gate.some((d) => answers.get(d.dutyKey) !== 'done') : gate.some((d) => !answers.has(d.dutyKey)));
  return {
    ...base,
    linked: true,
    enabled,
    mode: fresh.gateMode,
    daysAhead: fresh.daysAhead,
    window,
    needsCheck,
    approvedToday,
    pendingRequest: pending ? toCheck(pending) : null,
    gate: gate.map((d) => toDuty(d, answers.get(d.dutyKey) ?? null)),
    upcoming: upcoming.map((d) => toDuty(d, answers.get(d.dutyKey) ?? null)),
    lastSyncAt: fresh.lastSyncAt?.toISOString() ?? null,
  };
}

// ───────────────────────────── parent-facing phrases ─────────────────────────────

export function joinEs(items: string[]): string {
  if (items.length <= 1) return items[0] ?? '';
  return `${items.slice(0, -1).join(', ')} y ${items[items.length - 1]}`;
}

type Item = { kind: string; title: string; subject: string; dueOn: string | null };

const topic = (i: Item) => i.subject || i.title;

/** "estudió para Matemática (jueves 12-03)" / "terminó el trabajo de Ciencias (mañana)". */
export function donePhrase(i: Item, today: string) {
  const when = whenLabel(i.dueOn, today);
  return i.kind === 'test' ? `estudió para ${topic(i)} (${when})` : `terminó ${i.subject ? `el trabajo de ${i.subject}` : i.title} (${when})`;
}

export function pendingPhrase(i: Item, today: string) {
  const when = whenLabel(i.dueOn, today);
  return i.kind === 'test' ? `estudiar para ${topic(i)} (${when})` : `${i.subject ? `el trabajo de ${i.subject}` : i.title} (${when})`;
}

export async function childLinksFor(db: DB, childIds: string[]) {
  if (!childIds.length) return new Map<string, SchoolChildLinkRow>();
  const rows = await db.select().from(schoolChildLinks).where(inArray(schoolChildLinks.childId, childIds));
  return new Map(rows.map((r) => [r.childId, r]));
}
