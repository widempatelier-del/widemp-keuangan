/* Service worker: aplikasi tetap terbuka tanpa internet */
const CACHE = 'widemp-v49';
const SHELL = ['./', 'index.html', 'style.css', 'theme.css', 'keu-studio.css', 'motion.js', 'xlsx-read.js', 'xlsx-write.js', 'core.js', 'sync.js', 'pdf-assets.js', 'pdf.js', 'laporan-pdf.js', 'studio-core.js', 'studio-pdf.js', 'rab-formula.js', 'studio.js', 'costfee.js', 'ai-helper.js', 'widemp-ai-keu.js', 'app.js', 'assets/montserrat-R.ttf', 'assets/montserrat-M.ttf', 'assets/montserrat-B.ttf', 'assets/montserrat-I.ttf', 'assets/logo-mark.png', 'assets/logo.png', 'manifest.json', 'icon.svg', 'icon-180.png', 'icon-192.png', 'icon-512.png'];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL.map((u) => new Request(u, { cache: 'reload' })))).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys().then((ks) => Promise.all(ks.filter((k) => k.startsWith('widemp-v') && k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim())
  );
});
self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== location.origin) return; // Google API dll. tidak di-cache
  if (new URL(req.url).pathname.includes('/finance/')) return; // situs demo WIDEMP FINANCE punya cache sendiri
  if (new URL(req.url).pathname.includes('/family/')) return; // aplikasi Finance Family punya cache sendiri
  if (new URL(req.url).pathname.includes('/konsultasi/')) return; // form konsultasi publik tidak memakai cache Keuangan
  if (new URL(req.url).pathname.includes('/bio/')) return; // halaman link bio publik tidak memakai cache Keuangan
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
