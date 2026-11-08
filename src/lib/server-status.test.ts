import { describe, expect, it } from "vitest";
import { type ServerPayload, type ServerRow, ago, installCommands, overallLevel, presence, serverChecks, upText } from "./backend/server-status";

const NOW = new Date("2026-11-07T12:00:00Z").getTime();
const at = (min: number) => new Date(NOW - min * 60_000).toISOString();
const good: ServerPayload = {
  v: 1, up: 90_000, mem_total: 8_000_000, mem_avail: 5_000_000, temp: 55, disk_errors: 0, timer: "active",
  root: { total: 100, used: 10, free: 90_000_000, pct: 10, ro: false }, bak: { dir: "/srv/r", dev: "/dev/sdc4", total: 100, used: 5, free: 190_000_000, pct: 5 },
  backup: { estado: "OK", ultima: "respaldo-2026-11-07.cifrado.json", revision: "2026-11-07 04:00:11", copias: 12, docs: 3 },
};
const row = (last: string | null, p: ServerPayload | null): ServerRow => ({ id: 1, name: "Laptop", created_at: at(9999), last_seen: last, payload: p });

describe("estado del servidor físico", () => {
  it("presencia: en línea, sin señal, caído y sin avisos", () => {
    expect(presence(at(3), NOW)).toMatchObject({ level: "ok", badge: "En línea" });
    expect(presence(at(30), NOW)).toMatchObject({ level: "warn", badge: "Sin señal" });
    expect(presence(at(300), NOW)).toMatchObject({ level: "bad", badge: "Caído" });
    expect(presence(null, NOW)).toMatchObject({ level: "none", badge: "Sin avisos" });
  });
  it("todo sano → verde", () => {
    expect(overallLevel(row(at(2), good), NOW)).toBe("ok");
    expect(serverChecks(good).find((c) => c.key === "backup")?.value).toContain("Correcta");
  });
  it("un disco en solo lectura, errores de disco o una descarga fallida → rojo", () => {
    expect(overallLevel(row(at(2), { ...good, root: { ...good.root!, ro: true } }), NOW)).toBe("bad");
    expect(overallLevel(row(at(2), { ...good, disk_errors: 4 }), NOW)).toBe("bad");
    expect(overallLevel(row(at(2), { ...good, backup: { ...good.backup!, estado: "FALLO" } }), NOW)).toBe("bad");
  });
  it("avisos amarillos: copia con aviso, memoria alta, espacio al 75 %, sin temporizador", () => {
    expect(overallLevel(row(at(2), { ...good, backup: { ...good.backup!, estado: "AVISO" } }), NOW)).toBe("warn");
    expect(overallLevel(row(at(2), { ...good, mem_avail: 800_000 }), NOW)).toBe("warn");
    expect(overallLevel(row(at(2), { ...good, bak: { ...good.bak!, pct: 75 } }), NOW)).toBe("warn");
    expect(overallLevel(row(at(2), { ...good, timer: "no-instalada" }), NOW)).toBe("warn");
    expect(overallLevel(row(at(2), { ...good, timer: "inactive" }), NOW)).toBe("warn");
    expect(overallLevel(row(at(2), { ...good, timer: "failed" }), NOW)).toBe("bad");
    expect(serverChecks({ ...good, timer: "no-instalada", timer_name: "x.timer" }).find((c) => c.key === "timer")?.value).toContain("No se encontró el temporizador «x.timer»");
    // «no-configurado»: no hay temporizador que revisar, así que esa línea no aparece ni avisa
    expect(serverChecks({ ...good, timer: "no-configurado" }).find((c) => c.key === "timer")).toBeUndefined();
    expect(overallLevel(row(at(2), { ...good, timer: "no-configurado" }), NOW)).toBe("ok");
    expect(serverChecks({ ...good, timer: "inactive" }).find((c) => c.key === "timer")?.value).not.toBe("Estado: inactive");
  });
  it("sin señal manda aunque el último aviso fuera sano", () => {
    expect(overallLevel(row(at(300), good), NOW)).toBe("bad");
  });
  it("tolera avisos incompletos y formatea tiempos", () => {
    expect(serverChecks(null)).toEqual([]);
    expect(serverChecks({ v: 1 }).find((c) => c.key === "backup")?.level).toBe("warn");
    expect(upText(90_000)).toBe("1 d 1 h");
    expect(upText(3_700)).toBe("1 h 1 min");
    expect(ago(30 * 60_000)).toBe("hace 30 min");
  });
  it("arma las órdenes de instalación", () => {
    const c = installCommands({ supaUrl: "https://x.supabase.co", supaKey: "k", base: "https://sitio.pe" });
    expect(c[0]).toContain("https://sitio.pe/servidor/instalar-reporte.sh");
    expect(c[2]).toContain("SUPA_URL=https://x.supabase.co");
    expect(c.join(" ")).not.toMatch(/[0-9a-f]{64}/);
  });
});

describe("alerta de servidor sin avisar", () => {
  it("solo cuenta los que pasaron de 15 minutos", async () => {
    const { silentServers } = await import("./backend/server-status");
    const now = Date.now(), at = (min: number) => new Date(now - min * 60_000).toISOString();
    const mk = (last: string | null) => ({ id: 1, name: "L", created_at: at(9999), last_seen: last, payload: null });
    expect(silentServers([mk(at(5)), mk(at(14))], now)).toHaveLength(0);
    expect(silentServers([mk(at(16)), mk(null)], now)).toHaveLength(1);
  });
});
