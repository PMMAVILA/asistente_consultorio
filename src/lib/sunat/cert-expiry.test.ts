import { describe, expect, it } from "vitest";
import { certExpiry, certExpiryText } from "./cert-expiry";

const NOW = Date.parse("2026-12-11T12:00:00Z");
const inDays = (n: number) => new Date(NOW + n * 86_400_000).toISOString();

describe("certExpiry", () => {
  it("sin fecha no avisa", () => { expect(certExpiry(null, NOW)).toBeNull(); expect(certExpiry("basura", NOW)).toBeNull(); });
  it("lejos del vencimiento no avisa", () => expect(certExpiry(inDays(400), NOW)).toBeNull());
  it("a 90 días es «pronto»", () => expect(certExpiry(inDays(90), NOW)?.level).toBe("pronto"));
  it("a 30 días es «urgente»", () => expect(certExpiry(inDays(30), NOW)?.level).toBe("urgente"));
  it("vencido", () => { const c = certExpiry(inDays(-1), NOW); expect(c?.level).toBe("vencido"); expect(c!.days).toBeLessThan(0); });
  it("el texto trae la fecha y los días", () => {
    const t = certExpiryText(certExpiry("2029-12-10T00:00:00Z", Date.parse("2029-11-10T00:00:00Z"))!);
    expect(t.title).toContain("30 días"); expect(t.title).toContain("09/12/2029");
  });
  it("el texto de vencido", () => expect(certExpiryText(certExpiry(inDays(-5), NOW)!).title).toContain("venció"));
});
