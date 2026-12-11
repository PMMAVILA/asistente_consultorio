import { beforeEach, describe, expect, it } from "vitest";
import { BETA_SOL, loadSunatConfig, type StoredConfig } from "./config";
import { serieFor } from "./series";
import { seal } from "./vault";
import type { SupabaseClient } from "@supabase/supabase-js";

const dbWith = (row: Partial<StoredConfig> | null) => ({ rpc: async () => ({ data: row }) }) as unknown as SupabaseClient;
const base = (): StoredConfig => ({
  ruc: "20616636074", razon_social: "EMPRESA SAC", nombre_comercial: null, direccion: null, env: "beta", sol_user: "REAL", sol_pass_enc: null,
  key_enc: null, cert_pem: "CERT", cert_subject: null, cert_expires: null, updated_at: null,
});

describe("loadSunatConfig", () => {
  beforeEach(() => {
    process.env.SUNAT_ENC_KEY = Buffer.alloc(32, 3).toString("base64");
    for (const k of Object.keys(process.env)) if (k.startsWith("SUNAT_") && k !== "SUNAT_ENC_KEY") delete process.env[k];
  });

  it("en pruebas usa el usuario MODDATOS aunque haya clave SOL real, y no la descifra", async () => {
    const c = await loadSunatConfig(dbWith({ ...base(), sol_pass_enc: "basura-que-no-se-puede-descifrar", key_enc: seal("LLAVE") }), "x");
    expect(c?.cred.solUser).toBe(BETA_SOL.user);
    expect(c?.cred.solPass).toBe(BETA_SOL.pass);
    expect(c?.cred.keyPem).toBe("LLAVE");
    expect(c?.issuer.ruc).toBe("20616636074");
  });
  it("en pruebas no exige clave SOL guardada", async () => {
    const c = await loadSunatConfig(dbWith({ ...base(), sol_user: null, key_enc: seal("LLAVE") }), "x");
    expect(c?.source).toBe("app");
  });
  it("en producción usa la clave SOL real", async () => {
    const c = await loadSunatConfig(dbWith({ ...base(), env: "prod", sol_pass_enc: seal("secreta"), key_enc: seal("LLAVE") }), "x");
    expect(c?.cred).toMatchObject({ solUser: "REAL", solPass: "secreta", env: "prod" });
  });
  it("en producción sin clave SOL no hay configuración", async () => {
    expect(await loadSunatConfig(dbWith({ ...base(), env: "prod", sol_pass_enc: null, key_enc: seal("LLAVE") }), "x")).toBeNull();
  });
  it("sin nada guardado ni variables devuelve null", async () => {
    expect(await loadSunatConfig(dbWith(null), "x")).toBeNull();
  });
});

describe("series", () => {
  it("producción y pruebas no comparten serie", () => {
    expect(serieFor("03", "prod")).toBe("B001");
    expect(serieFor("01", "prod")).toBe("F001");
    expect(serieFor("03", "prod", true)).toBe("BC01");
    expect(serieFor("03", "beta")).toBe("B999");
    expect(serieFor("01", "beta", true)).toBe("FC99");
  });
});
