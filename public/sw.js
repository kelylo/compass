const V = "bc-v13";
const FILES = ["./", "index.html", "offline.html", "manifest.webmanifest", "assets/css/app.css", "assets/js/data.js", "assets/js/meals.js", "assets/js/app.js", "assets/icons/c2-192.png", "assets/icons/c2-512.png", "assets/icons/c2-maskable.png", "assets/icons/c2-apple.png"];
const BASE = self.registration.scope;
const SHELLS = new Set(["build.html","business.html","english.html","general.html","gym.html","index.html","library.html","life.html","meals.html","mentor.html","now.html","reps.html","settings.html","skills.html","tools.html","tracker.html"]);

// Query-routed pages share one cached HTML shell.
const key = u => {
  u = new URL(u);
  let p = u.pathname;
  if (p.endsWith("/")) p += "index.html";
  else if (SHELLS.has(p.split("/").pop())) p = p.slice(0, -p.split("/").pop().length) + "index.html";
  else if (!/\.[a-z0-9]+$/i.test(p)) p += ".html";
  return u.origin + p;
};
// Redirected responses can't be served to navigations; rebuild them as plain ones.
const clean = async r => r.redirected ? new Response(await r.blob(), { status: r.status, statusText: r.statusText, headers: r.headers }) : r;

self.addEventListener("install", e => {
  e.waitUntil((async () => {
    const c = await caches.open(V);
    await Promise.all(FILES.map(async f => {
      try {
        const u = new URL(f, BASE);
        const r = await fetch(u, { cache: "reload" });
        if (r.ok) await c.put(key(u), await clean(r));
      } catch (err) {}
    }));
    await self.skipWaiting();
  })());
});

self.addEventListener("activate", e => {
  e.waitUntil((async () => {
    for (const k of await caches.keys()) if (k !== V) await caches.delete(k);
    await self.clients.claim();
  })());
});

self.addEventListener("fetch", e => {
  const req = e.request, url = new URL(req.url);
  if (req.method !== "GET" || url.pathname.startsWith("/api/")) return;

  if (req.mode === "navigate") {
    e.respondWith((async () => {
      try {
        const r = await Promise.race([fetch(req), new Promise((_, j) => setTimeout(() => j(new Error("timeout")), 7000))]);
        if (r.ok && !r.redirected) { const copy = r.clone(); caches.open(V).then(c => c.put(key(url), copy)).catch(() => {}); }
        return r;
      } catch (err) {
        return (await caches.match(key(url))) || (await caches.match(key(new URL("offline.html", BASE)))) ||
          new Response("Offline", { status: 503, headers: { "Content-Type": "text/plain" } });
      }
    })());
    return;
  }

  // Manifest and icons: always ask the network first so a new icon can never be hidden by an old cached one
  if (url.origin === location.origin && (req.destination === "manifest" || /manifest\.webmanifest$|\/icons\//.test(url.pathname))) {
    e.respondWith(fetch(req, { cache: "no-cache" }).then(r => { if (r.ok) { const c = r.clone(); caches.open(V).then(x => x.put(req, c)).catch(() => {}); } return r; }).catch(() => caches.match(req)));
    return;
  }

  if (url.origin === location.origin || /(googleapis|gstatic)\.com$/.test(url.host)) {
    e.respondWith((async () => {
      const hit = await caches.match(req);
      const net = fetch(req).then(r => {
        if (r.ok && r.status === 200) { const copy = r.clone(); caches.open(V).then(c => c.put(req, copy)).catch(() => {}); }
        return r;
      }).catch(() => hit);
      return hit || net;
    })());
  }
});
