const test = require("node:test");
const assert = require("node:assert/strict");
const http = require("node:http");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { createProxy } = require("../src/proxy");

function fakeWeb() {
  let hits = 0;
  const srv = http.createServer((req, res) => {
    hits++;
    if (req.url === "/intranet") return res.writeHead(200, { "content-type": "text/html" }).end('<link href="/_next/static/a.css"><script src="/_next/static/b.js"></script>');
    if (req.url === "/_next/static/a.css") return res.writeHead(200, { "content-type": "text/css" }).end("body{background:url(/_next/static/f.woff2)}");
    if (req.url === "/_next/static/b.js") return res.writeHead(200, { "content-type": "text/javascript" }).end("console.log(1)");
    if (req.url === "/_next/static/f.woff2") return res.writeHead(200, { "content-type": "font/woff2" }).end("FONT");
    if (req.url === "/ir") return res.writeHead(302, { location: "http://UP/intranet" }).end();
    if (req.url === "/api/x") return res.writeHead(200).end("dinamico");
    res.writeHead(404).end();
  });
  return new Promise((ok) => srv.listen(0, "127.0.0.1", () => ok({ srv, url: `http://127.0.0.1:${srv.address().port}`, hits: () => hits })));
}

test("con internet guarda; sin internet responde desde el disco", async () => {
  const web = await fakeWeb();
  let online = true;
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "da-"));
  const p = createProxy({ upstream: web.url, cacheDir: dir, isOnline: () => online });
  await p.warm(["/intranet"]);
  const before = web.hits();
  assert.equal(before, 4); // html + css + js + fuente
  online = false;
  for (const [u, txt] of [["/intranet", "<link"], ["/_next/static/b.js", "console"], ["/_next/static/f.woff2", "FONT"]]) {
    const r = await p.get(u);
    assert.equal(r.status, 200);
    assert.equal(r.from, "cache");
    assert.match(r.body.toString(), new RegExp(txt));
  }
  assert.equal(web.hits(), before); // sin tocar la web
  assert.equal((await p.get("/otra")).status, 503);
  web.srv.close();
});

test("la web caída (aunque isOnline diga que sí) cae al disco; /api/ nunca se guarda", async () => {
  const web = await fakeWeb();
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "da-"));
  const p = createProxy({ upstream: web.url, cacheDir: dir, timeoutMs: 300 });
  await p.get("/intranet");
  await p.get("/api/x");
  await new Promise((ok) => web.srv.close(ok));
  assert.equal((await p.get("/intranet")).from, "cache");
  assert.equal((await p.get("/api/x")).status, 503);
});

test("servidor local: solo localhost, escrituras sin internet dan 503", async () => {
  const web = await fakeWeb();
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "da-"));
  let online = true;
  const p = createProxy({ upstream: web.url, cacheDir: dir, isOnline: () => online });
  const port = await p.listen(0);
  const ok = await fetch(`http://127.0.0.1:${port}/intranet`);
  assert.equal(ok.status, 200);
  assert.equal(ok.headers.get("x-dentassist-source"), "web");
  const bad = await fetch(`http://127.0.0.1:${port}/intranet`, { headers: { host: "evil.com" } }).catch(() => null);
  void bad; // fetch no permite cambiar Host; se prueba con http.request
  const code = await new Promise((r) => http.get({ host: "127.0.0.1", port, path: "/", headers: { host: "evil.com" } }, (res) => r(res.statusCode)));
  assert.equal(code, 403);
  online = false;
  const post = await fetch(`http://127.0.0.1:${port}/x`, { method: "POST", body: "{}" });
  assert.equal(post.status, 503);
  assert.equal((await fetch(`http://127.0.0.1:${port}/intranet`)).headers.get("x-dentassist-source"), "cache");
  await p.close();
  web.srv.close();
});

test("WARM_PATHS cubre todas las pantallas de src/lib/nav.ts", () => {
  const nav = fs.readFileSync(path.join(__dirname, "../../src/lib/nav.ts"), "utf8");
  const hrefs = [...nav.matchAll(/href: (?:"([^"]+)"|M \+ "([^"]+)")/g)].map((m) => m[1] || "/intranet/modulos/" + m[2]);
  const { WARM_PATHS } = require("../src/config");
  assert.ok(hrefs.length >= 13);
  for (const h of hrefs) assert.ok(WARM_PATHS.includes(h), "falta " + h);
});
