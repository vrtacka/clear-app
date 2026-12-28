/* Service worker CLEAR. – hodnoty __VERSION__ a __FILES__ dopĺňa build (vite.config.ts).
   Ukladá výhradne statické súbory aplikácie. Osobné záznamy sú v IndexedDB a sem sa nikdy nedostanú. */
const CACHE = 'clear-static-__VERSION__';
const FILES = __FILES__;
const SHELL = new URL('index.html', self.registration.scope).href;

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE).then((cache) => cache.addAll(FILES.map((f) => new Request(new URL(f, self.registration.scope), { cache: 'reload' })))),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('clear-static-') && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

// Nová verzia sa zapne až po súhlase používateľa.
self.addEventListener('message', (event) => {
  if (event.data === 'SKIP_WAITING') self.skipWaiting();
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET' || !request.url.startsWith(self.registration.scope)) return;
  event.respondWith(
    caches.open(CACHE).then(async (cache) => {
      // ignoreVary: skripty a fonty žiadajú súbor s hlavičkou Origin, do pamäte sa ukladali bez nej.
      const hit = await cache.match(request.mode === 'navigate' ? SHELL : request, { ignoreSearch: true, ignoreVary: true });
      return hit ?? fetch(request);
    }),
  );
});
