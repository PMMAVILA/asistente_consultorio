// Descifra las copias de documentos de pacientes (archivos .cifrado.bin de la carpeta «archivos/» de Backblaze) y los guarda con su nombre original.
// Uso:  node scripts/descifrar-archivo.mjs <archivo.cifrado.bin | carpeta> <carpeta-de-salida>
// La contraseña (la misma de las copias de seguridad) se pide por teclado.
import { mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { basename, join } from "node:path";
import { createInterface } from "node:readline";
import { createDecipheriv, pbkdf2Sync } from "node:crypto";

const [, , entrada, salida] = process.argv;
if (!entrada || !salida) { console.error("Uso: node scripts/descifrar-archivo.mjs <archivo.cifrado.bin | carpeta> <carpeta-de-salida>"); process.exit(1); }
const archivos = statSync(entrada).isDirectory() ? readdirSync(entrada).filter((f) => f.endsWith(".cifrado.bin")).map((f) => join(entrada, f)) : [entrada];
const rl = createInterface({ input: process.stdin, output: process.stdout });
rl.question("Contraseña de las copias: ", (pass) => {
  rl.close();
  mkdirSync(salida, { recursive: true });
  let ok = 0, mal = 0;
  const claves = new Map();
  for (const ruta of archivos) {
    try {
      const b = readFileSync(ruta);
      if (b.subarray(0, 4).toString() !== "DAF1") throw new Error("formato");
      const iter = b.readUInt32BE(4), salt = b.subarray(8, 24), iv = b.subarray(24, 36), ct = b.subarray(36);
      const ck = `${iter}:${salt.toString("hex")}`;
      if (!claves.has(ck)) claves.set(ck, pbkdf2Sync(pass, salt, iter, 32, "sha256"));
      const d = createDecipheriv("aes-256-gcm", claves.get(ck), iv);
      d.setAuthTag(ct.subarray(ct.length - 16));
      const plain = Buffer.concat([d.update(ct.subarray(0, ct.length - 16)), d.final()]);
      const mlen = plain.readUInt32BE(0);
      const meta = JSON.parse(plain.subarray(4, 4 + mlen).toString("utf8"));
      const nombre = `${meta.id}-${String(meta.name).replace(/[\\/:*?"<>|]/g, "_")}`;
      writeFileSync(join(salida, nombre), plain.subarray(4 + mlen));
      console.log(`OK  ${nombre}  (paciente ${meta.patient_id})`);
      ok++;
    } catch { console.error(`ERROR ${basename(ruta)}: contraseña incorrecta o archivo dañado`); mal++; }
  }
  console.log(`\nListo: ${ok} archivos recuperados${mal ? `, ${mal} con error` : ""}.`);
  process.exit(mal ? 1 : 0);
});
