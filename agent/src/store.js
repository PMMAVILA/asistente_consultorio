// Almacén en disco clave → bytes (copias de datos, cola de cambios, archivos de pacientes).
// Los nombres de archivo salen de la clave en base64url: nada de la clave llega al sistema de archivos tal cual.
const fs = require("node:fs");
const path = require("node:path");

const enc = (k) => Buffer.from(k, "utf8").toString("base64url");
const dec = (f) => Buffer.from(f, "base64url").toString("utf8");

function createStore(dir) {
  fs.mkdirSync(dir, { recursive: true });
  const file = (k) => path.join(dir, enc(k));
  return {
    get(k) { try { return fs.readFileSync(file(k)); } catch { return null; } },
    put(k, bytes) {
      const f = file(k);
      const tmp = f + ".tmp";
      fs.writeFileSync(tmp, bytes);
      fs.renameSync(tmp, f); // escritura atómica: un corte de luz no deja un archivo a medias
    },
    del(k) { try { fs.unlinkSync(file(k)); } catch { /* ya no existe */ } },
    keys() { return fs.readdirSync(dir).filter((f) => !f.endsWith(".tmp")).map(dec); },
    clear() { for (const f of fs.readdirSync(dir)) fs.unlinkSync(path.join(dir, f)); },
    size() { return fs.readdirSync(dir).reduce((n, f) => n + fs.statSync(path.join(dir, f)).size, 0); },
  };
}
module.exports = { createStore };
