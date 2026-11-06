// @vitest-environment node
import { describe, expect, it } from "vitest";
import { encryptBackup } from "./backup-crypto";
import { isEncryptedBackup, parseBackupText } from "./backend/restore";

const backup = { app: "DentAssist", version: 1, createdAt: "2026-11-04T08:00:00Z", clinic: { id: "c1", slug: "x", name: "X" }, tables: { patients: [{ id: 1, name: "Ana" }] } };

describe("leer un respaldo para restaurar", () => {
  it("acepta un respaldo sin cifrar", async () => {
    const d = await parseBackupText(JSON.stringify(backup));
    expect(d.tables.patients).toHaveLength(1);
  });
  it("pide la contraseña de un respaldo cifrado y rechaza una incorrecta", async () => {
    const enc = await encryptBackup(JSON.stringify(backup), "clave-buena");
    expect(isEncryptedBackup(enc)).toBe(true);
    await expect(parseBackupText(enc)).rejects.toThrow(/contraseña/);
    await expect(parseBackupText(enc, "otra")).rejects.toThrow(/incorrecta/);
    expect((await parseBackupText(enc, "clave-buena")).clinic).toMatchObject({ id: "c1" });
  });
  it("rechaza archivos que no son un respaldo de DentAssist", async () => {
    await expect(parseBackupText("no es json")).rejects.toThrow(/válido/);
    await expect(parseBackupText(JSON.stringify({ app: "Otra", tables: {} }))).rejects.toThrow(/DentAssist/);
    await expect(parseBackupText(JSON.stringify({ ...backup, clinic: null }))).rejects.toThrow(/DentAssist/);
  });
});
