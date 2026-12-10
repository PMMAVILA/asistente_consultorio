// Servidor local (127.0.0.1): reenvía a la web cuando hay internet y guarda lo que pasa;
// sin internet responde desde el disco. Solo GET se guarda; las escrituras exigen internet.
const http = require("node:http");
const { createCache } = require("./cache");

const HOP = new Set(["connection", "keep-alive", "transfer-encoding", "content-encoding", "content-length", "set-cookie", "strict-transport-security", "content-security-policy"]);
const cacheable = (p) => !p.startsWith("/api/");

function createProxy({ upstream, cacheDir, isOnline = () => true, timeoutMs = 8000, fetchImpl = fetch }) {
  const base = upstream.replace(/\/$/, "");
  const cache = createCache(cacheDir);

  const cleanHeaders = (h) => {
    const out = {};
    for (const [k, v] of h) if (!HOP.has(k.toLowerCase())) out[k] = v;
    // Las redirecciones al sitio real se relativizan para seguir dentro del servidor local.
    if (out.location && out.location.startsWith(base)) out.location = out.location.slice(base.length) || "/";
    return out;
  };

  async function fetchUpstream(pathAndQuery, init = {}) {
    const ctl = new AbortController();
    const t = setTimeout(() => ctl.abort(), timeoutMs);
    try {
      return await fetchImpl(base + pathAndQuery, { redirect: "manual", signal: ctl.signal, ...init });
    } finally {
      clearTimeout(t);
    }
  }

  /** Obtiene una ruta GET: de la web si hay internet (y la guarda), si no del disco. */
  async function get(pathAndQuery) {
    const p = pathAndQuery.split("?")[0];
    if (isOnline()) {
      try {
        const res = await fetchUpstream(pathAndQuery, { method: "GET", headers: { accept: "*/*" } });
        const body = Buffer.from(await res.arrayBuffer());
        const out = { status: res.status, headers: cleanHeaders(res.headers), body };
        if (cacheable(p) && (res.status === 200 || (res.status >= 300 && res.status < 400))) cache.put(pathAndQuery, out);
        return { ...out, from: "web" };
      } catch { /* sin respuesta: se intenta el disco */ }
    }
    if (cacheable(p)) {
      const hit = cache.get(pathAndQuery) || (pathAndQuery.includes("?") ? cache.get(p) : null);
      if (hit) return { status: hit.status, headers: hit.headers, body: hit.body, from: "cache" };
    }
    return { status: 503, headers: { "content-type": "text/plain; charset=utf-8" }, body: Buffer.from("Sin conexión y esta pantalla aún no está guardada en este equipo."), from: "none" };
  }

  /** Descarga por adelantado una ruta y los recursos estáticos que menciona. */
  async function warm(paths, seen = new Set()) {
    for (const p of paths) {
      if (seen.has(p)) continue;
      seen.add(p);
      let r;
      try { r = await get(p); } catch { continue; }
      if (r.status !== 200 || r.from !== "web") continue;
      const ct = String(r.headers["content-type"] || "");
      if (!/text\/html|text\/css/.test(ct)) continue;
      const text = r.body.toString("utf8");
      const found = new Set();
      for (const m of text.matchAll(/(?:src|href)=["'](\/(?:_next\/static|pwa-icon|icon\.svg|sw\.js|manifest)[^"']*)["']|url\((\/_next\/static[^)"']+)\)/g)) found.add(m[1] || m[2]);
      await warm([...found].map((f) => f.replace(/&amp;/g, "&")), seen);
    }
  }

  const allowedHost = (h) => /^(localhost|127\.0\.0\.1)(:\d+)?$/.test(h || "");

  const server = http.createServer(async (req, res) => {
    if (!allowedHost(req.headers.host)) { res.writeHead(403).end(); return; } // contra DNS rebinding
    try {
      if (req.method === "GET" || req.method === "HEAD") {
        const r = await get(req.url);
        res.writeHead(r.status, { ...r.headers, "x-dentassist-source": r.from });
        res.end(req.method === "HEAD" ? undefined : r.body);
        return;
      }
      if (!isOnline()) {
        res.writeHead(503, { "content-type": "application/json" }).end(JSON.stringify({ error: "sin conexión" }));
        return;
      }
      const chunks = [];
      for await (const c of req) chunks.push(c);
      const body = Buffer.concat(chunks);
      const headers = {};
      for (const k of ["content-type", "authorization", "accept"]) if (req.headers[k]) headers[k] = req.headers[k];
      const r = await fetchUpstream(req.url, { method: req.method, headers, body: body.length ? body : undefined });
      res.writeHead(r.status, cleanHeaders(r.headers)).end(Buffer.from(await r.arrayBuffer()));
    } catch {
      res.writeHead(502).end();
    }
  });

  return {
    server, get, warm, cache,
    listen: (port) => new Promise((ok, fail) => { server.once("error", fail); server.listen(port, "127.0.0.1", () => ok(server.address().port)); }),
    close: () => new Promise((ok) => server.close(ok)),
  };
}
module.exports = { createProxy };
