// Bei jeder Veröffentlichung erhöhen, sonst erhalten installierte Apps kein Update.
const VERSION = '1.3.1';

// Alle Seiten unter klaerersil.github.io teilen sich einen Cache-Speicher.
// Deshalb nur Caches mit diesem Präfix anfassen, niemals fremde.
const PREFIX = 'gym-aufzeichnung-';
const CACHE = PREFIX + VERSION;
const FILES = [
  './',
  'app.css',
  'app.js',
  'db.js',
  'format.js',
  'pause.js',
  'sicherung.js',
  'verlauf.js',
  'manifest.webmanifest',
  'icons/icon-180.png',
  'icons/icon-192.png',
  'icons/icon-512.png',
];

self.addEventListener('install', e => {
  // Kein skipWaiting: Die neue Version gilt erst nach „Aktualisieren“ oder ab dem nächsten Start, siehe offline() in app.js.
  e.waitUntil(caches.open(CACHE).then(c =>
    c.addAll(FILES.map(f => new Request(f, { cache: 'reload' })))));
});

self.addEventListener('activate', e => {
  // Löscht nur alte Programmdateien. Die Trainingsdaten (IndexedDB) bleiben unberührt.
  e.waitUntil((async () => {
    for (const key of await caches.keys())
      if (key.startsWith(PREFIX) && key !== CACHE) await caches.delete(key);
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || !e.request.url.startsWith(self.registration.scope)) return;
  e.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const hit = await cache.match(e.request.mode === 'navigate' ? './' : e.request, { ignoreSearch: true });
    return hit || fetch(e.request);
  })());
});

self.addEventListener('message', e => {
  if (e.data === 'version') e.ports[0].postMessage(VERSION);
  if (e.data === 'aktivieren') self.skipWaiting();
});
