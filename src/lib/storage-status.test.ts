import { describe, expect, it } from "vitest";
import { LIMITS, fmtBytes, levelOf, meters, overall } from "./backend/storage-status";

const S = (files: number, media: number, db: number) => ({ files_bytes: files, files_count: 0, media_bytes: media, db_bytes: db, top: [] });

describe("estado del almacenamiento", () => {
  it("formatea tamaños", () => {
    expect(fmtBytes(500 * 1024)).toBe("500 KB");
    expect(fmtBytes(52161598)).toBe("49.7 MB");
    expect(fmtBytes(1.5 * 1024 ** 3)).toBe("1.50 GB");
  });
  it("semáforo: verde bajo 70 %, amarillo desde 70 %, rojo desde 90 %", () => {
    expect([levelOf(10), levelOf(70), levelOf(89.9), levelOf(90), levelOf(100)]).toEqual(["ok", "warn", "warn", "bad", "bad"]);
  });
  it("suma documentos y medios en el medidor de archivos y avisa con el peor medidor", () => {
    const [files, db] = meters(S(400 * 1024 ** 2, 52 * 1024 ** 2, 16 * 1024 ** 2));
    expect(files.used).toBe(452 * 1024 ** 2);
    expect(files.limit).toBe(LIMITS.files);
    expect(Math.round(files.pct)).toBe(44);
    expect(db.level).toBe("ok");
    expect(overall(S(400 * 1024 ** 2, 52 * 1024 ** 2, 16 * 1024 ** 2)).level).toBe("ok");
    const warn = overall(S(800 * 1024 ** 2, 0, 0));
    expect(warn.level).toBe("warn");
    expect(warn.text).toContain("Almacenamiento de archivos");
    expect(overall(S(0, 0, 480 * 1024 ** 2)).level).toBe("bad");
  });
  it("incluye las conexiones como tercer medidor cuando la base las informa", () => {
    expect(meters(S(0, 0, 0))).toHaveLength(2);
    const ms = meters({ ...S(0, 0, 0), conns: 54, max_conns: 60 });
    expect(ms).toHaveLength(3);
    expect(ms[2]).toMatchObject({ key: "conns", used: 54, limit: 60, level: "bad" });
    expect(overall({ ...S(0, 0, 0), conns: 54, max_conns: 60 }).text).toContain("Conexiones a la base de datos");
    expect(overall({ ...S(0, 0, 0), conns: 15, max_conns: 60 }).level).toBe("ok");
  });
});
