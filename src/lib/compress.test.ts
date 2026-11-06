import { describe, expect, it } from "vitest";
import { compressTarget, scaledSize } from "./patient-files";

describe("compresión de imágenes", () => {
  it("JPEG sigue en JPEG; PNG y WebP pasan a WebP; el PDF no se toca", () => {
    expect(compressTarget("foto.JPG")).toEqual({ mime: "image/jpeg", ext: "jpg" });
    expect(compressTarget("rx.png")).toEqual({ mime: "image/webp", ext: "webp" });
    expect(compressTarget("informe.pdf")).toBeNull();
  });
  it("reduce solo lo que pasa de 2560 px y nunca agranda", () => {
    expect(scaledSize(4000, 3000)).toEqual({ w: 2560, h: 1920 });
    expect(scaledSize(1200, 800)).toEqual({ w: 1200, h: 800 });
  });
});
