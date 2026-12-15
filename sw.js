/* Service Worker — Horas EP v1.4.2 */
const CACHE_NAME = 'horas-ep-cache-v1-4-2';

const CORE_ASSETS = [
  './',
  './index.html',
  './manifest.webmanifest',
  './manifest.webmanifest?v=1.4.2',
  './HorasEP_Logo.png',
  './HorasEP_Logo.png?v=1.4.2',
  './icon-192.png',
  './icon-192.png?v=1.4.2',
  './icon-512.png',
  './icon-512.png?v=1.4.2',
  './css/app.css',
  './css/app.css?v=1.4.2',
  './js/turnos-reader.js?v=1.4.2',
  './js/hours-engine.js?v=1.4.2',
  './js/drive-sync.js?v=1.4.2',
  './js/exports.js?v=1.4.2',
  './js/app.js?v=1.4.2'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) =>
      Promise.allSettled(CORE_ASSETS.map((u) => cache.add(u).catch(() => null)))
    ).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
    ).then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  event.respondWith(
    fetch(req)
      .then((res) => {
        if (res && res.status === 200) {
          const clone = res.clone();
          caches.open(CACHE_NAME).then((c) => c.put(req, clone));
        }
        return res;
      })
      .catch(() => caches.match(req).then((cached) => cached || caches.match('./index.html')))
  );
});
