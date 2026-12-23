import { and, desc, eq, gt, inArray, sql } from 'drizzle-orm';
import type { DB } from '../db/client.js';
import { messages, pollVotes, polls, rooms, type ChildSettingsRow, type MessageEdit, type MessageReaction, type MessageRow, type PollOption, type UserRow } from '../db/schema.js';
import { ApiError, badRequest, conflict, disabled, forbidden, notFound } from '../lib/errors.js';
import { newId } from '../lib/ids.js';
import { analyze, kidWarning, severityRank, type Category, type Severity } from '../moderation/index.js';
import { isFamilyRoom, roomMemberIds, usersMap } from './access.js';
import { assertNotSpamming } from './antispam.js';
import { assertKidCanUse, createModerationAlerts, refreshTerms } from './messages.js';
import { sendPush } from './push.js';
import { pollClosed, previewOf, toMessage, type PollInfo } from './serialize.js';

/** Edits are allowed for 15 minutes after sending, at most 10 times. */
export const EDIT_WINDOW_MS = 15 * 60_000;
export const MAX_EDITS = 10;
/** Buzz ("zumbido") limits per sender and room. */
export const BUZZ = { cooldownMs: 30_000, hourlyMax: 10 } as const;

/** Buzz styles: each one is a different animation in the app (features/chat-extras/buzz-styles). */
export const BUZZ_STYLES = {
  clasico: { verb: 'te mandó un zumbido', emoji: '📳' },
  globo: { verb: 'te lanzó un globo de agua', emoji: '💦' },
  pastel: { verb: 'te tiró un pastelazo', emoji: '🥧' },
  nieve: { verb: 'te lanzó una bola de nieve', emoji: '❄️' },
  almohada: { verb: 'te dio un almohadazo', emoji: '🪶' },
  confeti: { verb: 'te tiró confeti', emoji: '🎉' },
  besos: { verb: 'te mandó besos y abrazos', emoji: '💖' },
  burbujas: { verb: 'te sopló burbujas', emoji: '🫧' },
} as const;
export type BuzzStyle = keyof typeof BUZZ_STYLES;
export const BUZZ_STYLE_IDS = Object.keys(BUZZ_STYLES) as [BuzzStyle, ...BuzzStyle[]];
export const POLL_LIMITS = { minOptions: 2, maxOptions: 8, questionMax: 140, optionMax: 80, maxDays: 30 } as const;

type Ctx = { origin: string };

/** Loads poll rows + votes for the `poll` messages in `rows`, adding voters to `umap`. */
export async function loadPolls(db: DB, rows: MessageRow[], umap: Map<string, UserRow>) {
  const ids = rows.filter((m) => m.kind === 'poll').map((m) => m.id);
  const out = new Map<string, PollInfo>();
  if (!ids.length) return out;
  const prow = await db.select().from(polls).where(inArray(polls.messageId, ids));
  const vrows = await db.select().from(pollVotes).where(inArray(pollVotes.messageId, ids));
  const missing = vrows.map((v) => v.userId).filter((id) => !umap.has(id));
  if (missing.length) for (const [id, u] of await usersMap(db, missing)) umap.set(id, u);
  for (const p of prow) out.set(p.messageId, { poll: p, votes: vrows.filter((v) => v.messageId === p.messageId) });
  return out;
}

export async function serializeOne(db: DB, m: MessageRow, viewer: UserRow, origin: string) {
  const replies = await loadReplies(db, [m]);
  const umap = await usersMap(db, [m.senderId ?? '', viewer.id, ...[...replies.values()].map((q) => q.senderId ?? '')]);
  const pollsMap = await loadPolls(db, [m], umap);
  return toMessage(m, { origin, users: umap, games: new Map(), viewerId: viewer.id, polls: pollsMap, replies });
}

/** Quoted messages of the replies in `rows` (only from the same room). */
export async function loadReplies(db: DB, rows: MessageRow[]) {
  const byRoom = new Map<string, Set<string>>();
  for (const m of rows) if (m.replyToId) (byRoom.get(m.roomId) ?? byRoom.set(m.roomId, new Set()).get(m.roomId)!).add(m.replyToId);
  const out = new Map<string, MessageRow>();
  for (const [roomId, ids] of byRoom) {
    const found = await db.select().from(messages).where(and(eq(messages.roomId, roomId), inArray(messages.id, [...ids])));
    for (const q of found) out.set(q.id, q);
  }
  return out;
}

// ───────────── reactions (one per person, like WhatsApp) ─────────────

const NO_REACTIONS = new Set(['system', 'call', 'parent_notice', 'buzz']);
export const REACTION_STICKERS = ['wave', 'heart', 'lol', 'gg', 'party', 'cool', 'thumbs', 'star', 'fire', 'sleep', 'hug', 'wow'] as const;

export async function setReaction(
  db: DB,
  user: UserRow,
  roomId: string,
  messageId: string,
  input: { kind: MessageReaction['kind']; value: string },
  { origin, verifyGif }: Ctx & { verifyGif: (id: string) => Promise<boolean> },
) {
  const { room } = await memberRoom(db, roomId, user.id);
  const m = await messageInRoom(db, roomId, messageId);
  if (m.deletedAt || NO_REACTIONS.has(m.kind) || (m.hiddenFor ?? []).includes(user.id)) throw notFound('Mensaje');
  await assertKidCanUse(db, user, { family: await isFamilyRoom(db, room) });
  if (input.kind === 'sticker' && !(REACTION_STICKERS as readonly string[]).includes(input.value)) throw badRequest('Sticker inválido');
  if (input.kind === 'gif' && !(await verifyGif(input.value))) throw badRequest('Ese GIF no está disponible');
  const prev = (m.reactions ?? []).find((r) => r.userId === user.id);
  const reaction: MessageReaction = { userId: user.id, kind: input.kind, value: input.value, at: new Date().toISOString() };
  // atomic: drop my previous reaction and add the new one in the same UPDATE (no lost reactions when two people react at once)
  const [updated] = await db
    .update(messages)
    .set({
      reactions: sql`(select coalesce(jsonb_agg(r), '[]'::jsonb) from jsonb_array_elements(${messages.reactions}) r where r->>'userId' <> ${user.id}) || ${JSON.stringify([reaction])}::jsonb`,
      updatedAt: new Date(),
    })
    .where(eq(messages.id, m.id))
    .returning();
  // "Sofía reaccionó 😂 a tu mensaje" (only the first time / when it changes, never to yourself)
  if (m.senderId && m.senderId !== user.id && (!prev || prev.value !== input.value)) {
    const what = input.kind === 'emoji' ? input.value : input.kind === 'gif' ? 'con un GIF' : 'con un sticker';
    await sendPush(db, [m.senderId], { title: `${user.displayName} · ${room.emoji} ${room.name}`, body: `Reaccionó ${what} a: ${previewOf(m).slice(0, 80)}`, data: { type: 'message', roomId }, channelId: 'default' }).catch(() => {});
  }
  return { message: await serializeOne(db, updated!, user, origin) };
}

export async function removeReaction(db: DB, user: UserRow, roomId: string, messageId: string, { origin }: Ctx) {
  await memberRoom(db, roomId, user.id);
  const m = await messageInRoom(db, roomId, messageId);
  if (m.deletedAt) throw notFound('Mensaje');
  const [updated] = await db
    .update(messages)
    .set({
      reactions: sql`(select coalesce(jsonb_agg(r), '[]'::jsonb) from jsonb_array_elements(${messages.reactions}) r where r->>'userId' <> ${user.id})`,
      updatedAt: new Date(),
    })
    .where(eq(messages.id, m.id))
    .returning();
  return { message: await serializeOne(db, updated!, user, origin) };
}

async function memberRoom(db: DB, roomId: string, userId: string) {
  const [room] = await db.select().from(rooms).where(eq(rooms.id, roomId)).limit(1);
  if (!room) throw notFound('Sala');
  const memberIds = await roomMemberIds(db, roomId);
  if (!memberIds.includes(userId)) throw notFound('Sala');
  return { room, memberIds };
}

async function messageInRoom(db: DB, roomId: string, messageId: string) {
  const [m] = await db.select().from(messages).where(and(eq(messages.id, messageId), eq(messages.roomId, roomId))).limit(1);
  if (!m) throw notFound('Mensaje');
  return m;
}

/** Same moderation as new messages: masks when needed (personal info always; bad words if maskBadWords). */
function moderate(text: string, settings: ChildSettingsRow | undefined) {
  const mod = analyze(text);
  const maskNeeded = mod.flagged && (mod.categories.includes('personal_info') || (settings?.maskBadWords ?? true));
  const masked = maskNeeded && mod.maskedChanged;
  return { mod, body: masked ? mod.masked : text, masked };
}

const maxSeverity = (a: Severity | null | undefined, b: Severity | null | undefined): Severity | null => {
  const order: Severity[] = ['low', 'medium', 'high'];
  const ia = a ? order.indexOf(a) : -1;
  const ib = b ? order.indexOf(b) : -1;
  return ia < 0 && ib < 0 ? null : order[Math.max(ia, ib)]!;
};

// ───────────── Edit / delete ─────────────

export async function editMessage(db: DB, user: UserRow, roomId: string, messageId: string, newBody: string, { origin }: Ctx) {
  const { room, memberIds } = await memberRoom(db, roomId, user.id);
  const m = await messageInRoom(db, roomId, messageId);
  if (m.deletedAt) throw notFound('Mensaje');
  if (m.senderId !== user.id) throw forbidden('Solo puedes editar tus propios mensajes');
  if (m.kind !== 'text') throw badRequest('Solo se pueden editar mensajes de texto');
  if (Date.now() - m.createdAt.getTime() > EDIT_WINDOW_MS) throw conflict('Ya pasaron 15 minutos: este mensaje no se puede editar ✏️');
  if ((m.edits?.length ?? 0) >= MAX_EDITS) throw conflict('Ya editaste este mensaje muchas veces');
  const settings = await assertKidCanUse(db, user, { family: await isFamilyRoom(db, room) });
  const text = newBody.trim();
  if (!text) throw badRequest('El mensaje está vacío');
  if (text === (m.bodyOriginal ?? m.body)) {
    return { message: await serializeOne(db, m, user, origin), moderation: { flagged: false, categories: [], masked: false, warning: null } };
  }

  await refreshTerms(db);
  const { mod, body, masked } = moderate(text, settings);
  const now = new Date();
  const edits: MessageEdit[] = [...(m.edits ?? []), { body: m.body, bodyOriginal: m.bodyOriginal, flagged: m.flagged, at: now.toISOString() }];
  const [updated] = await db
    .update(messages)
    .set({
      body,
      bodyOriginal: masked ? text : null,
      // once flagged, always flagged: parents keep the signal even if the kid "fixes" the text
      flagged: m.flagged || mod.flagged,
      flagCategories: [...new Set([...(m.flagCategories ?? []), ...mod.categories])],
      severity: Math.max(m.severity, mod.severity ? severityRank(mod.severity) : 0),
      editedAt: now,
      updatedAt: now,
      edits,
    })
    .where(eq(messages.id, m.id))
    .returning();
  if (mod.flagged) {
    await createModerationAlerts(db, updated!, user, room.name, memberIds, mod.categories, mod.severity!, mod.hits.map((h) => h.term), text).catch((e) => console.warn('[edit] alerts', e));
  }
  return {
    message: await serializeOne(db, updated!, user, origin),
    moderation: { flagged: mod.flagged, categories: mod.categories, masked, warning: mod.flagged ? kidWarning(mod.categories) : null },
  };
}

const DELETABLE = new Set(['text', 'image', 'game', 'sticker', 'poll', 'buzz', 'skin', 'arcade', 'link', 'voice', 'gif', 'announcement']);

export async function deleteMessage(db: DB, user: UserRow, roomId: string, messageId: string, scope: 'all' | 'me', { origin }: Ctx) {
  await memberRoom(db, roomId, user.id);
  const m = await messageInRoom(db, roomId, messageId);
  if (scope === 'me') {
    if (!(m.hiddenFor ?? []).includes(user.id)) {
      await db.update(messages).set({ hiddenFor: [...(m.hiddenFor ?? []), user.id] }).where(eq(messages.id, m.id));
    }
    return { ok: true as const, message: null };
  }
  if (m.senderId !== user.id) throw forbidden('Solo puedes eliminar para todos tus propios mensajes');
  if (!DELETABLE.has(m.kind) && !m.kind.includes('sticker') && !m.kind.includes('audio')) throw badRequest('Este mensaje no se puede eliminar');
  if (m.deletedAt) return { ok: true as const, message: await serializeOne(db, m, user, origin) };
  const now = new Date();
  // Content is kept (body, media, poll) so parents and admins can still review it.
  const [updated] = await db.update(messages).set({ deletedAt: now, deletedBy: user.id, updatedAt: now }).where(eq(messages.id, m.id)).returning();
  if (m.kind === 'poll') await db.update(polls).set({ closedAt: now }).where(eq(polls.messageId, m.id));
  return { ok: true as const, message: await serializeOne(db, updated!, user, origin) };
}

// ───────────── Polls ─────────────

export interface PollInput {
  question: string;
  options: string[];
  multiple: boolean;
  anonymous: boolean;
  closesAt?: string;
  clientId?: string;
}

export async function createPoll(db: DB, user: UserRow, roomId: string, input: PollInput, { origin }: Ctx) {
  const { room, memberIds } = await memberRoom(db, roomId, user.id);
  const settings = await assertKidCanUse(db, user, { family: await isFamilyRoom(db, room) });
  const question = input.question.trim();
  const options = input.options.map((o) => o.trim()).filter(Boolean);
  if (!question) throw badRequest('Escribe la pregunta');
  if (options.length < POLL_LIMITS.minOptions) throw badRequest('Agrega al menos 2 opciones');
  if (new Set(options.map((o) => o.toLowerCase())).size !== options.length) throw badRequest('Hay opciones repetidas');
  let closesAt: Date | null = null;
  if (input.closesAt) {
    closesAt = new Date(input.closesAt);
    if (closesAt.getTime() <= Date.now() + 60_000) throw badRequest('La hora de cierre debe ser en el futuro');
    if (closesAt.getTime() > Date.now() + POLL_LIMITS.maxDays * 86_400_000) throw badRequest('La encuesta puede durar como máximo 30 días');
  }

  await assertNotSpamming(db, user, room, 'poll', '');
  await refreshTerms(db);
  const results = [question, ...options].map((t) => moderate(t, settings));
  const flagged = results.some((r) => r.mod.flagged);
  const anyMasked = results.some((r) => r.masked);
  const categories = [...new Set(results.flatMap((r) => r.mod.categories))] as Category[];
  const severity = results.reduce<Severity | null>((acc, r) => maxSeverity(acc, r.mod.severity), null);
  const originalText = `${question}\n${options.map((o) => `• ${o}`).join('\n')}`;
  const pollOptions: PollOption[] = results.slice(1).map((r, i) => ({ id: `o${i + 1}`, text: r.body }));

  const meta = input.clientId ? { clientId: input.clientId } : null;
  const [msg] = await db
    .insert(messages)
    .values({
      id: newId(),
      roomId,
      senderId: user.id,
      kind: 'poll',
      body: results[0]!.body,
      bodyOriginal: anyMasked ? originalText : null,
      meta,
      flagged,
      flagCategories: categories,
      severity: severity ? severityRank(severity) : 0,
    })
    .returning();
  await db.insert(polls).values({ messageId: msg!.id, roomId, creatorId: user.id, question: results[0]!.body, options: pollOptions, multiple: input.multiple, anonymous: input.anonymous, closesAt });
  await db.update(rooms).set({ updatedAt: msg!.createdAt }).where(eq(rooms.id, roomId));

  const tasks: Promise<unknown>[] = [];
  if (flagged && severity) {
    const terms = results.flatMap((r) => r.mod.hits.map((h) => h.term));
    tasks.push(createModerationAlerts(db, msg!, user, room.name, memberIds, categories, severity, terms, originalText));
  }
  tasks.push(
    sendPush(db, memberIds.filter((id) => id !== user.id), {
      title: `${user.displayName} · ${room.emoji} ${room.name}`,
      body: `📊 Encuesta: ${results[0]!.body.slice(0, 100)}`,
      data: { type: 'message', roomId },
      channelId: 'default',
    }),
  );
  await Promise.allSettled(tasks);
  return {
    message: await serializeOne(db, msg!, user, origin),
    moderation: { flagged, categories, masked: anyMasked, warning: flagged ? kidWarning(categories) : null },
  };
}

async function pollInRoom(db: DB, roomId: string, messageId: string) {
  const m = await messageInRoom(db, roomId, messageId);
  const [p] = await db.select().from(polls).where(eq(polls.messageId, messageId)).limit(1);
  if (m.kind !== 'poll' || !p) throw notFound('Encuesta');
  return { m, p };
}

export async function votePoll(db: DB, user: UserRow, roomId: string, messageId: string, optionIds: string[], { origin }: Ctx) {
  const { room } = await memberRoom(db, roomId, user.id);
  const { m, p } = await pollInRoom(db, roomId, messageId);
  if (m.deletedAt || pollClosed(p)) throw conflict('La encuesta está cerrada 🔒');
  await assertKidCanUse(db, user, { family: await isFamilyRoom(db, room) });
  const ids = [...new Set(optionIds)];
  const valid = new Set(p.options.map((o) => o.id));
  if (ids.some((id) => !valid.has(id))) throw badRequest('Opción inválida');
  if (!p.multiple && ids.length > 1) throw badRequest('En esta encuesta se elige solo una opción');
  await db.delete(pollVotes).where(and(eq(pollVotes.messageId, m.id), eq(pollVotes.userId, user.id)));
  if (ids.length) await db.insert(pollVotes).values(ids.map((optionId) => ({ messageId: m.id, optionId, userId: user.id })));
  const [updated] = await db.update(messages).set({ updatedAt: new Date() }).where(eq(messages.id, m.id)).returning();
  return serializeOne(db, updated!, user, origin);
}

export async function closePoll(db: DB, user: UserRow, roomId: string, messageId: string, { origin }: Ctx) {
  await memberRoom(db, roomId, user.id);
  const { m, p } = await pollInRoom(db, roomId, messageId);
  if (p.creatorId !== user.id) throw forbidden('Solo quien creó la encuesta puede cerrarla');
  const now = new Date();
  if (!pollClosed(p)) await db.update(polls).set({ closedAt: now }).where(eq(polls.messageId, m.id));
  const [updated] = await db.update(messages).set({ updatedAt: now }).where(eq(messages.id, m.id)).returning();
  return serializeOne(db, updated!, user, origin);
}

// ───────────── Buzz ("zumbido") ─────────────

export async function sendBuzz(db: DB, user: UserRow, roomId: string, clientId: string | undefined, { origin }: Ctx, style: BuzzStyle = 'clasico') {
  const { room, memberIds } = await memberRoom(db, roomId, user.id);
  const settings = await assertKidCanUse(db, user, { family: await isFamilyRoom(db, room) });
  if (settings && !settings.canBuzz) throw disabled('Tus papás desactivaron los zumbidos 📳');
  const now = Date.now();
  const recent = await db
    .select({ createdAt: messages.createdAt })
    .from(messages)
    .where(and(eq(messages.roomId, roomId), eq(messages.senderId, user.id), eq(messages.kind, 'buzz'), gt(messages.createdAt, new Date(now - 3_600_000))))
    .orderBy(desc(messages.createdAt))
    .limit(BUZZ.hourlyMax);
  const last = recent[0];
  if (last && now - last.createdAt.getTime() < BUZZ.cooldownMs) {
    const s = Math.ceil((BUZZ.cooldownMs - (now - last.createdAt.getTime())) / 1000);
    throw new ApiError(429, 'rate_limited', `¡Un zumbido a la vez! 📳 Espera ${s} s`, { retryAfterSec: s });
  }
  if (recent.length >= BUZZ.hourlyMax) {
    const s = Math.ceil((3_600_000 - (now - recent[BUZZ.hourlyMax - 1]!.createdAt.getTime())) / 1000);
    throw new ApiError(429, 'rate_limited', `Ya mandaste ${BUZZ.hourlyMax} zumbidos esta hora. ¡Descansa un ratito! 📳`, { retryAfterSec: s });
  }
  const [msg] = await db
    .insert(messages)
    .values({
      id: newId(),
      roomId,
      senderId: user.id,
      kind: 'buzz',
      body: style === 'clasico' ? `${user.displayName} mandó un zumbido` : `${user.displayName} ${BUZZ_STYLES[style].verb.replace(/^te /, '')} ${BUZZ_STYLES[style].emoji}`,
      meta: { ...(clientId ? { clientId } : {}), ...(style !== 'clasico' ? { buzzStyle: style } : {}) },
    })
    .returning();
  await db.update(rooms).set({ updatedAt: msg!.createdAt }).where(eq(rooms.id, roomId));
  await sendPush(db, memberIds.filter((id) => id !== user.id), {
    title: `${user.displayName} · ${room.emoji} ${room.name}`,
    body: `${BUZZ_STYLES[style].emoji} ¡${user.displayName} ${BUZZ_STYLES[style].verb}!`,
    data: { type: 'message', roomId },
    channelId: 'default',
  }).catch(() => {});
  return { message: await serializeOne(db, msg!, user, origin) };
}

