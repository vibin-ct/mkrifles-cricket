// Small service worker: makes the app installable and keeps static files (scripts, styles, icons)
// cached so it opens fast. Pages and data always come from the network, so nobody sees stale payments.
const CACHE = "mkr-static-v2"; // bump when files in /icons change
const DEV = new URL(self.location.href).searchParams.has("dev");
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});
self.addEventListener("fetch", (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== "GET" || url.origin !== self.location.origin) return;
  // Development (sw.js?dev): file names don't change between edits, so nothing is cached.
  const isStatic = !DEV && (url.pathname.startsWith("/_next/static/") || url.pathname.startsWith("/icons/"));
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

// Notifications: show what the club sent; tapping opens the app on that page.
self.addEventListener("push", (e) => {
  let n = { title: "MK Rifles CC", body: "", url: "/club" };
  try {
    n = { ...n, ...e.data.json() };
  } catch {}
  const url = typeof n.url === "string" && n.url.startsWith("/") && !n.url.startsWith("//") ? n.url : "/club";
  e.waitUntil(self.registration.showNotification(String(n.title).slice(0, 120), {
    body: String(n.body).slice(0, 300), icon: "/icons/icon-192.png", badge: "/icons/icon-192.png", data: { url },
  }));
});
self.addEventListener("notificationclick", (e) => {
  e.notification.close();
  const url = e.notification.data?.url || "/club";
  e.waitUntil(self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((cs) => {
    const c = cs.find((x) => new URL(x.url).origin === self.location.origin);
    if (c) return c.focus().then(() => c.navigate(url)).catch(() => self.clients.openWindow(url));
    return self.clients.openWindow(url);
  }));
});
