import { execSync } from "node:child_process";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { check, fromPfx } from "./cert";
import { open, seal, vaultReady } from "./vault";

const KEY = Buffer.alloc(32, 7).toString("base64");

describe("vault", () => {
  const old = process.env.SUNAT_ENC_KEY;
  beforeEach(() => { process.env.SUNAT_ENC_KEY = KEY; });
  afterEach(() => { if (old === undefined) delete process.env.SUNAT_ENC_KEY; else process.env.SUNAT_ENC_KEY = old; });

  it("cifra y descifra", () => {
    const s = seal("mi-clave-SOL");
    expect(s).not.toContain("mi-clave");
    expect(open(s)).toBe("mi-clave-SOL");
  });
  it("cada cifrado es distinto (IV aleatorio)", () => { expect(seal("x")).not.toBe(seal("x")); });
  it("detecta alteraciones", () => {
    const [v, iv, tag, ct] = seal("secreto").split(".");
    const bad = Buffer.from(ct, "base64"); bad[0] ^= 1;
    expect(() => open([v, iv, tag, bad.toString("base64")].join("."))).toThrow();
  });
  it("sin llave no cifra", () => {
    delete process.env.SUNAT_ENC_KEY;
    expect(vaultReady()).toBe(false);
    expect(() => seal("x")).toThrow("ENC_KEY");
  });
  it("rechaza una llave de largo incorrecto", () => {
    process.env.SUNAT_ENC_KEY = Buffer.alloc(16).toString("base64");
    expect(vaultReady()).toBe(false);
  });
});

describe("certificado", () => {
  const dir = mkdtempSync(path.join(tmpdir(), "cert-"));
  const sh = (c: string) => execSync(c, { cwd: dir, stdio: "pipe" });
  sh(`openssl req -x509 -newkey rsa:2048 -nodes -keyout key.pem -out cert.pem -days 30 -subj "/CN=PRUEBA CERT" 2>/dev/null`);
  sh(`openssl req -x509 -newkey rsa:2048 -nodes -keyout key2.pem -out cert2.pem -days 30 -subj "/CN=OTRO" 2>/dev/null`);
  sh(`openssl req -x509 -newkey rsa:2048 -nodes -keyout old.pem -out old-cert.pem -days 1 -subj "/CN=VENCIDO" -set_serial 5 2>/dev/null`);
  const read = (f: string) => readFileSync(path.join(dir, f), "utf8");

  it("lee un .pfx moderno (AES) con su contraseña", () => {
    sh(`openssl pkcs12 -export -inkey key.pem -in cert.pem -out m.pfx -passout pass:clave123`);
    const r = fromPfx(readFileSync(path.join(dir, "m.pfx")), "clave123");
    expect(r.subject).toContain("PRUEBA CERT");
    expect(r.keyPem).toContain("PRIVATE KEY");
  });
  it("lee un .pfx antiguo (3DES/SHA1)", () => {
    sh(`openssl pkcs12 -export -legacy -inkey key.pem -in cert.pem -out l.pfx -passout pass:clave123 2>/dev/null || openssl pkcs12 -export -keypbe PBE-SHA1-3DES -certpbe PBE-SHA1-3DES -macalg sha1 -inkey key.pem -in cert.pem -out l.pfx -passout pass:clave123`);
    expect(fromPfx(readFileSync(path.join(dir, "l.pfx")), "clave123").subject).toContain("PRUEBA CERT");
  });
  it("contraseña incorrecta", () => {
    expect(() => fromPfx(readFileSync(path.join(dir, "m.pfx")), "mala")).toThrow(/contraseña/);
  });
  it("PEM: acepta el par correcto y rechaza uno cruzado", () => {
    expect(check(read("key.pem"), read("cert.pem")).subject).toContain("PRUEBA CERT");
    expect(() => check(read("key.pem"), read("cert2.pem"))).toThrow(/no corresponde/);
  });
  it("rechaza basura", () => {
    expect(() => check("x", "y")).toThrow();
  });
});
