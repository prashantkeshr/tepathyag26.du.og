/* Lets Telepathy open without a network. The build fills in the two values below. */
const VERSION = "dev";
const ASSETS = [];
const CACHE = `telepathy-${VERSION}`;
// Servers vary responses by headers that differ between saving and loading.
const lookup = (request) => caches.match(request, { ignoreVary: true });

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      .then((cache) => cache.addAll(["/", "/favicon.svg", "/manifest.webmanifest", "/icon-192.png", ...ASSETS]))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  // Keep the previous version too, for a page that is still open on it.
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith("telepathy-")).slice(0, -2).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (request.method !== "GET" || url.origin !== self.location.origin) return;

  // Built files are named by their content, so a cached copy is never stale.
  if (url.pathname.startsWith("/assets/")) {
    event.respondWith(lookup(request).then((hit) => hit ?? fetch(request)));
    return;
  }
  event.respondWith(
    fetch(request).catch(async () => (await lookup(request)) ?? (request.mode === "navigate" ? await lookup("/") : undefined) ?? Response.error()),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const id = event.notification.tag;
  event.waitUntil(
    self.clients.matchAll({ type: "window" }).then(async (open) => {
      if (!open.length) return self.clients.openWindow(`/chats/${id}`);
      // Tell the running app where to go; reloading it would drop connections.
      await open[0].focus();
      open[0].postMessage({ openChat: id });
    }),
  );
});
