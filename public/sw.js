/* Service worker de DentAssist: notificaciones push y copia de la app para abrirla sin internet.
   Solo guarda las pantallas de la intranet y sus archivos estáticos (no contienen datos de pacientes: esos se piden aparte a Supabase, que nunca pasa por aquí). */
const SHELL = "da-shell-v1";
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil(
  caches.keys().then((ks) => Promise.all(ks.filter((k) => k.startsWith("da-shell-") && k !== SHELL).map((k) => caches.delete(k)))).then(() => self.clients.claim()),
));

const isStatic = (u) => u.pathname.startsWith("/_next/static/") || u.pathname.startsWith("/pwa-icon/") || u.pathname === "/icon.svg";
const isIntranet = (u) => u.pathname === "/intranet" || u.pathname.startsWith("/intranet/");

async function networkFirst(req, ms) {
  const cache = await caches.open(SHELL);
  try {
    const net = await Promise.race([fetch(req), new Promise((_, rej) => setTimeout(() => rej(new Error("timeout")), ms))]);
    if (net && net.ok) cache.put(req, net.clone());
    return net;
  } catch (err) {
    const hit = (await cache.match(req)) || (await cache.match(new URL(req.url).pathname));
    if (hit) return hit;
    // pantalla no visitada antes: se abre la de inicio de la intranet, que arranca la app
    const home = (await cache.match("/intranet")) || (await cache.match("/intranet/inicio"));
    if (home) return home;
    throw err;
  }
}

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin || url.pathname.startsWith("/api/") || url.pathname === "/sw.js") return;
  if (isStatic(url)) {
    event.respondWith(caches.open(SHELL).then(async (c) => {
      const hit = await c.match(req);
      if (hit) return hit;
      const net = await fetch(req);
      if (net.ok) c.put(req, net.clone());
      return net;
    }));
    return;
  }
  if (req.mode === "navigate" && isIntranet(url)) event.respondWith(networkFirst(req, 4000));
});

/* La app pide guardar de antemano las pantallas de la intranet para poder abrir cualquiera sin internet. */
self.addEventListener("message", (event) => {
  const d = event.data || {};
  if (d.type !== "warm" || !Array.isArray(d.urls)) return;
  event.waitUntil(caches.open(SHELL).then((c) => Promise.all(d.urls.filter((u) => typeof u === "string" && u.startsWith("/intranet")).map((u) => fetch(u, { credentials: "same-origin" }).then((r) => (r.ok ? c.put(u, r) : undefined)).catch(() => undefined)))));
});

self.addEventListener("push", (event) => {
  let d = {};
  try { d = event.data ? event.data.json() : {}; } catch { d = { body: event.data ? event.data.text() : "" }; }
  event.waitUntil(
    self.registration.showNotification(d.title || "Nueva notificación", {
      body: d.body || "",
      icon: "/pwa-icon/192",
      badge: "/pwa-icon/192",
      tag: d.tag || undefined,
      data: { url: d.url || "/intranet/agenda" },
    }),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const url = (event.notification.data && event.notification.data.url) || "/intranet/agenda";
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((list) => {
      for (const c of list) {
        if ("focus" in c) { c.navigate(url).catch(() => {}); return c.focus(); }
      }
      return self.clients.openWindow(url);
    }),
  );
});
