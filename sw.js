// Offline support: use the network when it is there, else the saved copy.
const CACHE = 'my-budget-v10';
const FILES = [
  './', 'index.html', 'style.css', 'app.js', 'theme.js', 'calc.js', 'db.js', 'manifest.json',
  'icons/pattern.svg', 'icons/icon-192.png', 'icons/icon-512.png', 'icons/apple-touch-icon.png',
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE)
    .then((c) => c.addAll(FILES.map((f) => new Request(f, { cache: 'reload' }))))
    .then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys()
    .then((keys) => Promise.all(keys.filter((k) => k.startsWith('my-budget-') && k !== CACHE).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});

self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET' || !e.request.url.startsWith(self.registration.scope)) return;
  e.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const saved = await cache.match(e.request, { ignoreSearch: true });
    const network = fetch(e.request).then(async (res) => {
      if (res.ok && saved) await cache.put(e.request, res.clone());
      return res;
    });
    if (!saved) return network;
    // Slow network: do not wait more than 2 seconds.
    const slow = new Promise((resolve) => setTimeout(resolve, 2000, saved));
    return Promise.race([network.then((r) => (r.ok ? r : saved), () => saved), slow]);
  })());
});
