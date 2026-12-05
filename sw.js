// Garde une copie de l'appli pour l'ouvrir sans réseau (au Drive, en magasin…).
// Réseau d'abord (pour recevoir les mises à jour), copie locale si pas de réseau.
const CACHE = 'courses-v5';
const SHELL = [
  './', 'index.html', 'style.css', 'manifest.webmanifest', 'icon-192.png', 'icon-512.png',
  'js/app.js', 'js/core.js', 'js/store.js', 'js/memory-backend.js', 'js/firebase-backend.js', 'js/config.js',
  'js/data/recettes.js', 'js/data/courant.js', 'js/data/habituels.js', 'js/drive-core.js',
];
const SDK_HOST = 'www.gstatic.com';

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET') return;
  if (url.origin !== self.location.origin && url.host !== SDK_HOST) return; // Firebase temps réel : pas de cache
  e.respondWith(
    fetch(e.request)
      .then((res) => {
        if (res.ok) { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(e.request, copy)); }
        return res;
      })
      .catch(() => caches.match(e.request, { ignoreSearch: true })),
  );
});
