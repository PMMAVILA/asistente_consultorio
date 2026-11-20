/** Proformas (presupuestos): uno o varios planes (Plan A, Plan B…) con tratamientos, cantidad y precio unitario, listos para imprimir en la hoja de la clínica. */
export interface ProformaLine { id: string; qty: number; desc: string; unit: number }
export interface ProformaPlan { id: string; name: string; lines: ProformaLine[] }
export interface Proforma {
  id: string; date: string; patient: string; /** paciente registrado (si lo hay) */ patientId?: number;
  plans: ProformaPlan[]; note: string; by?: string; at: string;
}

const round2 = (n: number) => Math.round(n * 100) / 100;
export const lineTotal = (l: Pick<ProformaLine, "qty" | "unit">) => round2((Number(l.qty) || 0) * (Number(l.unit) || 0));
export const planTotal = (p: Pick<ProformaPlan, "lines">) => round2(p.lines.reduce((n, l) => n + lineTotal(l), 0));
export const planName = (i: number) => `Plan ${String.fromCharCode(65 + (i % 26))}`;

export function validateProforma(p: Pick<Proforma, "patient" | "date" | "plans">): string {
  if (p.patient.trim().length < 3) return "Escribe el nombre del paciente";
  if (!/^\d{4}-\d{2}-\d{2}$/.test(p.date)) return "Elige la fecha";
  if (!p.plans.length) return "Agrega al menos un plan";
  for (const pl of p.plans) {
    const lines = pl.lines.filter((l) => l.desc.trim() || l.unit || l.qty);
    if (!lines.length) return `${pl.name || "Un plan"} no tiene tratamientos`;
    if (lines.some((l) => l.desc.trim().length < 2)) return `Escribe el tratamiento en todas las filas de ${pl.name || "cada plan"}`;
    if (lines.some((l) => !(Number(l.qty) >= 1) || !Number.isInteger(Number(l.qty)))) return `La cantidad de piezas debe ser un número entero (desde 1) en ${pl.name || "cada plan"}`;
    if (lines.some((l) => !(Number(l.unit) >= 0))) return `Revisa los precios de ${pl.name || "cada plan"}`;
  }
  return "";
}

/** Quita las filas vacías de cada plan antes de guardar. */
export const limpiar = (p: Proforma): Proforma => ({ ...p, plans: p.plans.map((pl) => ({ ...pl, lines: pl.lines.filter((l) => l.desc.trim() || l.unit || l.qty) })) });

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
const money = (n: number) => n.toLocaleString("en-US", { minimumFractionDigits: n % 1 ? 2 : 0, maximumFractionDigits: 2 });
const fecha = (iso: string) => iso.split("-").reverse().join("/");

/** Hoja de la proforma con el membrete de la clínica (logo, dirección y celular), igual a la que hoy se hace en Word. */
export function proformaHtml(p: Proforma, c: { clinic: string; logo?: string; address?: string; phone?: string }): string {
  const tables = p.plans.map((pl) => `<h2>${esc(pl.name || "PLAN").toUpperCase()}</h2><table><thead><tr><th class="n">Nº de piezas</th><th>TRATAMIENTO</th><th class="p">PRECIO UNIT.</th><th class="p">PRECIO TOTAL</th></tr></thead><tbody>${pl.lines.map((l) => `<tr><td class="n">${l.qty}</td><td>${esc(l.desc)}</td><td class="p">${money(l.unit)}</td><td class="p">${money(lineTotal(l))}</td></tr>`).join("")}<tr class="t"><td></td><td></td><td class="p">TOTAL</td><td class="p">${money(planTotal(pl))}</td></tr></tbody></table>`).join("");
  return `<!doctype html><html lang="es"><head><meta charset="utf-8"><title>Proforma · ${esc(p.patient)}</title><style>
@page{margin:16mm}body{font-family:Arial,sans-serif;color:#1c3f77;margin:0;padding:18px 26px;font-size:14px}
.top{display:flex;justify-content:space-between;align-items:flex-start;gap:20px}.top img{max-height:84px;max-width:260px}.top .nm{font-size:26px;font-weight:700;color:#1b8a5a}
.dir{text-align:right;font-size:12px;font-weight:700;color:#1b7a56;line-height:1.5}.fecha{text-align:right;font-size:12px;font-weight:700;margin:24px 0 8px}
.pac{font-weight:700;margin:14px 0 22px;font-size:15px}h2{text-align:center;font-size:15px;margin:26px 0 8px}
table{width:100%;border-collapse:collapse;border:1.5px solid #3b6fb6;margin-bottom:6px}th,td{border:1px solid #3b6fb6;padding:6px 8px;text-align:left;vertical-align:top;font-size:14px}th{font-size:13px}
td.n,th.n{text-align:center;width:90px}td.p,th.p{text-align:center;width:120px}tr.t td{font-weight:700}tr.t td:empty{border-top-color:#3b6fb6}
.nota{margin-top:22px;font-size:13px;white-space:pre-wrap;color:#333}
</style></head><body><div class="top">${c.logo ? `<img src="${esc(c.logo)}" alt="${esc(c.clinic)}">` : `<div class="nm">${esc(c.clinic)}</div>`}<div class="dir">${c.address ? `DIRECCIÓN: ${esc(c.address)}<br>` : ""}${c.phone ? `CELULAR: ${esc(c.phone)}` : ""}</div></div>
<div class="fecha">Fecha: ${fecha(p.date)}</div><div class="pac">PACIENTE: ${esc(p.patient)}</div>${tables}${p.note.trim() ? `<div class="nota">${esc(p.note.trim())}</div>` : ""}<script>onload=()=>setTimeout(()=>print(),500)</script></body></html>`;
}
