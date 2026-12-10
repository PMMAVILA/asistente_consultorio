// Caché en disco de respuestas GET de la web (HTML, JS, CSS, fuentes, imágenes).
const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");

function createCache(dir) {
  fs.mkdirSync(dir, { recursive: true });
  const key = (url) => crypto.createHash("sha1").update(url).digest("hex");
  const file = (url) => path.join(dir, key(url));
  return {
    put(url, { status, headers, body }) {
      const f = file(url);
      fs.writeFileSync(f + ".body", body);
      fs.writeFileSync(f + ".json", JSON.stringify({ url, status, headers, savedAt: Date.now() }));
    },
    get(url) {
      const f = file(url);
      try {
        const meta = JSON.parse(fs.readFileSync(f + ".json", "utf8"));
        return { ...meta, body: fs.readFileSync(f + ".body") };
      } catch {
        return null;
      }
    },
    has: (url) => fs.existsSync(file(url) + ".json"),
  };
}
module.exports = { createCache };
