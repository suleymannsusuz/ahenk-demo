// Ahenk demo: uygulama kabuğunu ve örnek fotoğrafları önbelleğe alır.
// Sayfa ve kod dosyaları önce ağdan istenir (güncel kalır), ağ yoksa önbellekten gelir.
// Fotoğraflar ve yazı tipleri önbellekten gelir. /api/ ve başka siteler hiç karıştırılmaz.
const CACHE = 'ahenk-v8-1';
const SHELL = ['./', 'index.html', 'app.js', 'logic.js', 'sample.js', 'styles.css', 'icon.svg', 'manifest.webmanifest'];

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(caches.keys()
    .then((names) => Promise.all(names.filter((n) => n !== CACHE).map((n) => caches.delete(n))))
    .then(() => self.clients.claim()));
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== location.origin || url.pathname.startsWith('/api/')) return;
  const keepFirst = /\/(photos|fonts|icons)\//.test(url.pathname);
  event.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const cached = await cache.match(request, { ignoreSearch: true });
    if (keepFirst && cached) return cached;
    try {
      // no-cache: tarayıcının eski kopyası yerine sunucuya sorulur (değişmediyse 304, hızlıdır).
      const fresh = await fetch(request, keepFirst ? undefined : { cache: 'no-cache' });
      if (fresh.ok) cache.put(request, fresh.clone());
      return fresh;
    } catch (err) {
      if (cached) return cached;
      throw err;
    }
  })());
});
