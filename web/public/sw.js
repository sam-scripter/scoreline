/*
 * sw.js: Scoreline's service worker. It runs in the background of the browser
 * once the site is installed or visited, and sits between the app and the network.
 *
 * What it does, on purpose kept small:
 *  1. Code, styles, fonts and icons (/_next/static, /icons): served from the
 *     device after the first load. Their file names change with every deploy,
 *     so a stored copy can never be out of date. This makes the app open fast.
 *  2. Pages: always fetched from the network. If there is no connection, the
 *     stored /offline page is shown instead of the browser's error screen.
 *  3. Never stored: pages, /api answers and anything else with someone's data
 *     (plans, predictions, account). A shared phone must not show the last
 *     person's account offline, and predictions must always be current.
 *
 * Changing this file? Bump VERSION: browsers then install the new worker and
 * the "activate" step deletes the old version's stored files.
 */
const VERSION = "v1";
const STATIC_CACHE = `scoreline-static-${VERSION}`;
const OFFLINE_URL = "/offline";

// Install: store the offline page (and its icon) before the worker takes over.
self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(STATIC_CACHE)
      .then((cache) => cache.addAll([OFFLINE_URL, "/icons/icon-192.png"]))
      .then(() => self.skipWaiting()), // replace an older worker straight away
  );
});

// Activate: delete stored files from older versions of this worker.
self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith("scoreline-") && k !== STATIC_CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()), // control pages that are already open
  );
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return; // forms, logins, Server Actions: straight to the network
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return; // other sites: not ours to handle

  // 2. Page navigations: network first, the offline page if that fails.
  if (req.mode === "navigate") {
    event.respondWith(
      fetch(req).catch(() => caches.match(OFFLINE_URL)),
    );
    return;
  }

  // 1. Build files and icons: from the device if stored, otherwise fetch and store.
  if (url.pathname.startsWith("/_next/static/") || url.pathname.startsWith("/icons/")) {
    event.respondWith(
      caches.open(STATIC_CACHE).then(async (cache) => {
        const hit = await cache.match(req);
        if (hit) return hit;
        const res = await fetch(req);
        if (res.ok) cache.put(req, res.clone());
        return res;
      }),
    );
  }
  // 3. Everything else (including /api): not intercepted, so never stored.
});
