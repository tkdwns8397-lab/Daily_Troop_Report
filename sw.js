const name = 'dtr-v4-79891edf48bcd7d1';
const paths = ["index.html","style.css","assets/app.js","local-report.html","manifest.json","icon192.png","icon512.png"].map(p => new URL(p,self.registration.scope).href);
self.addEventListener('install', event => event.waitUntil((async () => {
  const cache = await caches.open(name);
  await cache.addAll(paths.map(url => new Request(url, {cache: 'reload'})));
  await self.skipWaiting();
})()));
self.addEventListener('activate', event => event.waitUntil((async () => {
  const keys = await caches.keys();
  await Promise.all(keys.filter(key => key.startsWith('dtr-v') && key !== name).map(key => caches.delete(key)));
  await self.clients.claim();
})()));
self.addEventListener('fetch', event => {
  const req = event.request, url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== self.location.origin) return;
  const path = url.origin + url.pathname;
  const index = new URL('index.html',self.registration.scope).href;
  const key = path === self.registration.scope ? index : path;
  if (!paths.includes(key)) return;
  event.respondWith((async () => {
    const cache = await caches.open(name);
    try {
      const res = await fetch(req);
      if (res.ok) return res;
      return await cache.match(key) || res;
    } catch (err) { const saved = await cache.match(key); if (saved) return saved; throw err; }
  })());
});
