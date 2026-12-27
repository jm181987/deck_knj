// Service worker de Deck KNJ: cachea el cascarón para que la PWA abra
// rápido e instalable. La API nunca se cachea (datos siempre en vivo).
const CACHE = 'deck-knj-v171';
const SHELL = ['/', '/index.html', '/css/app.css?v=0.17.1', '/js/panel.js?v=0.17.1',
  '/js/widgets.js?v=0.17.1', '/js/i18n.js?v=0.17.1', '/js/i18n-widgets.js?v=0.17.1',
  '/js/reorder.js?v=0.17.1', '/js/icons.js?v=0.17.1',
  '/manifest.webmanifest', '/icons/icon-192.png', '/icons/icon-512.png'];

self.addEventListener('install', (e) => {
  // Cada asset por separado: si uno falta, el resto igual queda cacheado
  // y el SW se instala (addAll abortaría todo por un solo 404).
  e.waitUntil(caches.open(CACHE)
    .then((c) => Promise.allSettled(SHELL.map((url) => c.add(url))))
    .then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((keys) =>
    Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (url.pathname.startsWith('/api/')) return; // siempre red
  e.respondWith(
    fetch(e.request)
      .then((res) => {
        const copy = res.clone();
        caches.open(CACHE).then((c) => c.put(e.request, copy));
        return res;
      })
      .catch(() => caches.match(e.request)),
  );
});
