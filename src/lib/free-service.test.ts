import { describe, expect, it } from "vitest";
import { type Service, freeServiceOf, isFreeItem } from "./media";

const services: Service[] = [
  { id: 1, name: "Canasta Navideña", desc: "", price: "0", free: true, freeRef: 118, freeCode: "16" },
  { id: 2, name: "Evaluación", desc: "", price: "" },
  { id: 3, name: "Limpieza", desc: "", price: "120" },
];

describe("servicios sin costo", () => {
  it("encuentra el servicio marcado aunque el tratamiento lleve cantidad", () => {
    expect(freeServiceOf(services, "Canasta Navideña")?.id).toBe(1);
    expect(freeServiceOf(services, "Canasta Navideña ×3")?.id).toBe(1);
    expect(freeServiceOf(services, "Evaluación")).toBeUndefined();
  });
  it("solo un tratamiento a S/ 0 de un servicio marcado admite cobros de S/ 0", () => {
    expect(isFreeItem({ name: "Canasta Navideña", price: 0 }, services)).toBe(true);
    expect(isFreeItem({ name: "Otro regalo", price: 0, free: true }, services)).toBe(true);
    // servicio sin precio definido o con precio: no es gratuito
    expect(isFreeItem({ name: "Evaluación", price: 0 }, services)).toBe(false);
    expect(isFreeItem({ name: "Limpieza", price: 0 }, services)).toBe(false);
    // con precio mayor a 0 nunca es gratuito
    expect(isFreeItem({ name: "Canasta Navideña", price: 50 }, services)).toBe(false);
    expect(isFreeItem(undefined, services)).toBe(false);
  });
});
