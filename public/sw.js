const cacheName = 'houzey-shell-__HOUZEY_RELEASE__';
const offlinePage = '/offline.html';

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
