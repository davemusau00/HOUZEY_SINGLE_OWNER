const cacheName = 'houzey-shell-__HOUZEY_RELEASE__';
const offlinePage = '/offline.html';
const messageId = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const cache = await caches.open(cacheName);
    await cache.addAll([offlinePage, '/assets/houzey-192.png']);
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    for (const name of await caches.keys()) {
      if (name !== cacheName && (name.startsWith('houzey-shell-') || name.startsWith('houzey-demo-'))) await caches.delete(name);
    }
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', event => {
  if (event.request.method !== 'GET') return;
  const url = new URL(event.request.url);
  if (url.origin !== self.location.origin) return;
  if (event.request.mode === 'navigate' && ['/', '/demo', '/demo/'].includes(url.pathname)) {
    event.respondWith(fetch(event.request).catch(async () => (await caches.match(offlinePage, { cacheName })) ?? Response.error()));
  } else if (url.pathname === '/assets/houzey-192.png') {
    event.respondWith(caches.match(url.pathname, { cacheName }).then(cached => cached ?? fetch(event.request)));
  }
});

self.addEventListener('push', event => {
  let alertId;
  try {
    alertId = event.data?.json()?.alertId;
  } catch {
    return;
  }
  if (typeof alertId !== 'string' || !messageId.test(alertId)) return;
  event.waitUntil(self.registration.showNotification('New HOUZEY message', {
    body: 'Open HOUZEY to view it.',
    icon: '/assets/houzey-192.png',
    tag: 'houzey-message-' + alertId,
    data: { alertId },
  }));
});

self.addEventListener('notificationclick', event => {
  event.notification.close();
  const alertId = event.notification.data?.alertId;
  if (typeof alertId !== 'string' || !messageId.test(alertId)) return;
  const url = new URL('/', self.location.origin);
  url.searchParams.set('notice', alertId);
  event.waitUntil((async () => {
    const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    const matching = windows.find(client => client.url === url.href);
    if (matching) return matching.focus();
    return self.clients.openWindow(url.href);
  })());
});
