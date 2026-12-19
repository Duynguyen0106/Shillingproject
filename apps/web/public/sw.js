const CACHE = "shillops-v4";

self.addEventListener("install", (e) => {
  // Don't pre-cache HTML — it goes stale across deploys.
  e.waitUntil(caches.open(CACHE).then(() => undefined));
  self.skipWaiting();
});

self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))
    )
  );
  self.clients.claim();
});

function isHtmlRequest(request) {
  if (request.mode === "navigate") return true;
  const accept = request.headers.get("accept") || "";
  return accept.includes("text/html");
}

function isStaticAsset(url) {
  return (
    url.pathname.startsWith("/_next/static/") ||
    url.pathname === "/manifest.json" ||
    url.pathname === "/icon.svg" ||
    url.pathname === "/icon-192.png" ||
    url.pathname === "/icon-512.png" ||
    url.pathname === "/sw.js"
  );
}

self.addEventListener("fetch", (e) => {
  const url = new URL(e.request.url);
  if (url.origin !== self.location.origin) return;

  // Network-first for API / health
  if (url.pathname.includes("/api/") || url.hostname.includes("shillops-api") || url.port === "4000") {
    e.respondWith(
      fetch(e.request).catch(
        () => new Response("{}", { headers: { "content-type": "application/json" } })
      )
    );
    return;
  }

  // Network-first for HTML navigations (prevents pinned old deploys)
  if (isHtmlRequest(e.request)) {
    e.respondWith(
      fetch(e.request)
        .then((res) => {
          if (res.ok) {
            const copy = res.clone();
            void caches.open(CACHE).then((c) => c.put(e.request, copy));
          }
          return res;
        })
        .catch(() => caches.match(e.request).then((cached) => cached || Response.error()))
    );
    return;
  }

  // Network-first for static assets so a reused chunk URL cannot pin an old deploy.
  if (isStaticAsset(url)) {
    e.respondWith(
      fetch(e.request)
        .then((res) => {
          if (res.ok) {
            const copy = res.clone();
            void caches.open(CACHE).then((c) => c.put(e.request, copy));
          }
          return res;
        })
        .catch(() => caches.match(e.request).then((cached) => cached || Response.error()))
    );
    return;
  }

  // Default: network
  e.respondWith(fetch(e.request));
});

self.addEventListener("push", (e) => {
  const data = e.data?.json() ?? {};
  e.waitUntil(
    self.registration.showNotification(data.title || "ShillOps", {
      body: data.body || "New raid alert",
      icon: "/icon-192.png",
      badge: "/icon-192.png",
      data: { url: data.url || "/app/feed" }
    })
  );
});

self.addEventListener("notificationclick", (e) => {
  e.notification.close();
  e.waitUntil(clients.openWindow(e.notification.data?.url || "/app/feed"));
});
