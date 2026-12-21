/* TacticTap offline service worker.
 * - Pages: network-first, falling back to the cached copy (then the hub) when offline.
 * - Static assets (/_next/static, icons, manifest): cache-first, filled as they load.
 * - On install every route is precached; the app also warms each game's code chunk after load,
 *   so all five games work offline after a single online visit. */
const VERSION = "tt-v3";
const PAGES = ["/", "/history/", "/multiplayer/", "/login/", "/games/chess/", "/games/ludo/", "/games/carrom/", "/games/property-tycoon/", "/games/cipher-grid/"];
const ASSETS = ["/icon.svg", "/manifest.webmanifest", "/icons/icon-192.png", "/icons/icon-512.png", "/icons/maskable-512.png", "/icons/apple-touch-icon.png"];

const strip = (p) => (p.length > 1 && p.endsWith("/") ? p.slice(0, -1) : p);

self.addEventListener("install", (e) => {
  e.waitUntil(
    caches.open(VERSION).then(async (c) => {
      await Promise.all(
        [...PAGES.map(strip), ...ASSETS].map((u) =>
          fetch(u, { cache: "reload" })
            .then((res) => res.ok && c.put(u, res))
            .catch(() => undefined),
        ),
      );
    }),
  );
  self.skipWaiting();
});

self.addEventListener("activate", (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== VERSION).map((k) => caches.delete(k)))));
  self.clients.claim();
});

const isStatic = (url) => url.pathname.startsWith("/_next/static/") || url.pathname.startsWith("/icons/") || /\.(svg|png|webmanifest|woff2?)$/.test(url.pathname);

self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  if (isStatic(url)) {
    e.respondWith(
      caches.match(req).then(
        (hit) =>
          hit ||
          fetch(req).then((res) => {
            if (res.ok) {
              const copy = res.clone();
              caches.open(VERSION).then((c) => c.put(req, copy));
            }
            return res;
          }),
      ),
    );
    return;
  }

  // App Router navigations and RSC payloads
  const isRsc = req.headers.get("RSC") === "1" || url.searchParams.has("_rsc");
  if (req.mode === "navigate" || isRsc) {
    const key = isRsc ? req : strip(url.pathname);
    e.respondWith(
      fetch(req)
        .then((res) => {
          if (res.ok) {
            const copy = res.clone();
            caches.open(VERSION).then((c) => c.put(key, copy));
          }
          return res;
        })
        .catch(async () => (await caches.match(key)) || (await caches.match(strip(url.pathname))) || (await caches.match("/")) || Response.error()),
    );
  }
});
