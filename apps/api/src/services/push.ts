import { inArray } from 'drizzle-orm';
import * as webpush from 'web-push';
import type { DB } from '../db/client.js';
import { devices, notifications, users } from '../db/schema.js';
import { env } from '../env.js';
import { newId } from '../lib/ids.js';
import { usersBlockedInRoom } from './blocks.js';
import { notificationUrl } from './notification-url.js';

type Role = 'admin' | 'parent' | 'child';

async function rolesOf(db: DB, ids: string[]): Promise<Map<string, Role>> {
  if (!ids.length) return new Map();
  const rows = await db.select({ id: users.id, role: users.role }).from(users).where(inArray(users.id, ids));
  return new Map(rows.map((r) => [r.id, r.role as Role]));
}

/** `data` plus the in-app path to open when tapped (see notification-url.ts). */
const withUrl = (data: Record<string, unknown>, role: Role | undefined) => ({ ...data, url: notificationUrl(data, role ?? 'child') });

export interface PushPayload {
  title: string;
  body: string;
  data?: Record<string, unknown>;
  /** android channel id (app creates: default, alerts, calls, announcements) */
  channelId?: 'default' | 'alerts' | 'calls' | 'announcements';
  priority?: 'default' | 'high';
  /** Same tag ⇒ the new notification replaces the previous one (one per chat, like WhatsApp). */
  tag?: string;
  /**
   * Native only, nothing on screen: wakes the app's background task (also with the app closed) with `data`.
   * Used to play a parent's announcement out loud. Web devices are skipped.
   */
  dataOnly?: boolean;
}

let vapidReady = false;
function ensureVapid() {
  if (vapidReady) return true;
  if (!env.vapidPublic || !env.vapidPrivate) return false;
  webpush.setVapidDetails(env.vapidSubject, env.vapidPublic, env.vapidPrivate);
  vapidReady = true;
  return true;
}

const withTimeout = <T>(p: Promise<T>, ms: number) =>
  Promise.race([p, new Promise<never>((_, rej) => setTimeout(() => rej(new Error('timeout')), ms))]);

/** Sends push notifications (Expo + Web Push) to every device of the given users. Never throws. */
let testSink: ((userIds: string[], payload: PushPayload) => void) | null = null;
/** Tests only: see what would be sent. */
export function capturePush(fn: typeof testSink) {
  testSink = fn;
}

export async function sendPush(db: DB, userIds: string[], payload: PushPayload): Promise<void> {
  // chats an adult paused for a kid don't ring or notify on their phone
  const roomId = payload.data?.roomId;
  if ((payload.data?.type === 'message' || payload.data?.type === 'call') && typeof roomId === 'string') {
    const closed = await usersBlockedInRoom(db, roomId, userIds).catch(() => new Set<string>());
    if (closed.size) userIds = userIds.filter((id) => !closed.has(id));
    if (closed.size && !userIds.length) return;
  }
  testSink?.(userIds, payload);
  if (!env.pushEnabled || env.isTest || !userIds.length) return;
  try {
    const rows = await db.select().from(devices).where(inArray(devices.userId, [...new Set(userIds)]));
    if (!rows.length) return;
    const invalid: string[] = [];
    const roles = await rolesOf(db, [...new Set(rows.map((d) => d.userId))]);
    const dataFor = (userId: string) => withUrl(payload.data ?? {}, roles.get(userId));

    const expo = rows.filter((d) => d.platform === 'expo');
    for (let i = 0; i < expo.length; i += 100) {
      const chunk = expo.slice(i, i + 100);
      const messages = chunk.map((d) =>
        payload.dataOnly
          ? { to: d.token, data: dataFor(d.userId), priority: 'high', _contentAvailable: true }
          : {
        to: d.token,
        title: payload.title,
        body: payload.body,
        data: dataFor(d.userId),
        sound: 'default',
        priority: payload.priority ?? 'high',
        channelId: payload.channelId ?? 'default',
        ...(payload.tag ? { tag: payload.tag, threadIdentifier: payload.tag } : {}),
      });
      try {
        const res = await withTimeout(
          fetch('https://exp.host/--/api/v2/push/send', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Accept: 'application/json',
              ...(env.expoAccessToken ? { Authorization: `Bearer ${env.expoAccessToken}` } : {}),
            },
            body: JSON.stringify(messages),
          }),
          5000,
        );
        const json = (await res.json().catch(() => null)) as { data?: { status: string; details?: { error?: string } }[] } | null;
        json?.data?.forEach((r, idx) => {
          if (r.status !== 'error') return;
          if (r.details?.error === 'DeviceNotRegistered') invalid.push(chunk[idx]!.token);
          // e.g. InvalidCredentials when the EAS project has no FCM V1 key: visible in the logs (never the token)
          else console.warn('[push] expo ticket error', r.details?.error ?? 'unknown', (r as { message?: string }).message ?? '');
        });
        if (!res.ok) console.warn('[push] expo send status', res.status);
      } catch (e) {
        console.warn('[push] expo send failed', (e as Error).message);
      }
    }

    const web = payload.dataOnly ? [] : rows.filter((d) => d.platform === 'web' && d.subscription);
    if (web.length && ensureVapid()) {
      await Promise.allSettled(
        web.map(async (d) => {
          try {
            const body = JSON.stringify({ title: payload.title, body: payload.body, data: dataFor(d.userId), ...(payload.tag ? { tag: payload.tag } : {}) });
            await withTimeout(webpush.sendNotification(d.subscription!, body, { TTL: 3600, urgency: payload.priority === 'high' ? 'high' : 'normal' }), 5000);
          } catch (e) {
            const status = (e as { statusCode?: number }).statusCode;
            if (status === 404 || status === 410) invalid.push(d.token);
          }
        }),
      );
    }

    if (invalid.length) await db.delete(devices).where(inArray(devices.token, invalid));
  } catch (e) {
    console.error('[push] error', e);
  }
}

export interface NotifyInput {
  type: string;
  title: string;
  body: string;
  data?: Record<string, unknown>;
}

/** Writes in-app notifications and optionally pushes them. */
export async function notifyUsers(db: DB, userIds: string[], n: NotifyInput, push: boolean | string[] = true, channel: PushPayload['channelId'] = 'default') {
  const ids = [...new Set(userIds)];
  if (!ids.length) return;
  const roles = await rolesOf(db, ids);
  await db.insert(notifications).values(ids.map((userId) => ({ id: newId(), userId, type: n.type, title: n.title, body: n.body, data: withUrl({ type: n.type, ...(n.data ?? {}) }, roles.get(userId)) })));
  const pushTo = push === true ? ids : Array.isArray(push) ? push : [];
  if (pushTo.length) await sendPush(db, pushTo, { title: n.title, body: n.body, data: { type: n.type, ...(n.data ?? {}) }, channelId: channel, priority: 'high' });
}
