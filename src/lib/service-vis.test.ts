import { describe, expect, it } from "vitest";
import { type Media, type Service, SERVICE_VIS, bookServices, visFlags, visOf, webServices } from "./media";

const S = (id: number, name: string, extra: Partial<Service> = {}): Service => ({ id, name, desc: "", price: "", ...extra });
const media = { services: [S(1, "Ortodoncia"), S(2, "Limpieza"), S(3, "Consulta", { web: false }), S(4, "Carilla", { web: false, book: true }), S(5, "Apicectomía", { web: false, book: true }), S(6, "Inactivo", { on: false, book: true, web: false })] } as unknown as Media;

describe("visibilidad de servicios", () => {
  it("el landing solo muestra los marcados para el sitio", () => {
    expect(webServices(media).map((s) => s.name)).toEqual(["Ortodoncia", "Limpieza"]);
  });
  it("la reserva suma los «solo reserva», sin internos ni inactivos, en orden alfabético", () => {
    expect(bookServices(media).map((s) => s.name)).toEqual(["Apicectomía", "Carilla", "Limpieza", "Ortodoncia"]);
  });
  it("visOf y visFlags son inversas", () => {
    for (const v of SERVICE_VIS) expect(visOf(visFlags(v))).toBe(v);
  });
});
