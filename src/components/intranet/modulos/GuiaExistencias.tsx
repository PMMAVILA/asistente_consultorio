"use client";
import { TABLA5 } from "@/lib/sunat-inventario";

/** Leyenda: cómo clasificar un producto del consultorio según la Tabla 5 de SUNAT (la que usa el kardex). */
export const GUIA_EXISTENCIAS: { code: "03" | "05" | "01" | "99"; use: string; examples: string }[] = [
  { code: "03", use: "Se gasta al atender y forma parte del tratamiento", examples: "Resina, anestesia, ionómero, cemento, acrílico, yeso, silicona de impresión, gutapercha, limas, agujas, hipoclorito, ácido grabador, adhesivo" },
  { code: "05", use: "Útiles y descartables de apoyo, de uso diario", examples: "Guantes, mascarillas, gasas, algodón, baberos, eyectores, vasos, campos, desinfectante, papel toalla, útiles de oficina, limpieza" },
  { code: "01", use: "Se compra para vender tal cual, sin usarlo en un tratamiento", examples: "Cepillos, pastas dentales, enjuague bucal, hilo y cepillos interdentales, blanqueadores de venta, protectores bucales" },
  { code: "99", use: "No calza en los anteriores (hay que especificarlo)", examples: "Instrumental pequeño que se repone, uniformes, material de capacitación" },
];

export function GuiaExistencias() {
  return (
    <details style={{ borderRadius: 12, boxShadow: "inset 0 0 0 1px var(--line)", padding: "10px 12px", fontSize: 13 }}>
      <summary style={{ cursor: "pointer", fontWeight: 700, color: "var(--brand-text)", minHeight: 28 }}>¿Cómo clasifico mi producto? Ver guía de tipos de existencia</summary>
      <div style={{ display: "flex", flexDirection: "column", gap: 8, marginTop: 10 }}>
        {GUIA_EXISTENCIAS.map((g) => (
          <div key={g.code} style={{ display: "flex", flexDirection: "column", gap: 3, padding: "10px 12px", borderRadius: 10, background: "var(--surface-2, rgba(127,127,127,.08))", lineHeight: 1.45 }}>
            <b style={{ fontSize: 13 }}>{g.code} · {TABLA5[g.code]}</b>
            <span>{g.use}</span>
            <span style={{ color: "var(--ink-500)" }}><b style={{ fontWeight: 600 }}>Ejemplos:</b> {g.examples}</span>
          </div>
        ))}
        <p style={{ margin: "8px 0 0", color: "var(--ink-500)" }}>Ante la duda, usa 05 (suministros diversos). Equipos y mobiliario que duran años (sillón, autoclave, compresora) no van en el inventario: son activos fijos.</p>
      </div>
    </details>
  );
}
