import { describe, expect, it } from "vitest";
import { checkPassword, makeVerifier, verifierKey } from "./offline-auth";

describe("offline-auth", () => {
  it("acepta la contraseña correcta y rechaza otras", async () => {
    const v = await makeVerifier("Ana@Clinica.pe ", "u1", "secreto123");
    expect(v.email).toBe("ana@clinica.pe");
    expect(await checkPassword(v, "secreto123")).toBe(true);
    expect(await checkPassword(v, "secreto124")).toBe(false);
    expect(await checkPassword(v, "")).toBe(false);
  });
  it("no guarda la contraseña y usa sal distinta cada vez", async () => {
    const a = await makeVerifier("a@b.pe", "u", "clave-larga-1");
    const b = await makeVerifier("a@b.pe", "u", "clave-larga-1");
    expect(JSON.stringify(a)).not.toContain("clave-larga-1");
    expect(a.salt).not.toBe(b.salt);
    expect(a.hash).not.toBe(b.hash);
  });
  it("la clave de almacenamiento ignora mayúsculas y espacios", () => {
    expect(verifierKey(" Ana@Clinica.PE")).toBe("auth:ana@clinica.pe");
  });
});
