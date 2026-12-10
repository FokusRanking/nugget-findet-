/* Nugget-Finder · Offline-Speicher
   Seite: erst Netz, sonst Speicher (neue Fassungen kommen sofort an).
   Kartenpakete, Daten und Bibliotheken: erst Speicher, sonst Netz, dann gemerkt. */
const V = 'nf1-2026-12-10a';
const CORE = ['./', 'index.html', 'nfcloud.js', 'gzn6.js', 'gzn5.js', 'areas.gz.wasm', 'units.gz.wasm', 'streetfix.json', 'vendor/maplibre-gl.js', 'vendor/maplibre-gl.css', 't/b.wasm', 'manifest.webmanifest', 'icon-192.png'];
self.addEventListener('install', (e) => e.waitUntil(caches.open(V).then((c) => c.addAll(CORE)).then(() => self.skipWaiting())));
self.addEventListener('activate', (e) => e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== V).map((k) => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET') return;
  const u = new URL(e.request.url);
  if (u.origin !== location.origin) return;            // Supabase und andere Dienste nie zwischenspeichern
  const page = e.request.mode === 'navigate' || u.pathname.endsWith('/') || u.pathname.endsWith('.html');
  if (page) { e.respondWith(fetch(e.request).then((r) => { const c = r.clone(); caches.open(V).then((s) => s.put(e.request, c)); return r; }).catch(() => caches.match(e.request, { ignoreSearch: true }).then((r) => r || caches.match('index.html')))); return; }
  e.respondWith(caches.match(e.request, { ignoreSearch: true }).then((hit) => hit || fetch(e.request).then((r) => { if (r.ok) { const c = r.clone(); caches.open(V).then((s) => s.put(e.request, c)); } return r; })));
});
