import { and, desc, eq, gt } from 'drizzle-orm';
import type { DB } from '../db/client.js';
import { messages, spamEvents, type RoomRow, type UserRow } from '../db/schema.js';
import { ApiError } from '../lib/errors.js';
import { newId } from '../lib/ids.js';
import { parentIdsOf } from './access.js';
import { notifyUsers } from './push.js';

/** Antispam thresholds, per (sender, room). DB-based so they hold across serverless instances. */
export const ANTISPAM = {
  /** More than `burstMax` messages of any kind in `burstWindowMs` → slow down. */
  burstWindowMs: 10_000,
  burstMax: 6,
  /** More than `mediaMax` stickers/images in `mediaWindowMs`. */
  mediaWindowMs: 10_000,
  mediaMax: 3,
  /** The same text `repeatCount` times in a row within `repeatWindowMs` (the last one is blocked). */
  repeatWindowMs: 60_000,
  repeatCount: 3,
  /** Max cooldown shown for the repeat rule (the text itself stays blocked for the whole window). */
  repeatCooldownMs: 15_000,
  /** `offencesToMute` blocked attempts within `offenceWindowMs` → muted for `muteMs`. */
  offenceWindowMs: 120_000,
  offencesToMute: 3,
  muteMs: 60_000,
} as const;

export type SpamRule = 'burst' | 'repeat' | 'media' | 'muted';

const isMediaKind = (kind: string) => kind === 'image' || kind === 'gif' || kind.includes('sticker') || kind.includes('audio');
const norm = (s: string) =>
  s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ')
    .trim();

export function slowDown(retryAfterSec: number, rule: SpamRule, muted: boolean) {
  const s = Math.max(1, Math.ceil(retryAfterSec));
  return new ApiError(
    429,
    'slow_down',
    muted ? `¡Pausa antispam! 🐢 Mandaste muchos mensajes seguidos. Podrás escribir en ${s} s.` : `¡Más despacio! 🐢 Espera ${s} s`,
    { retryAfterSec: s, rule, muted },
  );
}

/**
 * Throws 429 `slow_down` (details `{ retryAfterSec, rule, muted }`) when the sender is spamming the room.
 * Every blocked attempt is recorded; repeated offences mute the sender for a minute and notify their parents.
 */
export async function assertNotSpamming(db: DB, user: UserRow, room: Pick<RoomRow, 'id' | 'name'>, kind: string, text: string) {
  if (process.env.NODE_ENV === 'test' && !process.env.ANTISPAM_IN_TESTS) return;
  const now = Date.now();

  const [mute] = await db
    .select({ mutedUntil: spamEvents.mutedUntil })
    .from(spamEvents)
    .where(and(eq(spamEvents.userId, user.id), eq(spamEvents.roomId, room.id), gt(spamEvents.mutedUntil, new Date(now))))
    .orderBy(desc(spamEvents.mutedUntil))
    .limit(1);
  if (mute?.mutedUntil) throw slowDown((mute.mutedUntil.getTime() - now) / 1000, 'muted', true);

  const recent = await db
    .select({ kind: messages.kind, body: messages.body, bodyOriginal: messages.bodyOriginal, createdAt: messages.createdAt })
    .from(messages)
    .where(and(eq(messages.roomId, room.id), eq(messages.senderId, user.id), gt(messages.createdAt, new Date(now - ANTISPAM.repeatWindowMs))))
    .orderBy(desc(messages.createdAt))
    .limit(20);

  let rule: SpamRule | null = null;
  let retryMs = 0;
  const burst = recent.filter((m) => now - m.createdAt.getTime() < ANTISPAM.burstWindowMs);
  const media = recent.filter((m) => isMediaKind(m.kind) && now - m.createdAt.getTime() < ANTISPAM.mediaWindowMs);
  if (burst.length >= ANTISPAM.burstMax) {
    rule = 'burst';
    retryMs = ANTISPAM.burstWindowMs - (now - burst[ANTISPAM.burstMax - 1]!.createdAt.getTime());
  } else if (isMediaKind(kind) && media.length >= ANTISPAM.mediaMax) {
    rule = 'media';
    retryMs = ANTISPAM.mediaWindowMs - (now - media[ANTISPAM.mediaMax - 1]!.createdAt.getTime());
  } else if (kind === 'text' && text) {
    const n = norm(text);
    const last = recent.slice(0, ANTISPAM.repeatCount - 1);
    if (last.length === ANTISPAM.repeatCount - 1 && last.every((m) => m.kind === 'text' && norm(m.bodyOriginal ?? m.body) === n)) {
      rule = 'repeat';
      retryMs = Math.min(ANTISPAM.repeatCooldownMs, ANTISPAM.repeatWindowMs - (now - last[last.length - 1]!.createdAt.getTime()));
    }
  }
  if (!rule) return;

  const offences = await db
    .select({ id: spamEvents.id })
    .from(spamEvents)
    .where(and(eq(spamEvents.userId, user.id), eq(spamEvents.roomId, room.id), gt(spamEvents.createdAt, new Date(now - ANTISPAM.offenceWindowMs))));
  const mutedNow = offences.length + 1 >= ANTISPAM.offencesToMute;
  await db.insert(spamEvents).values({ id: newId(), roomId: room.id, userId: user.id, rule, mutedUntil: mutedNow ? new Date(now + ANTISPAM.muteMs) : null });
  if (mutedNow) {
    if (user.role === 'child') {
      const parents = (await parentIdsOf(db, [user.id])).get(user.id) ?? [];
      await notifyUsers(
        db,
        parents,
        {
          type: 'antispam',
          title: '🐢 Antispam activado',
          body: `${user.displayName} mandó muchos mensajes seguidos en "${room.name}" y quedó en pausa 1 minuto.`,
          data: { roomId: room.id, childId: user.id, rule },
        },
        false,
      ).catch(() => {});
    }
    throw slowDown(ANTISPAM.muteMs / 1000, rule, true);
  }
  throw slowDown(retryMs / 1000, rule, false);
}
