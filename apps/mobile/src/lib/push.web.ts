/**
 * Browser notifications: Web Push (service worker /sw.js + VAPID from the API) so parents
 * receive alerts with the tab closed; falls back to the Notification API while open.
 */
import { router } from 'expo-router';

import { api } from './api';
import type { AuthConfig } from './api-types';

function urlBase64ToUint8Array(base64: string) {
  const padding = '='.repeat((4 - (base64.length % 4)) % 4);
  const raw = atob((base64 + padding).replace(/-/g, '+').replace(/_/g, '/'));
  return Uint8Array.from([...raw].map((c) => c.charCodeAt(0)));
}

export async function ensureChannels() {}

export async function notificationPermission(): Promise<'granted' | 'denied' | 'undetermined'> {
  if (typeof Notification === 'undefined') return 'denied';
  return Notification.permission === 'default' ? 'undetermined' : (Notification.permission as 'granted' | 'denied');
}

export async function registerPush(): Promise<boolean> {
  try {
    if (typeof Notification === 'undefined' || !('serviceWorker' in navigator)) return false;
    let perm = Notification.permission;
    if (perm === 'default') perm = await Notification.requestPermission();
    if (perm !== 'granted') return false;
    const reg = await navigator.serviceWorker.register('/sw.js');
    await navigator.serviceWorker.ready;
    const cfg = await api<AuthConfig>('/v1/auth/config', { auth: false });
    if (!cfg.webPushPublicKey || !('PushManager' in window)) return true; // in-app notifications only
    const sub =
      (await reg.pushManager.getSubscription()) ??
      (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: urlBase64ToUint8Array(cfg.webPushPublicKey) }));
    await api('/v1/devices', { method: 'POST', body: { platform: 'web', subscription: sub.toJSON() } });
    return true;
  } catch (e) {
    console.warn('[push] web registration failed', e);
    return false;
  }
}

export async function unregisterPush() {
  try {
    const reg = await navigator.serviceWorker?.getRegistration('/sw.js');
    const sub = await reg?.pushManager.getSubscription();
    if (sub) {
      await api('/v1/devices', { method: 'DELETE', body: { endpoint: sub.endpoint } }).catch(() => {});
      await sub.unsubscribe();
    }
  } catch {
    /* ignore */
  }
}

let currentPath = '';
export function setCurrentPath(p: string) {
  currentPath = p;
}

export function listenNotificationTaps(): () => void {
  if (!('serviceWorker' in navigator)) return () => {};
  const onMessage = (e: MessageEvent) => {
    if (e.data?.type !== 'navigate' || typeof e.data.url !== 'string') return;
    const url: string = e.data.url;
    const path = url.split('?')[0]!;
    if (path === currentPath) return; // already there
    if (path.startsWith('/app/chats/') && (currentPath.startsWith('/app/chats/') || currentPath.startsWith('/app/call/'))) router.replace(url as never);
    else router.push(url as never);
  };
  navigator.serviceWorker.addEventListener('message', onMessage);
  return () => navigator.serviceWorker.removeEventListener('message', onMessage);
}

export async function localNotify(title: string, body: string, data?: Record<string, unknown>) {
  if (typeof Notification === 'undefined' || Notification.permission !== 'granted' || document.visibilityState === 'visible') return;
  const n = new Notification(title, { body, icon: '/icon-192.png', badge: '/favicon.png', data });
  n.onclick = () => {
    window.focus();
    if (typeof data?.url === 'string') router.push(data.url as any);
  };
}
