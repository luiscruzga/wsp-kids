import { and, desc, eq, gt, inArray, isNull } from 'drizzle-orm';
import type { DB } from '../db/client.js';
import { alerts, callParticipants, calls, profileChanges, userPresence, users, type ProfileChangeRow, type UserRow } from '../db/schema.js';
import { ApiError, conflict } from '../lib/errors.js';
import { newId } from '../lib/ids.js';
import { zonedParts } from '../lib/time.js';
import { analyze, CATEGORY_LABELS, kidWarning, shouldNotify, type Category } from '../moderation/index.js';
import { approvedFriendIds, childIdsOf, getSettings, parentIdsOf, settingsMap, usersMap } from './access.js';
import { refreshTerms } from './messages.js';
import { notifyUsers } from './push.js';
import { CALL_MAX_AGE_MS } from './rooms.js';
import { toUser } from './serialize.js';

export const NAME_MIN = 2;
export const NAME_MAX_KID = 24;
export const STATUS_MAX = 60;
export const BIO_MAX = 160;

/** Online = some authenticated request in the last 150 s (the app polls /v1/sync every few seconds; last-seen is written once a minute). */
export const ONLINE_WINDOW_MS = 150_000;

const FIELD_LABEL: Record<ProfileChangeRow['field'], string> = { displayName: 'nombre', status: 'estado', bio: 'descripción' };
const SEVERITY_ORDER: Category[] = ['self_harm', 'stranger_danger', 'sexual', 'scam', 'violence', 'personal_info', 'bullying', 'profanity'];

export type StatusExpiry = '1h' | '8h' | 'today' | null;

/** Expiry instant for "se borra en 1 h / 8 h / hoy" (today = midnight in APP_TZ). */
export function statusExpiresAt(expiry: StatusExpiry | undefined, now = new Date()): Date | null {
  if (!expiry) return null;
  if (expiry === '1h') return new Date(now.getTime() + 3_600_000);
  if (expiry === '8h') return new Date(now.getTime() + 8 * 3_600_000);
  const minutesLeft = 24 * 60 - zonedParts(now).minutes;
  const d = new Date(now.getTime() + minutesLeft * 60_000);
  d.setUTCSeconds(0, 0);
  return d;
}

export function toProfileChange(r: ProfileChangeRow, child?: UserRow, decidedBy?: UserRow) {
  return {
    id: r.id,
    childId: r.userId,
    ...(child ? { child: toUser(child) } : {}),
    field: r.field,
    oldValue: r.oldValue,
    newValue: r.newValue,
    status: r.status,
    flagCategories: r.flagCategories ?? [],
    decidedBy: decidedBy ? toUser(decidedBy) : null,
    decidedAt: r.decidedAt?.toISOString() ?? null,
    createdAt: r.createdAt.toISOString(),
  };
}

/**
 * Moderates a profile text written by a kid. Flagged text is never saved: we keep a 'blocked' history row,
 * raise an alert for the kid's parents (like chat messages) and answer 422 with a kind message.
 */
async function moderateKidText(db: DB, child: UserRow, field: ProfileChangeRow['field'], text: string, oldValue: string | null) {
  await refreshTerms(db);
  const mod = analyze(text);
  if (!mod.flagged) return;
  const category = SEVERITY_ORDER.find((c) => mod.categories.includes(c)) ?? mod.categories[0] ?? 'other';
  const severity = mod.severity ?? 'medium';
  await db.insert(profileChanges).values({ id: newId(), userId: child.id, field, oldValue, newValue: text.slice(0, 200), status: 'blocked', flagCategories: mod.categories });
  await db.insert(alerts).values({
    id: newId(),
    childId: child.id,
    category,
    severity,
    excerpt: text.slice(0, 280),
    matchedTerms: mod.hits.map((h) => h.term).slice(0, 20),
    meta: { senderId: child.id, senderName: child.displayName, note: `Intentó ponerlo en su perfil (${FIELD_LABEL[field]})` },
  });
  const parents = (await parentIdsOf(db, [child.id])).get(child.id) ?? [];
  const s = await getSettings(db, child.id);
  const label = CATEGORY_LABELS[category] ?? 'Alerta';
  await notifyUsers(
    db,
    parents,
    { type: 'alert', title: `🔔 ${label} en el perfil`, body: `${child.displayName} intentó escribir algo que revisar en su ${FIELD_LABEL[field]}. No se publicó.`, data: { childId: child.id, category, severity } },
    shouldNotify(severity, s.alertSensitivity),
    'alerts',
  ).catch(() => undefined);
  throw new ApiError(422, 'inappropriate', kidWarning(mod.categories) ?? 'Ese texto no está permitido en Pandi 🙊', { field });
}

export interface ProfilePatch {
  displayName?: string;
  status?: { emoji: string; text: string; expiresIn?: StatusExpiry } | null;
  bio?: string | null;
  showActivity?: boolean;
}

/**
 * Applies a profile edit. Kids: every text goes through moderation; if the parent turned off
 * `canChangeName`, a name change becomes a pending request (returned in `nameRequest`).
 */
export async function applyProfilePatch(db: DB, user: UserRow, input: ProfilePatch) {
  const isKid = user.role === 'child';
  const set: Partial<UserRow> = {};
  const history: { field: ProfileChangeRow['field']; oldValue: string | null; newValue: string | null }[] = [];
  let nameRequest: ProfileChangeRow | null = null;

  const name = input.displayName?.trim().replace(/\s+/g, ' ');
  if (name !== undefined && name !== user.displayName) {
    if (isKid) {
      await moderateKidText(db, user, 'displayName', name, user.displayName);
      const settings = await getSettings(db, user.id);
      if (!settings.canChangeName) {
        nameRequest = await requestNameChange(db, user, name);
      } else {
        set.displayName = name;
        history.push({ field: 'displayName', oldValue: user.displayName, newValue: name });
      }
    } else set.displayName = name;
  }

  if (input.status !== undefined) {
    const old = user.statusEmoji || user.statusText ? `${user.statusEmoji ?? ''} ${user.statusText ?? ''}`.trim() : null;
    if (input.status === null || (!input.status.text.trim() && !input.status.emoji)) {
      Object.assign(set, { statusEmoji: null, statusText: null, statusExpiresAt: null });
      if (old) history.push({ field: 'status', oldValue: old, newValue: null });
    } else {
      const text = input.status.text.trim().replace(/\s+/g, ' ');
      if (isKid && text) await moderateKidText(db, user, 'status', text, old);
      Object.assign(set, { statusEmoji: input.status.emoji || null, statusText: text || null, statusExpiresAt: statusExpiresAt(input.status.expiresIn) });
      const next = `${input.status.emoji} ${text}`.trim();
      if (next !== old) history.push({ field: 'status', oldValue: old, newValue: next });
    }
  }

  if (input.bio !== undefined) {
    const bio = input.bio?.trim() || null;
    if (bio !== (user.bio ?? null)) {
      if (isKid && bio) await moderateKidText(db, user, 'bio', bio, user.bio);
      set.bio = bio;
      history.push({ field: 'bio', oldValue: user.bio, newValue: bio });
    }
  }

  if (input.showActivity !== undefined) set.showActivity = input.showActivity;

  let updated = user;
  if (Object.keys(set).length) {
    [updated] = (await db.update(users).set({ ...set, updatedAt: new Date() }).where(eq(users.id, user.id)).returning()) as [UserRow];
  }
  if (isKid && history.length) {
    await db.insert(profileChanges).values(history.map((h) => ({ id: newId(), userId: user.id, field: h.field, oldValue: h.oldValue, newValue: h.newValue, status: 'applied' as const })));
  }
  return { user: updated, nameRequest };
}

/** One pending request at a time: a new one replaces the text of the previous one. Notifies parents. */
async function requestNameChange(db: DB, child: UserRow, name: string) {
  const [pending] = await db
    .select()
    .from(profileChanges)
    .where(and(eq(profileChanges.userId, child.id), eq(profileChanges.field, 'displayName'), eq(profileChanges.status, 'pending')))
    .limit(1);
  let row: ProfileChangeRow;
  if (pending) {
    [row] = (await db.update(profileChanges).set({ newValue: name, createdAt: new Date() }).where(eq(profileChanges.id, pending.id)).returning()) as [ProfileChangeRow];
  } else {
    [row] = (await db.insert(profileChanges).values({ id: newId(), userId: child.id, field: 'displayName', oldValue: child.displayName, newValue: name, status: 'pending' }).returning()) as [ProfileChangeRow];
  }
  const parents = (await parentIdsOf(db, [child.id])).get(child.id) ?? [];
  await notifyUsers(db, parents, {
    type: 'profile_name_request',
    title: `✏️ ${child.displayName} quiere cambiar su nombre`,
    body: `Pide llamarse "${name}". Puedes aprobarlo o rechazarlo en su perfil.`,
    data: { childId: child.id, changeId: row.id },
  }).catch(() => undefined);
  return row;
}

export async function pendingNameRequest(db: DB, childId: string) {
  const [row] = await db
    .select()
    .from(profileChanges)
    .where(and(eq(profileChanges.userId, childId), eq(profileChanges.field, 'displayName'), eq(profileChanges.status, 'pending')))
    .orderBy(desc(profileChanges.createdAt))
    .limit(1);
  return row ?? null;
}

export async function resolveNameRequest(db: DB, parent: UserRow, change: ProfileChangeRow, approve: boolean) {
  if (change.status !== 'pending') throw conflict('Esta solicitud ya fue respondida');
  const now = new Date();
  const [row] = (await db
    .update(profileChanges)
    .set({ status: approve ? 'approved' : 'rejected', decidedBy: parent.id, decidedAt: now })
    .where(and(eq(profileChanges.id, change.id), eq(profileChanges.status, 'pending')))
    .returning()) as [ProfileChangeRow | undefined];
  if (!row) throw conflict('Esta solicitud ya fue respondida');
  if (approve && row.newValue) await db.update(users).set({ displayName: row.newValue, updatedAt: now }).where(eq(users.id, row.userId));
  await notifyUsers(db, [row.userId], {
    type: approve ? 'profile_name_approved' : 'profile_name_rejected',
    title: approve ? '¡Listo! Tu nuevo nombre ya está ✨' : 'Tu nombre se queda como estaba',
    body: approve ? `Ahora te llamas "${row.newValue}".` : 'Tus papás prefirieron que no lo cambies por ahora. Puedes conversarlo con ellos 💛',
    data: { changeId: row.id },
  }).catch(() => undefined);
  return row;
}

// ───────────────────────────── Presence ─────────────────────────────

export interface PresenceActivity {
  kind: 'call' | 'playing' | 'learning';
  label: string | null;
  callKind?: 'voice' | 'video';
  since: string;
}

export interface PresenceDTO {
  userId: string;
  online: boolean;
  lastSeenAt: string | null;
  activity: PresenceActivity | null;
}

/** Ids whose presence `viewer` may see: kids → approved friends (+ self); parents → own children; admin → none by default. */
export async function visiblePresenceIds(db: DB, viewer: UserRow): Promise<{ ids: string[]; asParent: Set<string> }> {
  if (viewer.role === 'child') {
    const adults = (await parentIdsOf(db, [viewer.id])).get(viewer.id) ?? []; // family: their own adults
    return { ids: [viewer.id, ...adults, ...(await approvedFriendIds(db, viewer.id))], asParent: new Set([viewer.id]) };
  }
  const kids = await childIdsOf(db, viewer.id);
  return { ids: kids, asParent: new Set(kids) };
}

export async function presenceFor(db: DB, viewer: UserRow, ids: string[], now = Date.now()): Promise<PresenceDTO[]> {
  if (!ids.length) return [];
  const { asParent } = await visiblePresenceIds(db, viewer);
  const umap = await usersMap(db, ids);
  const kids = [...umap.values()].filter((u) => u.role === 'child').map((u) => u.id);
  const smap = await settingsMap(db, kids);
  const acts = await db.select().from(userPresence).where(and(inArray(userPresence.userId, ids), gt(userPresence.expiresAt, new Date(now))));
  const amap = new Map(acts.map((a) => [a.userId, a]));
  const inCall = await db
    .select({ userId: callParticipants.userId, kind: calls.kind, joinedAt: callParticipants.joinedAt })
    .from(callParticipants)
    .innerJoin(calls, eq(calls.id, callParticipants.callId))
    .where(
      and(
        inArray(callParticipants.userId, ids),
        isNull(callParticipants.leftAt),
        eq(callParticipants.hidden, false),
        isNull(calls.endedAt),
        gt(calls.startedAt, new Date(now - CALL_MAX_AGE_MS)),
      ),
    );
  const cmap = new Map(inCall.map((c) => [c.userId, c]));

  const out: PresenceDTO[] = [];
  for (const id of ids) {
    const u = umap.get(id);
    if (!u) continue;
    const online = !!u.lastSeenAt && now - u.lastSeenAt.getTime() < ONLINE_WINDOW_MS;
    const s = smap.get(id);
    const shares = asParent.has(id) || (u.showActivity && (s?.shareActivity ?? true));
    let activity: PresenceActivity | null = null;
    if (shares) {
      const a = amap.get(id);
      const call = online ? cmap.get(id) : undefined;
      if (call) activity = { kind: 'call', callKind: call.kind, label: a?.kind === 'playing' ? a.label : null, since: call.joinedAt.toISOString() };
      else if (a) activity = { kind: a.kind, label: a.label, since: a.startedAt.toISOString() };
    }
    out.push({ userId: id, online, lastSeenAt: u.lastSeenAt?.toISOString() ?? null, activity });
  }
  return out;
}

export async function setActivity(db: DB, user: UserRow, activity: { kind: 'playing' | 'learning'; label?: string | null; ttlMinutes?: number } | null) {
  if (!activity) {
    await db.delete(userPresence).where(eq(userPresence.userId, user.id));
    return;
  }
  let label = activity.label?.trim().replace(/\s+/g, ' ') || null;
  if (label) {
    await refreshTerms(db);
    if (analyze(label).flagged) label = null; // never show flagged text to friends; activity stays generic
  }
  const now = new Date();
  const expiresAt = new Date(now.getTime() + (activity.ttlMinutes ?? 3) * 60_000);
  const [cur] = await db.select().from(userPresence).where(eq(userPresence.userId, user.id)).limit(1);
  const same = cur && cur.kind === activity.kind && cur.label === label;
  await db
    .insert(userPresence)
    .values({ userId: user.id, kind: activity.kind, label, startedAt: now, updatedAt: now, expiresAt })
    .onConflictDoUpdate({ target: userPresence.userId, set: { kind: activity.kind, label, updatedAt: now, expiresAt, ...(same ? {} : { startedAt: now }) } });
}
