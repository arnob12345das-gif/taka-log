// Keeps the app working with no internet: serve from cache, refresh the cache in the background.
const CACHE = 'taka-log-v27';
const FILES = ['./', './index.html', './parser.js', './commands.js', './manifest.webmanifest', './icon-192.png', './icon-512.png'];

self.addEventListener('install', e => {
  // cache:'reload' skips the browser's HTTP cache so a new version really is new
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES.map(f => new Request(f, {cache: 'reload'})))));
  self.skipWaiting();
});

self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k)))));
  self.clients.claim();
});

self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return; // sheet sync goes straight to network
  e.respondWith(
    caches.open(CACHE).then(async cache => {
      const key = url.pathname.endsWith('/') ? url.pathname + 'index.html' : url.pathname;
      const cached = await cache.match(key);
      const fresh = fetch(key, {cache: 'no-cache'}).then(res => { if (res.ok) cache.put(key, res.clone()); return res; }).catch(() => cached);
      return cached || fresh;
    })
  );
});
