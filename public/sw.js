// Permite abrir la app sin conexión. Solo guarda archivos de la propia web: tus esquemas
// los guarda la app en IndexedDB, y nada de Supabase pasa por aquí.
const PAGES = "paginas-v1";
const FILES = "archivos-v1";
const MAX_FILES = 160;

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(PAGES).then((c) => c.addAll(["/", "/repaso", "/offline.html"])).then(() => self.skipWaiting()));
});
self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== PAGES && k !== FILES).map((k) => caches.delete(k)))).then(() => self.clients.claim()),
  );
});

async function trim(cache) {
  const keys = await cache.keys();
  await Promise.all(keys.slice(0, Math.max(0, keys.length - MAX_FILES)).map((k) => cache.delete(k)));
}

self.addEventListener("fetch", (e) => {
  const { request: r } = e;
  const url = new URL(r.url);
  if (r.method !== "GET" || url.origin !== location.origin || url.pathname.startsWith("/api/") || url.pathname === "/sw.js") return;

  // con hash en el nombre: nunca cambian
  if (url.pathname.startsWith("/_next/static/")) {
    e.respondWith(
      caches.open(FILES).then(async (c) => {
        const hit = await c.match(r);
        if (hit) return hit;
        const res = await fetch(r);
        if (res.ok) e.waitUntil(c.put(r, res.clone()).then(() => trim(c)));
        return res;
      }),
    );
    return;
  }

  // páginas: siempre la red primero, y la última copia si no hay
  const isPage = r.mode === "navigate";
  const isRsc = r.headers.get("RSC") === "1";
  if (!isPage && !isRsc) return;
  // los enlaces compartidos llevan un secreto en la dirección: no se guardan
  if (url.pathname.startsWith("/s/")) return;
  const key = new Request(url.origin + url.pathname + (isRsc ? "?__rsc" + (r.headers.get("Next-Router-Prefetch") ? "p" : "") : ""));
  e.respondWith(
    fetch(r).then(
      (res) => {
        if (res.ok && !res.redirected) {
          const copy = res.clone();
          e.waitUntil(caches.open(PAGES).then((c) => c.put(key, copy).then(() => trim(c))));
        }
        return res;
      },
      async () => {
        const c = await caches.open(PAGES);
        return (await c.match(key, { ignoreVary: true })) || (isPage ? c.match("/offline.html") : Response.error());
      },
    ),
  );
});
