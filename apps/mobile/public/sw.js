/* Pandi service worker: Web Push for parent alerts, calls and messages. */
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()));

self.addEventListener('push', (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch (e) {
    data = { title: 'Pandi', body: event.data ? event.data.text() : '' };
  }
  const title = data.title || 'Pandi';
  const options = {
    body: data.body || '',
    icon: '/icon-192.png',
    badge: '/favicon.png',
    tag: data.tag || undefined,
    renotify: !!data.tag,
    requireInteraction: data.priority === 'high',
    vibrate: data.priority === 'high' ? [300, 150, 300] : [120],
    data: { url: (data.data && data.data.url) || '/app' },
  };
  event.waitUntil(self.registration.showNotification(title, options));
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const url = (event.notification.data && event.notification.data.url) || '/app';
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clients) => {
      for (const client of clients) {
        if ('focus' in client) {
          client.postMessage({ type: 'navigate', url });
          return client.focus();
        }
      }
      return self.clients.openWindow(url);
    }),
  );
});
