// Small service worker: makes the app installable and keeps static files (scripts, styles, icons)
// cached so it opens fast. Pages and data always come from the network, so nobody sees stale payments.
const CACHE = "mkr-static-v2"; // bump when files in /icons change
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});
self.addEventListener("fetch", (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== "GET" || url.origin !== self.location.origin) return;
  const isStatic = url.pathname.startsWith("/_next/static/") || url.pathname.startsWith("/icons/");
  if (isStatic) {
    e.respondWith(caches.open(CACHE).then(async (c) => {
      const hit = await c.match(e.request);
      if (hit) return hit;
      const res = await fetch(e.request);
      if (res.ok) c.put(e.request, res.clone());
      return res;
    }));
  } else if (e.request.mode === "navigate") {
    e.respondWith(fetch(e.request).catch(() => new Response(
      "<!doctype html><meta name=viewport content='width=device-width'><body style='font-family:system-ui;padding:40px;text-align:center;color:#14532D'><h2>You're offline</h2><p>Connect to the internet to use the club app.</p>",
      { headers: { "Content-Type": "text/html" } })));
  }
});
