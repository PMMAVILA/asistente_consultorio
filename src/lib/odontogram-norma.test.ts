import { describe, expect, it } from "vitest";
import { textoHallazgo } from "./odontogram-norma";
import { CATALOGO, DEF, agregar, colorOf, columnOf, desdeAnterior, emptyChart, fijar, medir, quitar, recuadros, simplificar, zonaComoForma, zonaDe } from "./odontogram-norma";

const rect = (x0: number, y0: number, x1: number, y1: number): [number, number][] => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];

describe("odontograma según la norma", () => {
  it("el color lo manda la norma y el estado cambia el de los tratamientos", () => {
    expect(colorOf({ kind: "caries" })).toBe("rojo");
    expect(colorOf({ kind: "ausente" })).toBe("azul");
    expect(colorOf({ kind: "restauracion", estado: "bueno" })).toBe("azul");
    expect(colorOf({ kind: "restauracion", estado: "malo" })).toBe("rojo");
    expect(colorOf({ kind: "corona_temporal" })).toBe("rojo");
  });
  it("catálogo: todas las patologías y anomalías de la norma, sin repetidos", () => {
    expect(new Set(CATALOGO.map((d) => d.kind)).size).toBe(CATALOGO.length);
    expect(CATALOGO.length).toBeGreaterThanOrEqual(33 - 2); // la norma numera hasta 1.33 (no hay 1.24); aparato = 2, etc.
    expect(DEF("restauracion").siglas).toEqual(["AM", "R", "IV", "IM", "IE"]);
  });
  it("mide el tamaño de lo dibujado: simple, compuesta o compleja", () => {
    const una = medir([zonaComoForma("center")], 16);
    expect(una.clase).toBe("simple");
    expect(una.superficies).toEqual(["O"]);
    const dos = medir([zonaComoForma("center"), zonaComoForma("right")], 16); // diente 16: derecha = mesial
    expect(dos.clase).toBe("compuesta");
    expect(dos.superficies.sort()).toEqual(["M", "O"]);
    const tres = medir([zonaComoForma("center"), zonaComoForma("right"), zonaComoForma("left")], 16);
    expect(tres.clase).toBe("compleja");
    expect(medir([], 16).clase).toBeNull();
  });
  it("un dibujo pequeño que roza otra zona no la cuenta", () => {
    const m = medir([rect(35, 35, 65, 65), rect(66, 40, 70, 44)], 11);
    expect(m.clase).toBe("simple");
  });
  it("zonas: centro, y cuatro lados", () => {
    expect(zonaDe(50, 50)).toBe("center");
    expect(zonaDe(50, 10)).toBe("top");
    expect(zonaDe(50, 90)).toBe("bottom");
    expect(zonaDe(10, 50)).toBe("left");
    expect(zonaDe(90, 50)).toBe("right");
    expect(zonaDe(120, 50)).toBeNull();
  });
  it("las temporales quedan bajo las permanentes que reemplazan", () => {
    expect(columnOf(55)).toBe(columnOf(15));
    expect(columnOf(61)).toBe(columnOf(21));
    expect(columnOf(85)).toBe(columnOf(45));
  });
  it("el odontograma fijado es inalterable", () => {
    let c = agregar(emptyChart(), { id: "a", kind: "caries", teeth: [16], shapes: [zonaComoForma("center")], at: "2026-11-18T10:00:00Z" });
    c = fijar(c, "u1");
    expect(agregar(c, { id: "b", kind: "ausente", teeth: [18], at: "x" }).items).toHaveLength(1);
    expect(quitar(c, "a").items).toHaveLength(1);
  });
  it("quitar deja constancia en el registro de cambios", () => {
    let c = agregar(emptyChart(), { id: "a", kind: "restauracion", estado: "malo", sigla: "AM", teeth: [36], shapes: [zonaComoForma("center")], at: "t1", by: "u1" });
    c = quitar(c, "a", "u2", "t2");
    expect(c.items).toHaveLength(0);
    expect(c.log.map((l) => l.text)).toEqual([expect.stringContaining("Se registró: 36 · restauración (AM) en mal estado"), expect.stringContaining("Se quitó")]);
  });
  it("recuadros: siglas por pieza con su color", () => {
    const r = recuadros([
      { id: "1", kind: "restauracion", estado: "malo", sigla: "AM", teeth: [16], at: "" },
      { id: "2", kind: "tratamiento_pulpar", estado: "bueno", sigla: "TC", teeth: [16], at: "" },
      { id: "3", kind: "desgaste", teeth: [11], at: "" },
      { id: "4", kind: "diastema", teeth: [11, 21], at: "" },
    ]);
    expect(r.get(16)).toEqual([{ sigla: "AM", color: "rojo", id: "1" }, { sigla: "TC", color: "azul", id: "2" }]);
    expect(r.get(11)).toEqual([{ sigla: "DES", color: "azul", id: "3" }]);
    expect(r.has(21)).toBe(false);
  });
  it("convierte el odontograma anterior sin perder hallazgos", () => {
    const c = desdeAnterior({ "18": { s: { O: "caries", V: "obturado" }, w: null, n: "sensible" }, "11": { s: {}, w: "corona", n: "" }, "21": { s: {}, w: "extraccion", n: "" } }, "u1", "t");
    expect(c.items.map((i) => i.kind).sort()).toEqual(["caries", "corona_definitiva", "restauracion"]);
    expect(c.spec).toContain("18: sensible");
    expect(c.spec).toContain("21: extracción indicada");
  });
  it("simplifica un trazo a mano", () => {
    const pts = Array.from({ length: 500 }, (_, i) => [i / 5, 50] as [number, number]);
    expect(simplificar(pts).length).toBeLessThanOrEqual(80);
  });
});

import { poner } from "./odontogram-norma";
describe("poner", () => {
  it("el mismo tipo en la misma pieza se actualiza, no se duplica", () => {
    let c = poner(emptyChart(), { id: "a", kind: "corona_definitiva", estado: "bueno", sigla: "CC", teeth: [26], at: "t1" });
    c = poner(c, { id: "b", kind: "corona_definitiva", estado: "malo", sigla: "CMC", teeth: [26], at: "t2" });
    expect(c.items).toHaveLength(1);
    expect(c.items[0]).toMatchObject({ id: "a", estado: "malo", sigla: "CMC" });
    c = poner(c, { id: "c", kind: "caries", teeth: [26], shapes: [], at: "t3" });
    c = poner(c, { id: "d", kind: "caries", teeth: [26], shapes: [], at: "t4" });
    expect(c.items.filter((i) => i.kind === "caries")).toHaveLength(2);
  });
});

import { observar } from "./odontogram-norma";
describe("observaciones", () => {
  it("se agregan aunque el odontograma esté fijado, con pieza opcional, y no se pueden borrar", () => {
    let c = fijar(emptyChart(), "u1");
    c = observar(c, "  Torus palatino  ", "Ana", undefined, "t1");
    c = observar(c, "Mancha blanquecina", "Ana", 36, "t2");
    c = observar(c, "   ", "Ana");
    c = observar(c, "Pieza inexistente", "Ana", 99, "t3");
    expect(c.obs?.map((o) => [o.text, o.tooth])).toEqual([["Torus palatino", undefined], ["Mancha blanquecina", 36], ["Pieza inexistente", undefined]]);
    expect(c.locked).toBeTruthy();
    expect(c.log).toHaveLength(3);
  });
});

import { copiar, emptyV2, reabrir, reiniciar } from "./odontogram-norma";
describe("administrador y copias históricas", () => {
  it("reabrir quita el bloqueo y deja constancia; reiniciar vacía lo graficado", () => {
    let c = agregar(emptyChart(), { id: "a", kind: "ausente", teeth: [18], at: "t" });
    c = fijar(c, "u1");
    const r = reabrir(c, "Admin", "t2");
    expect(r.locked).toBeUndefined();
    expect(r.items).toHaveLength(1);
    expect(r.log.at(-1)!.text).toContain("reabrió");
    expect(agregar(r, { id: "b", kind: "ausente", teeth: [17], at: "t" }).items).toHaveLength(2);
    const z = reiniciar(c, "Admin", "t3");
    expect(z.items).toHaveLength(0);
    expect(z.locked).toBeUndefined();
    expect(z.log.at(-1)!.text).toContain("eliminó");
    expect(reabrir(emptyChart())).toEqual(emptyChart());
  });
  it("la copia histórica es independiente del original", () => {
    let v = emptyV2();
    v = { ...v, initial: agregar(v.initial, { id: "a", kind: "ausente", teeth: [18], at: "t" }) };
    v = copiar(v, "initial", "Fijado", "Ana", undefined, "t1");
    v = { ...v, initial: reiniciar(v.initial, "Admin", "t2") };
    expect(v.initial.items).toHaveLength(0);
    expect(v.historial).toHaveLength(1);
    expect(v.historial![0].chart.items).toHaveLength(1);
    let w = v;
    for (let i = 0; i < 70; i++) w = copiar(w, "evolution", "Impresión", "Ana", "2026-11-19");
    expect(w.historial).toHaveLength(60);
    expect(w.historial!.at(-1)!.expedicion).toBe("2026-11-19");
  });
});

import { puenteValido } from "./odontogram-norma";
describe("puente", () => {
  it("lleva dos o más piezas del mismo maxilar, ordenadas en el esquema", () => {
    expect(puenteValido([33, 41, 43, 42, 31, 32])).toEqual({ ok: true, teeth: [43, 42, 41, 31, 32, 33] });
    expect(puenteValido([43])).toMatchObject({ ok: false });
    expect(puenteValido([13, 43])).toMatchObject({ ok: false });
    expect(puenteValido([13, 13])).toMatchObject({ ok: false });
  });
  it("el material sale en el recuadro de cada pieza, con el color del estado, y en el texto", () => {
    const f = { id: "p", kind: "puente" as const, teeth: [43, 42, 41], estado: "malo" as const, sigla: "CMP", at: "t" };
    const r = recuadros([f]);
    expect([43, 42, 41].map((n) => r.get(n)?.[0])).toEqual([0, 1, 2].map(() => ({ sigla: "CMP", color: "rojo", id: "p" })));
    expect(textoHallazgo(f)).toBe("43, 42, 41 · puente (CMP) en mal estado");
    expect(colorOf({ kind: "puente", estado: "bueno" })).toBe("azul");
  });
});

import { editarCuadro, restablecerCuadro } from "./odontogram-norma";
describe("sellante y texto libre en recuadros", () => {
  it("el sellante lleva la letra S, azul si está bien y rojo si está mal", () => {
    const ok = recuadros([{ id: "s", kind: "sellante", estado: "bueno", teeth: [16], at: "" }]);
    expect(ok.get(16)).toEqual([{ sigla: "S", color: "azul", id: "s" }]);
    const mal = recuadros([{ id: "s", kind: "sellante", estado: "malo", teeth: [16], at: "" }]);
    expect(mal.get(16)![0].color).toBe("rojo");
  });
  it("texto libre: se escribe y se elige azul o rojo; también se puede editar el de cualquier hallazgo", () => {
    let c = poner(emptyChart(), { id: "t", kind: "texto", teeth: [24], sigla: "Obs", estado: "malo", at: "t1" });
    expect(recuadros(c.items).get(24)).toEqual([{ sigla: "Obs", color: "rojo", id: "t" }]);
    c = editarCuadro(c, "t", "  Control en 3 meses largo  ", "azul", "Ana", "t2");
    expect(recuadros(c.items).get(24)![0]).toMatchObject({ sigla: "Control en 3", color: "azul" });
    c = poner(c, { id: "a", kind: "restauracion", estado: "bueno", sigla: "AM", teeth: [36], shapes: [], at: "t3" });
    c = editarCuadro(c, "a", "R", "rojo", "Ana", "t4");
    expect(recuadros(c.items).get(36)![0]).toMatchObject({ sigla: "R", color: "rojo" });
    expect(c.items.find((i) => i.id === "a")!.sigla).toBe("AM");
    c = restablecerCuadro(c, "a", "Ana", "t5");
    expect(recuadros(c.items).get(36)![0]).toMatchObject({ sigla: "AM", color: "azul" });
    expect(editarCuadro(fijar(c), "a", "X", "rojo").items).toEqual(fijar(c).items);
  });
});

describe("texto libre: lista de hallazgos", () => {
  it("dice el color escrito, no el estado", () => {
    expect(textoHallazgo({ id: "t", kind: "texto", teeth: [24], sigla: "Obs", estado: "malo", at: "" })).toBe("24 · texto libre en recuadro «Obs» en rojo");
  });
});

describe("diente en erupción", () => {
  it("está en el catálogo (anomalía, azul) y no lleva sigla", () => {
    expect(DEF("en_erupcion")).toMatchObject({ grupo: "Anomalía", color: "fijo-azul", modo: "diente" });
    expect(colorOf({ kind: "en_erupcion" })).toBe("azul");
    expect(recuadros([{ id: "e", kind: "en_erupcion", teeth: [17], at: "" }]).has(17)).toBe(false);
    expect(textoHallazgo({ id: "e", kind: "en_erupcion", teeth: [17], at: "" })).toBe("17 · diente en erupción");
  });
});
