/* Service worker Pemantau Proyek: aplikasi tetap terbuka tanpa internet */
const CACHE = 'widemp-proyek-v24';
const SHELL = ['./', 'index.html', 'widemp-ai-proyek.js', 'manifest.json', '../ai-helper.js', '../icon.svg', '../icon-180.png', '../icon-192.png', '../icon-512.png', '../theme.css', '../motion.js', '../pdf-assets.js', '../pdf.js', '../assets/montserrat-R.ttf', '../assets/montserrat-M.ttf', '../assets/montserrat-B.ttf', '../assets/montserrat-I.ttf'];
self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL.map((u) => new Request(u, { cache: 'reload' })))).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k.startsWith('widemp-proyek-') && k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== location.origin) return; // Google API & font tidak di-cache
  // jaringan dulu (selalu versi terbaru), cadangan cache bila offline / lambat
  e.respondWith((async () => {
    const hit = caches.match(req, { ignoreSearch: true });
    try {
      const res = await Promise.race([fetch(req, { cache: 'no-cache' }), new Promise((_, rej) => setTimeout(() => rej(new Error('lambat')), 4000))]);
      if (res && res.ok) { const cp = res.clone(); caches.open(CACHE).then((c) => c.put(req, cp)); return res; }
      return (await hit) || res;
    } catch (err) { const h = await hit; if (h) return h; return fetch(req); }
  })());
});
