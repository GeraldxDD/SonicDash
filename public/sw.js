// Keep HTML and version.json on the network so installed and browser tabs
// see the same deployment. Only the connection-error page is stored.
const scope = new URL(self.registration.scope);
const cachePrefix = `sonicdash-pwa:${scope.pathname}:`;
const cacheName = `${cachePrefix}v1`;
const offline = new URL('offline.html', scope).href;

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(cacheName)
      .then((cache) => cache.add(new Request(offline, { cache: 'reload' })))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((names) => Promise.all(names
        .filter((name) => name.startsWith(cachePrefix) && name !== cacheName)
        .map((name) => caches.delete(name))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  const url = new URL(request.url);
  if (request.method !== 'GET' || request.mode !== 'navigate' || url.origin !== scope.origin ||
      ![scope.pathname, new URL('index.html', scope).pathname].includes(url.pathname)) return;

  event.respondWith(fetch(request, { cache: 'no-cache' }).catch(async () => {
    const cache = await caches.open(cacheName);
    return (await cache.match(offline)) ?? Response.error();
  }));
});
