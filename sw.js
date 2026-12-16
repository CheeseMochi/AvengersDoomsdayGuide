// Offline support: the page is saved on first visit and refreshed whenever there's signal.
const CACHE = "dd-v2";
const CORE = ["./", "index.html", "manifest.webmanifest", "icons/icon-192.png", "icons/icon-512.png", "icons/apple-touch-icon.png"];

self.addEventListener("install", e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(CORE)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", e => {
  e.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

const put = (req, res) => {
  if (res && (res.ok || res.type === "opaque")) {
    const copy = res.clone();
    caches.open(CACHE).then(c => c.put(req, copy));
  }
  return res;
};

self.addEventListener("fetch", e => {
  const req = e.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.pathname.endsWith(".pdf")) return;

  // The page itself: try the network first (so updates show up), fall back to the saved copy.
  if (req.mode === "navigate") {
    e.respondWith((async () => {
      try {
        const res = await Promise.race([
          fetch(req, { cache: "no-cache" }),
          new Promise((_, rej) => setTimeout(() => rej(new Error("timeout")), 4000))
        ]);
        return put(req, res);
      } catch {
        return (await caches.match(req)) || (await caches.match("index.html")) || (await caches.match("./"));
      }
    })());
    return;
  }

  // Icons, fonts and everything else: use the saved copy right away, refresh it in the background.
  const sameSite = url.origin === self.location.origin;
  const fonts = /fonts\.(googleapis|gstatic)\.com$/.test(url.hostname);
  if (!sameSite && !fonts) return;
  e.respondWith((async () => {
    const cached = await caches.match(req);
    const fresh = fetch(req, { cache: "no-cache" }).then(r => put(req, r)).catch(() => cached);
    return cached || fresh;
  })());
});
