// @vitest-environment node
import { describe, expect, it } from "vitest";
import { createDecipheriv, pbkdf2Sync } from "node:crypto";
import { decryptBackup, encryptBackup } from "./backup-crypto";

describe("respaldo cifrado", () => {
  it("se descifra con la contraseña correcta y falla con otra", async () => {
    const texto = JSON.stringify({ pacientes: [{ name: "Ñandú Pérez", dni: "12345678" }] });
    const c = await encryptBackup(texto, "clave-segura");
    expect(c).not.toContain("Ñandú");
    expect(await decryptBackup(c, "clave-segura")).toBe(texto);
    await expect(decryptBackup(c, "otra")).rejects.toThrow(/incorrecta/);
    const f = JSON.parse(c);
    f.data = f.data.slice(0, -4) + "AAAA"; // archivo alterado
    await expect(decryptBackup(JSON.stringify(f), "clave-segura")).rejects.toThrow();
  });
  it("el script de línea de comandos usa el mismo formato", async () => {
    const c = JSON.parse(await encryptBackup("hola", "pw"));
    const key = pbkdf2Sync("pw", Buffer.from(c.salt, "base64"), c.iter, 32, "sha256");
    const raw = Buffer.from(c.data, "base64");
    const d = createDecipheriv("aes-256-gcm", key, Buffer.from(c.iv, "base64"));
    d.setAuthTag(raw.subarray(raw.length - 16));
    expect(Buffer.concat([d.update(raw.subarray(0, raw.length - 16)), d.final()]).toString()).toBe("hola");
  });
});

describe("función de copia automática", () => {
  it("usa el mismo cifrado que la app", async () => {
    const { encryptBackup: enc2 } = await import("../../supabase/functions/backup-b2/crypto");
    const { decryptBackup: dec1 } = await import("./backup-crypto");
    expect(await dec1(await enc2("copia diaria", "pw"), "pw")).toBe("copia diaria");
  });
});

describe("copia de documentos de pacientes (formato DAF1)", () => {
  it("cifra en binario, sin inflar, y se descifra con la contraseña correcta", async () => {
    const { fileEncryptor } = await import("../../supabase/functions/backup-b2/crypto");
    const { decryptFile } = await import("./backup-crypto");
    const orig = Uint8Array.from({ length: 200_000 }, (_, i) => (i * 31 + 7) % 256);
    const enc = await fileEncryptor("clave-segura");
    const out = await enc({ id: 5, patient_id: 9, name: "radiografía.png", path: "c/9/5-rx.png" }, orig);
    expect(out.length).toBeLessThan(orig.length + 200); // sin el +33 % del texto en base64
    const r = await decryptFile(out, "clave-segura");
    expect(r.meta).toMatchObject({ id: 5, name: "radiografía.png" });
    expect(Buffer.from(r.bytes).equals(Buffer.from(orig))).toBe(true);
    await expect(decryptFile(out, "otra")).rejects.toThrow(/incorrecta/);
    const roto = out.slice(); roto[roto.length - 3] ^= 1;
    await expect(decryptFile(roto, "clave-segura")).rejects.toThrow();
  });
  it("el script de línea de comandos lee el mismo formato", async () => {
    const { fileEncryptor } = await import("../../supabase/functions/backup-b2/crypto");
    const enc = await fileEncryptor("pw");
    const out = Buffer.from(await enc({ id: 1, patient_id: 2, name: "a.pdf" }, new TextEncoder().encode("hola")));
    const key = pbkdf2Sync("pw", out.subarray(8, 24), out.readUInt32BE(4), 32, "sha256");
    const ct = out.subarray(36);
    const d = createDecipheriv("aes-256-gcm", key, out.subarray(24, 36));
    d.setAuthTag(ct.subarray(ct.length - 16));
    const plain = Buffer.concat([d.update(ct.subarray(0, ct.length - 16)), d.final()]);
    expect(plain.subarray(4 + plain.readUInt32BE(0)).toString()).toBe("hola");
  });
});
