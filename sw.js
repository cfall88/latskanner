// Lets the app open quickly from the home screen. Always asks the network first, so updates show at once.
const CACHE = "latroulett";
const FILES = ["./", "game-rules.js", "music.js", "roulette.js", "songs.json", "skanna.html", "rules.js", "app.js", "scan-worker.js", "vendor/jsQR.js", "cards.json",
  "manifest.webmanifest", "icons/icon-192.png"];
self.addEventListener("install", e => { self.skipWaiting(); e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES))); });
self.addEventListener("activate", e => e.waitUntil(Promise.all([self.clients.claim(), caches.keys().then(all => Promise.all(all.filter(k => k !== CACHE).map(k => caches.delete(k))))])));
self.addEventListener("fetch", e => {
  const url = new URL(e.request.url);
  if (e.request.method !== "GET" || url.origin !== location.origin) return;
  e.respondWith(fetch(e.request, { cache: "no-cache" }).then(r => {
    if (r.ok) { const copy = r.clone(); caches.open(CACHE).then(c => c.put(e.request, copy)); }
    return r;
  }).catch(() => caches.match(e.request, { ignoreSearch: true })));
});
