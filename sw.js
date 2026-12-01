// SCOPSim service worker: makes the site installable and repeat visits fast.
// Pages: network first (always the latest version), cached copy if offline.
// Scripts, styles, images and the CDN libraries: served from cache, refreshed in the background.
// Firebase and Google sign-in traffic is never touched.
const CACHE = "scopsim-v1";
const SHELL = ["./", "./play/", "./play/engine.js", "./play/scenarios/automotive.js", "./assets/logo.svg",
  "./assets/icon-192.png", "./assets/icon-512.png", "./manifest.webmanifest"];
const CDN = ["unpkg.com", "cdn.jsdelivr.net", "cdnjs.cloudflare.com", "fonts.googleapis.com", "fonts.gstatic.com"];

self.addEventListener("install", e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL)).then(() => self.skipWaiting())); });
self.addEventListener("activate", e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener("fetch", e => {
  const req = e.request, url = new URL(req.url);
  if (req.method !== "GET") return;
  const sameOrigin = url.origin === location.origin && url.pathname.startsWith("/SCOPSim/");
  if (!sameOrigin && !CDN.includes(url.hostname)) return;          // Firebase, Google sign-in, analytics: untouched
  if (req.mode === "navigate") {
    e.respondWith(fetch(req).then(r => { const copy = r.clone(); caches.open(CACHE).then(c => c.put(req, copy)); return r; })
      .catch(() => caches.match(req).then(r => r || caches.match("./"))));
    return;
  }
  e.respondWith(caches.match(req).then(hit => {
    const net = fetch(req).then(r => { if (r.ok || r.type === "opaque") { const copy = r.clone(); caches.open(CACHE).then(c => c.put(req, copy)); } return r; }).catch(() => hit);
    return hit || net;
  }));
});
