/**
 * Native push (Expo push service → FCM). Web push lives in push.web.ts.
 * Notifications are what lets parents get alerts while the app is in the background.
 */
import Constants from 'expo-constants';
import * as Device from 'expo-device';
import * as Notifications from 'expo-notifications';
import { router } from 'expo-router';
import * as TaskManager from 'expo-task-manager';
import { AppState, Platform } from 'react-native';

import { playAnnouncement, setInCallProbe, trace } from '@/features/announcements/player';

import { api } from './api';
import type { LiveAnnouncement } from './api-types';
import { prefs } from './storage';

/** Screen the user is on (kept by GlobalEffects): taps and foreground banners depend on it. */
let currentPath = '';
export function setCurrentPath(p: string) {
  currentPath = p;
}

// comunicados: don't fight a call for audio focus
setInCallProbe(() => currentPath.startsWith('/app/call/'));

const roomOf = (data: unknown) => (data && typeof (data as { roomId?: unknown }).roomId === 'string' ? (data as { roomId: string }).roomId : null);

Notifications.setNotificationHandler({
  handleNotification: async (n) => {
    // comunicado: the app is open, so AnnouncementCenter is already playing it with its own banner
    if (n.request.content.data?.type === 'announcement') return { shouldShowBanner: false, shouldShowList: true, shouldPlaySound: false, shouldSetBadge: true };
    // a message for the chat that's open right now: it's already on screen, no banner or sound
    const roomId = roomOf(n.request.content.data);
    const here = !!roomId && currentPath === `/app/chats/${roomId}` && n.request.content.data?.type !== 'call';
    // like WhatsApp: one notification per chat (the server already sends "3 mensajes nuevos" with the last lines)
    if (roomId && n.request.content.data?.type === 'message') await dismissRoom(roomId, n.request.identifier);
    return { shouldShowBanner: !here, shouldShowList: !here, shouldPlaySound: !here, shouldSetBadge: true };
  },
});

/**
 * With the app in the background or closed, Android shows each push on its own. This task runs on every push and
 * leaves only the newest notification of each chat (it carries the summary of all the unread messages).
 */
const COLLAPSE_TASK = 'pandi-collapse-chat-notifications';
export async function collapseChatNotifications() {
  try {
    const shown = await Notifications.getPresentedNotificationsAsync();
    const newest = new Map<string, { id: string; date: number }>();
    for (const n of shown) {
      const roomId = n.request.content.data?.type === 'message' ? roomOf(n.request.content.data) : null;
      if (!roomId) continue;
      const cur = newest.get(roomId);
      if (!cur || n.date > cur.date) newest.set(roomId, { id: n.request.identifier, date: n.date });
    }
    await Promise.all(
      shown
        .filter((n) => {
          const roomId = n.request.content.data?.type === 'message' ? roomOf(n.request.content.data) : null;
          return roomId && newest.get(roomId)!.id !== n.request.identifier;
        })
        .map((n) => Notifications.dismissNotificationAsync(n.request.identifier)),
    );
  } catch {
    /* not supported */
  }
}
/** The comunicado carried by a data-only push (`data.dropIn`), whatever shape the task payload has. */
function dropInOf(payload: unknown): LiveAnnouncement | null {
  const p = payload as { data?: Record<string, unknown> } | undefined;
  const raw = p?.data;
  if (!raw) return null;
  let data: Record<string, unknown> = raw;
  for (const k of ['dataString', 'body']) {
    if (typeof raw[k] === 'string') {
      try {
        data = { ...data, ...JSON.parse(raw[k] as string) };
      } catch {
        /* not JSON */
      }
    }
  }
  let drop = data.dropIn as LiveAnnouncement | string | undefined;
  if (typeof drop === 'string') {
    try {
      drop = JSON.parse(drop) as LiveAnnouncement;
    } catch {
      drop = undefined;
    }
  }
  return data.type === 'announcement' && drop && typeof drop === 'object' && typeof drop.id === 'string' ? drop : null;
}

if (Platform.OS === 'android') {
  TaskManager.defineTask(COLLAPSE_TASK, async ({ data }) => {
    // comunicado ("drop in"): play it out loud now, also with the app in the background or closed
    const drop = dropInOf({ data });
    if (drop) {
      trace(`push de comunicado recibido (${AppState.currentState})`);
      return playAnnouncement(drop);
    }
    if (JSON.stringify(data ?? {}).includes('announcement')) trace(`push de comunicado sin datos para reproducir: ${Object.keys((data as object) ?? {}).join(',')}`);
    // give the system a moment to put the new one in the tray
    await new Promise((r) => setTimeout(r, 600));
    await collapseChatNotifications();
  });
  Notifications.registerTaskAsync(COLLAPSE_TASK).catch(() => {});
}

/** Clears the tray notifications of a room once it's open (they're read now), except `keep`. */
async function dismissRoom(roomId: string, keep?: string) {
  try {
    const shown = await Notifications.getPresentedNotificationsAsync();
    await Promise.all(shown.filter((n) => roomOf(n.request.content.data) === roomId && n.request.identifier !== keep).map((n) => Notifications.dismissNotificationAsync(n.request.identifier)));
  } catch {
    /* not supported */
  }
}

export async function ensureChannels() {
  if (Platform.OS !== 'android') return;
  await Notifications.setNotificationChannelAsync('default', {
    name: 'Mensajes',
    importance: Notifications.AndroidImportance.HIGH,
    vibrationPattern: [0, 200, 120, 200],
    lightColor: '#FF6B3D',
  });
  await Notifications.setNotificationChannelAsync('alerts', {
    name: 'Alertas para papás',
    description: 'Malas palabras, temas sospechosos y botón de ayuda',
    importance: Notifications.AndroidImportance.MAX,
    vibrationPattern: [0, 400, 200, 400],
    lightColor: '#F2384B',
  });
  await Notifications.setNotificationChannelAsync('announcements', {
    name: 'Comunicados de la familia',
    description: 'Avisos que tus papás mandan para que se escuchen en voz alta',
    importance: Notifications.AndroidImportance.MAX,
    vibrationPattern: [0, 300, 150, 300, 150, 300],
    lightColor: '#FFC83D',
    lockscreenVisibility: Notifications.AndroidNotificationVisibility.PUBLIC,
  });
  await Notifications.setNotificationChannelAsync('calls', {
    name: 'Llamadas',
    importance: Notifications.AndroidImportance.MAX,
    vibrationPattern: [0, 800, 400, 800],
  });
}

export async function notificationPermission(): Promise<'granted' | 'denied' | 'undetermined'> {
  const { status } = await Notifications.getPermissionsAsync();
  return status;
}

export async function registerPush(): Promise<boolean> {
  try {
    await ensureChannels();
    if (!Device.isDevice) return false;
    let { status } = await Notifications.getPermissionsAsync();
    if (status !== 'granted') status = (await Notifications.requestPermissionsAsync()).status;
    if (status !== 'granted') return false;
    const projectId = Constants.expoConfig?.extra?.eas?.projectId ?? Constants.easConfig?.projectId;
    const token = (await Notifications.getExpoPushTokenAsync(projectId ? { projectId } : undefined)).data;
    await api('/v1/devices', { method: 'POST', body: { platform: 'expo', token } });
    await prefs.set('pushToken', token);
    return true;
  } catch (e) {
    console.warn('[push] registration failed', e);
    return false;
  }
}

export async function unregisterPush() {
  const token = await prefs.get('pushToken');
  if (token) await api('/v1/devices', { method: 'DELETE', body: { token } }).catch(() => {});
  await prefs.del('pushToken');
}

/** Taps already handled (getLastNotificationResponseAsync returns the same one again after a remount). */
const handledTaps = new Set<string>();

/** Deep-link from a tapped notification (data.url = "/app/...", filled in by the API for every push). */
export function listenNotificationTaps(): () => void {
  const handle = (r: Notifications.NotificationResponse | null) => {
    if (!r) return;
    const id = r.notification.request.identifier;
    if (handledTaps.has(id)) return;
    handledTaps.add(id);
    // otherwise a later normal app start would open this old notification's chat again
    Notifications.clearLastNotificationResponseAsync?.().catch(() => {});
    const data = r.notification.request.content.data;
    const url = data?.url;
    if (typeof url !== 'string' || !url.startsWith('/')) return;
    const roomId = roomOf(data);
    if (roomId) dismissRoom(roomId);
    const path = url.split('?')[0]!;
    // already there: nothing to do (each tap used to stack another copy of the chat → "volver" repeated it)
    if (path === currentPath) return;
    // from one chat or call to another chat: replace it, so "volver" goes back to where you were before
    if (path.startsWith('/app/chats/') && (currentPath.startsWith('/app/chats/') || currentPath.startsWith('/app/call/'))) router.replace(url as any);
    else router.push(url as any);
    currentPath = path;
  };
  Notifications.getLastNotificationResponseAsync().then(handle);
  const sub = Notifications.addNotificationResponseReceivedListener(handle);
  return () => sub.remove();
}

export async function localNotify(title: string, body: string, data?: Record<string, unknown>) {
  await Notifications.scheduleNotificationAsync({ content: { title, body, data }, trigger: null });
}
