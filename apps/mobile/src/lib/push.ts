/**
 * Native push (Expo push service → FCM). Web push lives in push.web.ts.
 * Notifications are what lets parents get alerts while the app is in the background.
 */
import Constants from 'expo-constants';
import * as Device from 'expo-device';
import * as Notifications from 'expo-notifications';
import { router } from 'expo-router';
import { Platform } from 'react-native';

import { api } from './api';
import { prefs } from './storage';

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: true,
    shouldSetBadge: true,
  }),
});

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
    const url = r.notification.request.content.data?.url;
    if (typeof url === 'string' && url.startsWith('/')) router.push(url as any);
  };
  Notifications.getLastNotificationResponseAsync().then(handle);
  const sub = Notifications.addNotificationResponseReceivedListener(handle);
  return () => sub.remove();
}

export async function localNotify(title: string, body: string, data?: Record<string, unknown>) {
  await Notifications.scheduleNotificationAsync({ content: { title, body, data }, trigger: null });
}
