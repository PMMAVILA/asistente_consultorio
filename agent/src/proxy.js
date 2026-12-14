// Servidor local (127.0.0.1): reenvía a la web cuando hay internet y guarda lo que pasa;
// sin internet responde desde el disco. Solo GET se guarda; las escrituras exigen internet.
const http = require("node:http");
const { createCache } = require("./cache");
const { createStore } = require("./store");
const path = require("node:path");

const HOP = new Set(["connection", "keep-alive", "transfer-encoding", "content-encoding", "content-length", "set-cookie", "strict-transport-security", "content-security-policy"]);
const cacheable = (p) => !p.startsWith("/api/");

function createProxy({ upstream, cacheDir, dataDir = path.join(cacheDir, "..", "data"), isOnline = () => true, timeoutMs = 8000, fetchImpl = fetch }) {
  const base = upstream.replace(/\/$/, "");
  const cache = createCache(cacheDir);
  const stores = { kv: createStore(path.join(dataDir, "kv")), blob: createStore(path.join(dataDir, "blob")) };

  /** API local /agent/*: copia de datos y archivos. Solo páginas servidas por este mismo servidor pueden usarla. */
  async function agentApi(req, res) {
    const self = `http://${req.headers.host}`;
    const origin = req.headers.origin;
    const send = (code, body, type = "application/json") => { res.writeHead(code, { "content-type": type, "cache-control": "no-store" }).end(body); };
    // Una web ajena podría intentar escribir aquí: se exige la cabecera propia (obliga a un preflight que no se responde) y el mismo origen.
    if (req.headers["x-dentassist"] !== "1" || (origin && origin !== self) || req.headers["sec-fetch-site"] === "cross-site") return send(403, "{}");
    const url = new URL(req.url, self);
    if (url.pathname === "/agent/ping") return send(200, JSON.stringify({ agent: true, online: isOnline() }));
    const m = url.pathname.match(/^\/agent\/(kv|blob)$/);
    if (!m) return send(404, "{}");
    const st = stores[m[1]];
    const k = url.searchParams.get("k");
    if (req.method === "GET" && k === null) return send(200, JSON.stringify(st.keys()));
    if (req.method === "DELETE" && k === null) { st.clear(); return send(200, "{}"); }
    if (k === null || k === "") return send(400, "{}");
    if (req.method === "GET") { const b = st.get(k); return b ? send(200, b, "application/octet-stream") : send(404, "{}"); }
    if (req.method === "DELETE") { st.del(k); return send(200, "{}"); }
    if (req.method === "PUT") {
      const chunks = [];
      let n = 0;
      for await (const c of req) { n += c.length; if (n > 200 * 1024 * 1024) return send(413, "{}"); chunks.push(c); }
      st.put(k, Buffer.concat(chunks));
      return send(200, "{}");
    }
    return send(405, "{}");
  }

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
    // Solo rutas del propio sitio («/algo»): nada de URL absolutas ni «//otro-host» que pudieran salir hacia otro servidor.
    if (!req.url.startsWith("/") || req.url.startsWith("//") || req.url.includes("\\")) { res.writeHead(400).end(); return; }
    try {
      if (req.url.startsWith("/agent/")) return await agentApi(req, res);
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
    server, get, warm, cache, stores,
    listen: (port) => new Promise((ok, fail) => { server.once("error", fail); server.listen(port, "127.0.0.1", () => ok(server.address().port)); }),
    close: () => new Promise((ok) => server.close(ok)),
  };
}
module.exports = { createProxy };
