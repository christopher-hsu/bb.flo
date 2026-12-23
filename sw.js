/**
 * bb.flo Service Worker — full offline support & fast loading on iPhone.
 * Zero external requests; caches only local app shell assets.
 */

const CACHE_NAME = 'bb-flo-v1.3.1';
const ASSETS = [
  './',
  './index.html',
  './manifest.webmanifest?v=2',
  './css/styles.css',
  './js/app.js',
  './js/pregnancy.js',
  './js/trends.js',
  './js/cycle.js',
  './js/store.js',
  './js/icons.js',
  './js/utils.js',
  './icons/icon-bb.svg',
  './icons/icon-192-bb.png',
  './icons/icon-512-bb.png',
  './icons/apple-touch-icon-bb.png',
  './icons/favicon-32-bb.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(ASSETS.map((path) => new Request(path, { cache: 'reload' })))).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(keys.filter((k) => k.startsWith('bb-flo-') && k !== CACHE_NAME).map((k) => caches.delete(k)))
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  // Navigation requests: network first so updates arrive smoothly, fallback to cached shell
  if (req.mode === 'navigate') {
    event.respondWith(
      fetch(req, { cache: 'no-cache' })
        .then((res) => {
          const clone = res.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put('./index.html', clone));
          return res;
        })
        .catch(() => caches.match('./index.html', { cacheName: CACHE_NAME }))
    );
    return;
  }

  // Use the assets installed together for this release, including offline.
  event.respondWith(
    caches.match(req, { cacheName: CACHE_NAME }).then((cached) => {
      if (cached) return cached;
      return fetch(req).then((res) => {
        if (res && res.status === 200) {
          const clone = res.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(req, clone));
        }
        return res;
      });
    })
  );
});
