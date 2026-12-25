// Navireads: red primero para la app (así ves las actualizaciones al momento),
// caché primero para portadas y fuentes (funcionan sin conexión).
const CACHE_NAME = "navireads-v13";
const APP_FILES = ["./", "./index.html", "./styles.css", "./app.js", "./books.js", "./manifest.webmanifest",
  "./logo.png", "./favicon.png", "./icon-192.png", "./icon-512.png", "./icon-maskable-512.png", "./apple-touch-icon.png",
  "./covers/allsystems.jpg", "./covers/binti.jpg", "./covers/caliban.jpg", "./covers/duende.jpg", "./covers/rain.jpg", "./covers/room.jpg", "./covers/cometierra.jpg", "./covers/cosmetica.jpg", "./covers/deep.jpg", "./covers/deptspec.jpg", "./covers/distancia.jpg", "./covers/employees.jpg", "./covers/ending.jpg", "./covers/estupor.jpg", "./covers/evidence.jpg", "./covers/finna.jpg", "./covers/forest.jpg", "./covers/foster.jpg", "./covers/grief.jpg", "./covers/grownup.jpg", "./covers/konbini.jpg", "./covers/lathe.jpg", "./covers/mom.jpg", "./covers/morel.jpg", "./covers/omelas.jpg", "./covers/panza.jpg", "./covers/prayer.jpg", "./covers/psalm.jpg", "./covers/shortstay.jpg", "./covers/siete.jpg", "./covers/sister.jpg", "./covers/strange.jpg", "./covers/superheroes.jpg", "./covers/termush.jpg", "./covers/test.jpg", "./covers/wicker.jpg"];
const EXTERNAL = ["fonts.googleapis.com", "fonts.gstatic.com", "books.google.com", "covers.openlibrary.org"];

self.addEventListener("install", e => {
  e.waitUntil(caches.open(CACHE_NAME).then(c => c.addAll(APP_FILES)).then(() => self.skipWaiting()));
});
self.addEventListener("activate", e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k !== CACHE_NAME).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});
self.addEventListener("fetch", e => {
  const req = e.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);

  if (url.origin === self.location.origin) {
    e.respondWith(fetch(req).then(res => {
      if (res.ok) { const copy = res.clone(); caches.open(CACHE_NAME).then(c => c.put(req, copy)); }
      return res;
    }).catch(() => caches.match(req, {ignoreSearch: true}).then(r => r || caches.match("./index.html"))));
    return;
  }
  if (EXTERNAL.includes(url.hostname)) {
    e.respondWith(caches.match(req).then(cached => cached || fetch(req).then(res => {
      const copy = res.clone(); caches.open(CACHE_NAME).then(c => c.put(req, copy)); return res;
    })));
  }
});
