import { WEEKDAYS_LONG, addDays, dayNumber, isISODate, weekday } from "./dates";
import type { Cell, Range, Report, Summary } from "./reports";

/** Gráfico de un reporte, como datos: la pantalla decide cómo dibujarlo. */
export type Chart =
  | { kind: "bars"; title: string; unit: "money" | "count"; rows: { label: string; value: number }[] }
  | { kind: "columns"; title: string; unit: "money" | "count"; rows: { label: string; value: number }[]; avg?: number }
  | { kind: "segments"; title: string; unit: "money" | "count"; parts: { label: string; value: number; tone?: "good" | "warning" | "serious" | "critical" }[] }
  | { kind: "meters"; title: string; rows: { label: string; pct: number; note?: string }[] }
  | { kind: "pair"; title: string; unit: "money"; labels: string[]; a: { name: string; values: number[] }; b: { name: string; values: number[] } };

export type Tone = "good" | "warn" | "bad" | "info";
export interface Story {
  kpis: { label: string; value: string; delta?: { text: string; good: boolean | null } }[];
  headline: string;
  points: string[];
  tips: { text: string; tone: Tone }[];
  charts: Chart[];
}
export interface StoryCtx { periodLabel: string; summary: Summary; prev?: Summary; prevLabel?: string }

const num = (c: Cell | undefined) => (typeof c === "number" ? c : Number(c) || 0);
const r1 = (n: number) => Math.round(n * 10) / 10;
export const soles = (n: number) => "S/ " + n.toLocaleString("en-US", n >= 100 || Number.isInteger(n) ? { maximumFractionDigits: 0 } : { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const P = (n: number) => `${r1(n)}%`;
const plural = (n: number, one: string, many: string) => `${n.toLocaleString("en-US")} ${n === 1 ? one : many}`;
const share = (n: number, total: number) => (total > 0 ? (n / total) * 100 : 0);

/** Cambio frente al periodo anterior: texto y si es bueno (null cuando no hay con qué comparar). */
export function change(cur: number, prev: number | undefined, label = "periodo anterior", upIsGood = true): { text: string; good: boolean | null } | undefined {
  if (prev === undefined) return undefined;
  if (prev === 0) return cur === 0 ? undefined : { text: `nuevo frente al ${label}`, good: null };
  const d = r1(((cur - prev) / prev) * 100);
  if (d === 0) return { text: `igual que el ${label}`, good: null };
  return { text: `${d > 0 ? "↑" : "↓"} ${Math.abs(d)}% frente al ${label}`, good: upIsGood ? d > 0 : d < 0 };
}

/** Los N mayores y, si hay más, el resto junto en «Otros». */
function top(rows: { label: string; value: number }[], n = 7): { label: string; value: number }[] {
  const s = rows.filter((r) => r.value > 0).sort((a, b) => b.value - a.value);
  if (s.length <= n + 1) return s;
  return [...s.slice(0, n), { label: `Otros (${s.length - n})`, value: s.slice(n).reduce((t, r) => t + r.value, 0) }];
}
const sum = (v: number[]) => v.reduce((t, x) => t + x, 0);

const empty = (ctx: StoryCtx, what: string): Story => ({
  kpis: [], headline: `Aún no hay ${what} en ${ctx.periodLabel}`, points: [],
  tips: [{ text: "Cambia el periodo (Semana, Mes, Año o un rango) para ver otros datos; el reporte se llena solo a medida que se registran citas, cobros y compras.", tone: "info" }], charts: [],
});

/** Historia de un reporte: un titular, qué dicen los números, gráficos y recomendaciones concretas. Se arma solo con los datos ya calculados. */
export function storyOf(r: Report, ctx: StoryCtx): Story {
  const f = STORIES[r.id];
  return f ? f(r, ctx) : empty(ctx, "datos");
}

type Fn = (r: Report, ctx: StoryCtx) => Story;
const STORIES: Record<string, Fn> = {
  // ───────────── Ingresos por servicio
  ing(r, ctx) {
    const rows = r.summary.rows; if (!rows.length) return empty(ctx, "cobros");
    const income = num(r.summary.total?.[3]), cobros = num(r.summary.total?.[2]);
    const sorted = rows.slice().sort((a, b) => num(b[3]) - num(a[3]));
    const first = sorted[0], top3 = sum(sorted.slice(0, 3).map((x) => num(x[3])));
    const ticket = cobros ? income / cobros : 0, d = change(income, ctx.prev?.income, ctx.prevLabel);
    const tips: Story["tips"] = [];
    if (share(num(first[3]), income) >= 50) tips.push({ text: `Más de la mitad de lo que cobras viene de «${first[0]}». Si ese servicio baja, tus ingresos bajan con él: promociona también tus otros tratamientos.`, tone: "warn" });
    if (d && d.good === false) tips.push({ text: "Cobraste menos que en el periodo anterior. Revisa en Agenda si hay huecos sin llenar y en Pacientes a quién llamar para reagendar.", tone: "bad" });
    if (d && d.good === true) tips.push({ text: "Vas por encima del periodo anterior: identifica qué cambió (más citas o más ticket) y repítelo.", tone: "good" });
    if (rows.length >= 4 && sorted.slice(-2).every((x) => num(x[3]) < income * 0.03)) tips.push({ text: `Hay servicios que casi no aportan (${sorted.slice(-2).map((x) => `«${x[0]}»`).join(" y ")}). Decide si los promocionas, los incluyes en planes o los dejas de ofrecer.`, tone: "info" });
    if (!tips.length) tips.push({ text: "Tus ingresos están repartidos entre varios servicios: es una base sana. Sigue de cerca el ticket promedio.", tone: "good" });
    return {
      kpis: [{ label: "Cobrado", value: soles(income), delta: d }, { label: "Cobros", value: String(cobros) }, { label: "Ticket promedio", value: soles(ticket) }],
      headline: `Cobraste ${soles(income)} en ${ctx.periodLabel}, sobre todo con «${first[0]}»`,
      points: [`«${first[0]}» aporta ${P(share(num(first[3]), income))} del total (${soles(num(first[3]))}).`, `Los 3 servicios principales suman ${P(share(top3, income))}.`, `Cada cobro promedió ${soles(ticket)} en ${plural(rows.length, "servicio", "servicios")}.`],
      tips, charts: [{ kind: "bars", title: "Ingresos por servicio", unit: "money", rows: top(rows.map((x) => ({ label: String(x[0]), value: num(x[3]) }))) }],
    };
  },

  // ───────────── Ingresos detallados (por día y método)
  ingd(r, ctx) {
    const rows = r.summary.rows; if (!rows.length) return empty(ctx, "cobros");
    const cols = r.summary.columns, methods = cols.slice(2, -1).map((c) => c.replace(/ \(S\/\)$/, ""));
    const totals = rows.map((x) => num(x[x.length - 1])), income = sum(totals);
    const byM = methods.map((m, k) => ({ label: m, value: sum(rows.map((x) => num(x[k + 2]))) })).filter((m) => m.value > 0);
    const bestI = totals.indexOf(Math.max(...totals)), avg = income / rows.length;
    const cash = byM.find((m) => /efectivo/i.test(m.label)), cashPct = cash ? share(cash.value, income) : 0;
    const tips: Story["tips"] = [];
    if (cashPct >= 70) tips.push({ text: `El ${P(cashPct)} se paga en efectivo: hace arqueo todos los días y ofrece Yape, transferencia o tarjeta para reducir riesgo de caja y errores.`, tone: "warn" });
    else if (byM.length > 1) tips.push({ text: "Tienes varios medios de pago activos: eso facilita cobrar. Concilia cada medio con su estado de cuenta o app al cierre del día.", tone: "good" });
    if (totals.filter((t) => t === 0).length >= Math.ceil(rows.length / 3)) tips.push({ text: "Hay varios días sin cobros. Revisa si fueron días cerrados o si hay atenciones sin cobrar en Agenda.", tone: "warn" });
    tips.push({ text: `El mejor día fue ${r.summary.rows[bestI][0]} con ${soles(totals[bestI])}. Mira qué tenía de especial (doctor, servicio, campaña) para repetirlo.`, tone: "info" });
    return {
      kpis: [{ label: "Cobrado", value: soles(income), delta: change(income, ctx.prev?.income, ctx.prevLabel) }, { label: "Promedio por día", value: soles(avg) }, { label: "Mejor día", value: soles(totals[bestI]) }],
      headline: `Entraron ${soles(income)} en ${ctx.periodLabel}, unos ${soles(avg)} por jornada`,
      points: byM.sort((a, b) => b.value - a.value).slice(0, 3).map((m) => `${m.label}: ${soles(m.value)} (${P(share(m.value, income))}).`),
      tips, charts: [{ kind: "columns", title: "Cobrado por día", unit: "money", rows: rows.map((x, i) => ({ label: String(x[0]), value: totals[i] })), avg }, { kind: "segments", title: "Cómo te pagan", unit: "money", parts: byM.slice(0, 6) }],
    };
  },

  // ───────────── Pagos por sesión
  ses(r, ctx) {
    const rows = r.summary.rows; if (!rows.length) return empty(ctx, "cobros por cita");
    const amounts = rows.map((x) => num(x[8])), total = sum(amounts), avg = total / rows.length, max = Math.max(...amounts);
    const bands = [["Hasta S/ 100", 0, 100], ["S/ 101 a 300", 100, 300], ["S/ 301 a 600", 300, 600], ["Más de S/ 600", 600, Infinity]] as const;
    const parts = bands.map(([label, lo, hi]) => ({ label, value: amounts.filter((a) => a > lo && a <= hi || (lo === 0 && a === 0)).length })).filter((p) => p.value > 0);
    const byDoc = new Map<string, number>();
    for (const x of rows) byDoc.set(String(x[4]), (byDoc.get(String(x[4])) ?? 0) + num(x[8]));
    const small = amounts.filter((a) => a <= 100).length;
    const tips: Story["tips"] = [];
    if (share(small, rows.length) >= 60) tips.push({ text: `${P(share(small, rows.length))} de las citas deja S/ 100 o menos. Ofrece complementos en la misma visita (profilaxis + flúor, por ejemplo) para subir el ticket.`, tone: "warn" });
    if (max >= avg * 4 && rows.length >= 5) tips.push({ text: `Una cita llegó a ${soles(max)}, muy por encima del promedio. Revisa si fue un tratamiento grande o un pago adelantado, y cuántos pacientes más podrías llevar a ese nivel con un plan.`, tone: "info" });
    if (!tips.length) tips.push({ text: "El valor por cita es estable. Para crecer sin llenar más la agenda, trabaja el ticket: planes de tratamiento y controles programados.", tone: "good" });
    return {
      kpis: [{ label: "Citas cobradas", value: String(rows.length) }, { label: "Valor promedio por cita", value: soles(avg) }, { label: "Total", value: soles(total), delta: change(total, ctx.prev?.income, ctx.prevLabel) }],
      headline: `Cada cita cobrada dejó en promedio ${soles(avg)} en ${ctx.periodLabel}`,
      points: [`${plural(rows.length, "cita cobrada", "citas cobradas")} por ${soles(total)}.`, `La cita más alta fue de ${soles(max)}.`, `${P(share(small, rows.length))} de las citas dejó S/ 100 o menos.`],
      tips, charts: [{ kind: "segments", title: "Citas según lo que dejan", unit: "count", parts }, { kind: "bars", title: "Cobrado por doctor", unit: "money", rows: top([...byDoc].map(([label, value]) => ({ label, value }))) }],
    };
  },

  // ───────────── Ingresos vs egresos
  res(r, ctx) {
    const rows = r.summary.rows; if (!rows.length) return empty(ctx, "datos de caja");
    const ing = num(r.summary.total?.[1]), egr = num(r.summary.total?.[2]), res = ing - egr, margin = share(res, ing);
    const worst = rows.slice().sort((a, b) => num(a[3]) - num(b[3]))[0];
    const tips: Story["tips"] = [];
    if (egr === 0) tips.push({ text: "No hay egresos registrados: este resultado se ve mejor de lo real. Registra tus compras en Egresos para que el margen sea confiable.", tone: "warn" });
    else if (res < 0) tips.push({ text: "Gastaste más de lo que cobraste. Revisa en «Egresos por categoría» qué rubro pesa más y qué compras se pueden pausar o negociar.", tone: "bad" });
    else if (margin < 25) tips.push({ text: `Te queda ${P(margin)} de cada sol cobrado. Es ajustado: busca subir ingresos por cita o reducir el gasto más grande.`, tone: "warn" });
    else tips.push({ text: `Te queda ${P(margin)} de lo cobrado: buen margen de caja. Mantén el ritmo y reserva para impuestos y reposición de equipos.`, tone: "good" });
    if (rows.length > 1 && num(worst[3]) < 0 && res >= 0) tips.push({ text: `En «${worst[0]}» gastaste más de lo que cobraste (${soles(num(worst[3]))}). Si es una compra grande puntual está bien; si se repite, ajusta el flujo.`, tone: "info" });
    tips.push({ text: "Este resultado es de caja: no descuenta impuestos ni sueldos que no estén en Egresos.", tone: "info" });
    return {
      kpis: [{ label: "Ingresos", value: soles(ing), delta: change(ing, ctx.prev?.income, ctx.prevLabel) }, { label: "Egresos", value: soles(egr) }, { label: "Resultado", value: soles(res) }],
      headline: res >= 0 ? `Te quedaron ${soles(res)} después de gastos en ${ctx.periodLabel}` : `Gastaste ${soles(-res)} más de lo que cobraste en ${ctx.periodLabel}`,
      points: [`Cobraste ${soles(ing)} y gastaste ${soles(egr)}.`, ing ? `Margen de caja: ${P(margin)}.` : "Aún no hay cobros en el periodo.", egr && ing ? `Por cada S/ 100 cobrados, gastaste S/ ${r1(share(egr, ing))}.` : ""].filter(Boolean),
      tips, charts: [{ kind: "pair", title: "Ingresos y egresos", unit: "money", labels: rows.map((x) => String(x[0])), a: { name: "Ingresos", values: rows.map((x) => num(x[1])) }, b: { name: "Egresos", values: rows.map((x) => num(x[2])) } }],
    };
  },

  // ───────────── Egresos por categoría
  egr(r, ctx) {
    const rows = r.summary.rows; if (!rows.length) return empty(ctx, "egresos registrados");
    const total = num(r.summary.total?.[2]), first = rows[0], ratio = share(total, ctx.summary.income);
    const tips: Story["tips"] = [];
    if (share(num(first[2]), total) >= 50) tips.push({ text: `«${first[0]}» se lleva más de la mitad del gasto. Pide cotizaciones a otros proveedores o compra por volumen: ahí está el mayor ahorro posible.`, tone: "warn" });
    if (ctx.summary.income > 0 && ratio >= 60) tips.push({ text: `Los egresos equivalen al ${P(ratio)} de lo cobrado: poco margen. Revisa qué compras se pueden diferir.`, tone: "bad" });
    else if (ctx.summary.income > 0) tips.push({ text: `Los egresos son el ${P(ratio)} de lo cobrado en el periodo.`, tone: ratio < 40 ? "good" : "info" });
    tips.push({ text: "Guarda siempre el comprobante de cada compra: sin factura a nombre de la empresa no podrás usar el crédito fiscal.", tone: "info" });
    return {
      kpis: [{ label: "Gastado", value: soles(total) }, { label: "Compras", value: String(num(r.summary.total?.[1])) }, { label: "Frente a lo cobrado", value: ctx.summary.income ? P(ratio) : "—" }],
      headline: `Gastaste ${soles(total)} en ${ctx.periodLabel}, sobre todo en «${first[0]}»`,
      points: rows.slice(0, 3).map((x) => `${x[0]}: ${soles(num(x[2]))} (${P(num(x[3]))}), ${plural(num(x[1]), "compra", "compras")}.`),
      tips, charts: [{ kind: "bars", title: "Gasto por categoría", unit: "money", rows: top(rows.map((x) => ({ label: String(x[0]), value: num(x[2]) }))) }],
    };
  },

  // ───────────── Cuentas por cobrar
  cxc(r, ctx) {
    const rows = r.summary.rows; if (!rows.length) return { ...empty(ctx, "cuentas por cobrar"), headline: "No tienes cuentas por cobrar: todos los tratamientos están al día", tips: [{ text: "Mantén el hábito de cobrar en cada cita. Revisa este reporte una vez por semana.", tone: "good" }] };
    const t = r.summary.total ?? [], total = num(t[4]), aging = [num(t[5]), num(t[6]), num(t[7]), num(t[8])];
    const old = aging[2] + aging[3], over90 = aging[3];
    const tone = ["good", "warning", "serious", "critical"] as const;
    const tips: Story["tips"] = [];
    if (over90 > 0) tips.push({ text: `${soles(over90)} lleva más de 90 días sin pagarse: cuanto más tiempo pasa, menos probable es cobrarlo. Llama o escribe por WhatsApp a esos pacientes esta semana.`, tone: "bad" });
    if (aging[1] + aging[2] > 0) tips.push({ text: `${soles(aging[1] + aging[2])} está entre 31 y 90 días: es el momento de recordar el pago antes de que se enfríe.`, tone: "warn" });
    if (share(num(rows[0][4]), total) >= 40 && rows.length > 1) tips.push({ text: `${rows[0][0]} concentra ${P(share(num(rows[0][4]), total))} de la deuda. Conversa con esa persona para acordar fechas de pago.`, tone: "warn" });
    tips.push({ text: "Para no acumular saldos: pide un adelanto al iniciar cada tratamiento y deja la fecha de la próxima cuota agendada.", tone: "info" });
    return {
      kpis: [{ label: "Por cobrar", value: soles(total) }, { label: "Pacientes con saldo", value: String(rows.length) }, { label: "Con más de 60 días", value: soles(old) }],
      headline: `Te deben ${soles(total)} de ${plural(rows.length, "paciente", "pacientes")}; ${soles(old)} ya pasó los 60 días`,
      points: [`El saldo más grande es de ${rows[0][0]}: ${soles(num(rows[0][4]))}.`, `${P(share(old, total))} de lo que te deben tiene más de 60 días.`, "Este reporte es de hoy: no depende del periodo elegido."],
      tips, charts: [
        { kind: "segments", title: "Antigüedad de la deuda", unit: "money", parts: ["0–30 días", "31–60 días", "61–90 días", "Más de 90 días"].map((label, k) => ({ label, value: aging[k], tone: tone[k] })).filter((p) => p.value > 0) },
        { kind: "bars", title: "Quién debe más", unit: "money", rows: top(rows.map((x) => ({ label: String(x[0]), value: num(x[4]) })), 6) },
      ],
    };
  },

  // ───────────── Servicios
  serv(r, ctx) {
    const rows = r.summary.rows.filter((x) => num(x[1]) > 0); if (!rows.length) return empty(ctx, "citas por servicio");
    const t = r.summary.total ?? [], citas = num(t[1]), att = num(t[2]), canc = num(t[3]), ns = num(t[4]), cobrado = num(t[6]);
    const byCitas = rows.slice().sort((a, b) => num(b[1]) - num(a[1]))[0], byMoney = rows.slice().sort((a, b) => num(b[6]) - num(a[6]))[0];
    const lost = share(canc + ns, citas);
    const bad = rows.filter((x) => num(x[1]) >= 5 && share(num(x[3]) + num(x[4]), num(x[1])) >= 25).sort((a, b) => share(num(b[3]) + num(b[4]), num(b[1])) - share(num(a[3]) + num(a[4]), num(a[1])));
    const tips: Story["tips"] = [];
    if (bad.length) tips.push({ text: `«${bad[0][0]}» pierde ${P(share(num(bad[0][3]) + num(bad[0][4]), num(bad[0][1])))} de sus citas por cancelación o inasistencia. Confirma esas citas un día antes y pide un adelanto para reservarlas.`, tone: "warn" });
    if (byCitas[0] !== byMoney[0]) tips.push({ text: `«${byCitas[0]}» es el más pedido, pero «${byMoney[0]}» es el que más dinero deja. Piensa cómo llevar pacientes del primero al segundo.`, tone: "info" });
    if (lost >= 15) tips.push({ text: `${P(lost)} de las citas agendadas no se atendió. Cada hueco es dinero que no entra: activa recordatorios por WhatsApp.`, tone: "bad" });
    if (!tips.length) tips.push({ text: "Tus servicios se atienden con pocas pérdidas. Compara con el mes pasado para ver cuáles crecen.", tone: "good" });
    return {
      kpis: [{ label: "Citas agendadas", value: String(citas) }, { label: "Atendidas", value: `${att} (${P(share(att, citas))})` }, { label: "Cobrado", value: soles(cobrado), delta: change(cobrado, ctx.prev?.income, ctx.prevLabel) }],
      headline: `«${byCitas[0]}» fue lo más pedido y «${byMoney[0]}» lo que más dinero dejó`,
      points: [`${plural(citas, "cita agendada", "citas agendadas")}: ${att} atendidas, ${canc} canceladas y ${ns} sin asistir.`, `«${byMoney[0]}» cobró ${soles(num(byMoney[6]))}.`],
      tips, charts: [
        { kind: "bars", title: "Citas por servicio", unit: "count", rows: top(rows.map((x) => ({ label: String(x[0]), value: num(x[1]) }))) },
        { kind: "bars", title: "Cobrado por servicio", unit: "money", rows: top(rows.map((x) => ({ label: String(x[0]), value: num(x[6]) }))) },
      ],
    };
  },

  // ───────────── Servicios por día
  sdia(r, ctx) {
    const rows = r.summary.rows; if (!rows.length) return empty(ctx, "citas");
    const days = new Map<string, { n: number; att: number; sum: number }>();
    for (const x of rows) { const d = String(x[0]), c = days.get(d) ?? { n: 0, att: 0, sum: 0 }; days.set(d, { n: c.n + num(x[2]), att: c.att + num(x[3]), sum: c.sum + num(x[5]) }); }
    const list = [...days].sort((a, b) => a[0].localeCompare(b[0]));
    const byWd = new Array(7).fill(0) as number[], cnt = new Array(7).fill(0) as number[];
    for (const [d, v] of list) if (isISODate(d)) { byWd[weekday(d)] += v.n; cnt[weekday(d)]++; }
    const avg = byWd.map((v, i) => (cnt[i] ? v / cnt[i] : 0));
    const open = avg.map((v, i) => ({ i, v })).filter((x) => cnt[x.i] > 0);
    const best = open.slice().sort((a, b) => b.v - a.v)[0], worst = open.slice().sort((a, b) => a.v - b.v)[0];
    const total = list.reduce((t, [, v]) => t + v.n, 0), money = list.reduce((t, [, v]) => t + v.sum, 0);
    const tips: Story["tips"] = [];
    if (open.length > 1 && best.i !== worst.i && best.v >= worst.v * 1.5) tips.push({ text: `Los ${WEEKDAYS_LONG[worst.i].toLowerCase()} tienen ${r1(worst.v)} citas en promedio contra ${r1(best.v)} los ${WEEKDAYS_LONG[best.i].toLowerCase()}. Usa ese día flojo para ofertas, controles o pacientes en lista de espera.`, tone: "warn" });
    if (open.length > 1) tips.push({ text: `El día más fuerte es ${WEEKDAYS_LONG[best.i].toLowerCase()}: refuerza el horario y evita agendar procedimientos largos que lo saturen.`, tone: "info" });
    if (!tips.length) tips.push({ text: "Aún hay pocos días con datos para ver un patrón. Con más semanas el reporte mostrará tus días fuertes y flojos.", tone: "info" });
    return {
      kpis: [{ label: "Citas agendadas", value: String(total) }, { label: "Días con actividad", value: String(list.length) }, { label: "Cobrado", value: soles(money) }],
      headline: open.length ? `Tu día más movido es ${WEEKDAYS_LONG[best.i].toLowerCase()} (${r1(best.v)} citas en promedio)` : `Se agendaron ${total} citas en ${ctx.periodLabel}`,
      points: [`${plural(total, "cita", "citas")} en ${plural(list.length, "día", "días")} con actividad.`, open.length > 1 ? `El más flojo es ${WEEKDAYS_LONG[worst.i].toLowerCase()} (${r1(worst.v)} en promedio).` : ""].filter(Boolean),
      tips, charts: [{ kind: "columns", title: "Citas agendadas por día", unit: "count", rows: list.map(([d, v]) => ({ label: d, value: v.n })), avg: total / Math.max(1, list.length) }, { kind: "bars", title: "Citas por día de la semana (promedio)", unit: "count", rows: open.map((x) => ({ label: WEEKDAYS_LONG[x.i], value: r1(x.v) })) }],
    };
  },

  // ───────────── Ocupación por doctor
  ocu(r, ctx) {
    const rows = r.summary.rows; if (!rows.length || num(rows[0][3]) === 0) return empty(ctx, "datos de ocupación");
    const pcts = rows.map((x) => num(x[4])), avg = sum(pcts) / pcts.length;
    const hi = rows.filter((x) => num(x[4]) >= 85), lo = rows.filter((x) => num(x[4]) < 40);
    const tips: Story["tips"] = [];
    if (hi.length) tips.push({ text: `${hi.map((x) => x[0]).join(", ")} está casi al límite (85% o más): hay riesgo de demoras y de rechazar pacientes. Evalúa ampliar su horario o derivar citas simples a otro doctor.`, tone: "warn" });
    if (lo.length) tips.push({ text: `${lo.map((x) => x[0]).join(", ")} tiene menos de 40% de la agenda ocupada. Hay capacidad libre: promociona sus servicios o pasa ahí a los pacientes en lista de espera.`, tone: "info" });
    if (!hi.length && !lo.length) tips.push({ text: "La carga está equilibrada entre doctores, ni saturada ni vacía. Buen punto para crecer en captación.", tone: "good" });
    if (avg < 50) tips.push({ text: `La clínica usa ${P(avg)} de su capacidad: el mayor potencial está en llenar la agenda (recordatorios, reactivar pacientes inactivos, campañas).`, tone: "warn" });
    return {
      kpis: [{ label: "Ocupación promedio", value: P(avg) }, { label: "Citas", value: String(sum(rows.map((x) => num(x[1])))) }, { label: "Capacidad libre", value: P(Math.max(0, 100 - avg)) }],
      headline: `La agenda está ocupada al ${Math.round(avg)}% en ${ctx.periodLabel}`,
      points: rows.slice().sort((a, b) => num(b[4]) - num(a[4])).slice(0, 3).map((x) => `${x[0]}: ${P(num(x[4]))} de su agenda (${plural(num(x[1]), "cita", "citas")}).`),
      tips, charts: [{ kind: "meters", title: "Ocupación por doctor", rows: rows.map((x) => ({ label: String(x[0]), pct: num(x[4]), note: plural(num(x[1]), "cita", "citas") })) }],
    };
  },

  // ───────────── Cancelaciones y motivos
  can(r, ctx) {
    const rows = r.summary.rows; if (!rows.length) return { ...empty(ctx, "cancelaciones"), headline: `No hubo cancelaciones en ${ctx.periodLabel}`, tips: [{ text: "Buen resultado. Mantén los recordatorios de cita para que siga así.", tone: "good" }] };
    const total = num(r.summary.total?.[1]), first = rows[0], rate = share(total, total + ctx.summary.total);
    const sin = rows.find((x) => /sin motivo/i.test(String(x[0])));
    const tips: Story["tips"] = [];
    if (sin && share(num(sin[1]), total) >= 30) tips.push({ text: `${P(share(num(sin[1]), total))} de las cancelaciones no tiene motivo. Anota siempre por qué se canceló: sin eso no sabrás qué corregir.`, tone: "warn" });
    if (share(num(first[1]), total) >= 40 && first !== sin) tips.push({ text: `«${first[0]}» explica ${P(share(num(first[1]), total))} de las cancelaciones. Es la palanca principal: trabaja una acción específica contra ese motivo.`, tone: "warn" });
    if (rate >= 15) tips.push({ text: `Cancelaste o perdiste cerca de ${P(rate)} de las citas. Confirma 24 horas antes por WhatsApp y ofrece reprogramar en el mismo mensaje.`, tone: "bad" });
    else tips.push({ text: "Tu tasa de cancelación es baja. Sigue confirmando las citas el día anterior.", tone: "good" });
    return {
      kpis: [{ label: "Canceladas", value: String(total) }, { label: "Frente a las agendadas", value: P(rate) }, { label: "Motivo principal", value: String(first[0]) }],
      headline: `Se cancelaron ${plural(total, "cita", "citas")} en ${ctx.periodLabel}; el motivo principal fue «${first[0]}»`,
      points: rows.slice(0, 3).map((x) => `${x[0]}: ${plural(num(x[1]), "cita", "citas")} (${P(num(x[2]))}).`),
      tips, charts: [{ kind: "bars", title: "Motivos de cancelación", unit: "count", rows: top(rows.map((x) => ({ label: String(x[0]), value: num(x[1]) }))) }],
    };
  },

  // ───────────── Clientes detallado
  cli(r, ctx) {
    const rows = r.summary.rows; if (!rows.length) return empty(ctx, "pacientes");
    const paid = rows.map((x) => num(x[12])), total = sum(paid);
    const noNext = rows.filter((x) => num(x[7]) > 0 && x[11] === "—"), reincide = rows.filter((x) => num(x[9]) >= 2);
    const origin = new Map<string, number>();
    for (const x of rows) origin.set(String(x[4]), (origin.get(String(x[4])) ?? 0) + 1);
    const nuevos = rows.filter((x) => x[5] !== "—").length;
    const tips: Story["tips"] = [];
    if (noNext.length) tips.push({ text: `${plural(noNext.length, "paciente atendido no tiene", "pacientes atendidos no tienen")} una próxima cita. Llámalos para agendar su control: es la forma más barata de mantener la agenda llena.`, tone: "warn" });
    if (reincide.length) tips.push({ text: `${plural(reincide.length, "paciente faltó", "pacientes faltaron")} 2 veces o más sin avisar. Pide un adelanto para reservarles cita o confírmalos por llamada.`, tone: "bad" });
    const top1 = rows.slice().sort((a, b) => num(b[12]) - num(a[12]))[0];
    if (total > 0 && share(num(top1[12]), total) >= 30 && rows.length > 3) tips.push({ text: `${top1[0]} aporta ${P(share(num(top1[12]), total))} de lo cobrado a este grupo. Cuida especialmente a tus pacientes de mayor valor.`, tone: "info" });
    if (!tips.length) tips.push({ text: "Tus pacientes asisten y tienen próxima cita. Sigue pidiendo reseñas y referidos.", tone: "good" });
    return {
      kpis: [{ label: "Pacientes", value: String(rows.length) }, { label: "Nuevos", value: String(nuevos) }, { label: "Pagado", value: soles(total) }],
      headline: `${plural(rows.length, "paciente", "pacientes")} con actividad en ${ctx.periodLabel}; han pagado ${soles(total)}`,
      points: [`${noNext.length} atendidos sin próxima cita.`, `${reincide.length} con 2 o más inasistencias.`, `Origen: ${[...origin].map(([k, v]) => `${k} ${v}`).join(", ")}.`],
      tips, charts: [{ kind: "bars", title: "Pacientes que más han pagado", unit: "money", rows: top(rows.map((x) => ({ label: String(x[0]), value: num(x[12]) })), 7).filter((x) => !x.label.startsWith("Otros")) }, { kind: "segments", title: "Cómo llegaron", unit: "count", parts: [...origin].map(([label, value]) => ({ label, value })).slice(0, 6) }],
    };
  },

  // ───────────── Pacientes nuevos
  nue(r, ctx) {
    const rows = r.summary.rows, total = num(r.summary.total?.[1]);
    if (!rows.length || total === 0) return { ...empty(ctx, "pacientes nuevos"), headline: `Ningún paciente nuevo se registró en ${ctx.periodLabel}`, tips: [{ text: "Sin pacientes nuevos la agenda depende solo de los actuales. Activa Google Maps, pide referidos a cada paciente satisfecho y prueba una campaña.", tone: "warn" }] };
    const vals = rows.map((x) => num(x[1])), max = Math.max(...vals), best = rows[vals.indexOf(max)];
    const tips: Story["tips"] = [];
    const lastHalf = sum(vals.slice(Math.floor(vals.length / 2))), firstHalf = sum(vals.slice(0, Math.floor(vals.length / 2)));
    if (vals.length >= 4 && lastHalf < firstHalf * 0.6) tips.push({ text: "Llegaron menos pacientes nuevos en la segunda mitad del periodo. Refuerza captación: pide referidos y publica en redes esta semana.", tone: "warn" });
    else tips.push({ text: "Pide a cada paciente satisfecho que recomiende la clínica: los referidos son el canal más barato.", tone: "info" });
    tips.push({ text: "Un paciente nuevo solo se vuelve ingreso estable si vuelve: agenda su siguiente cita antes de que salga del consultorio.", tone: "info" });
    return {
      kpis: [{ label: "Pacientes nuevos", value: String(total) }, { label: "Mejor momento", value: `${best[0]} (${max})` }],
      headline: `${plural(total, "paciente nuevo se registró", "pacientes nuevos se registraron")} en ${ctx.periodLabel}`,
      points: [`El mejor momento fue ${best[0]}, con ${plural(max, "paciente", "pacientes")}.`, "Los pacientes creados antes de usar el sistema no tienen fecha y no se cuentan aquí."],
      tips, charts: [{ kind: "columns", title: "Pacientes nuevos", unit: "count", rows: rows.map((x) => ({ label: String(x[0]), value: num(x[1]) })) }],
    };
  },

  // ───────────── Uso de materiales
  mat(r, ctx) {
    const rows = r.summary.rows; if (!rows.length) return empty(ctx, "materiales liquidados");
    const cost = num(r.summary.total?.[5]), ratio = share(cost, ctx.summary.income);
    const byCost = rows.slice().sort((a, b) => num(b[5]) - num(a[5]));
    const risk = rows.filter((x) => typeof x[4] === "number" && num(x[3]) > 0 && num(x[4]) <= num(x[3]));
    const tips: Story["tips"] = [];
    if (risk.length) tips.push({ text: `Poco stock frente al consumo: ${risk.slice(0, 3).map((x) => `${x[0]} (usaste ${x[3]}, quedan ${x[4]})`).join("; ")}. Repón antes de quedarte sin material.`, tone: "bad" });
    if (ctx.summary.income > 0 && ratio >= 25) tips.push({ text: `Los materiales equivalen al ${P(ratio)} de lo cobrado: alto. Revisa desperdicio, tamaños de compra y si el precio de los tratamientos cubre su materia prima.`, tone: "warn" });
    else if (ctx.summary.income > 0) tips.push({ text: `Los materiales cuestan ${P(ratio)} de lo cobrado: un nivel razonable.`, tone: "good" });
    if (share(num(byCost[0][5]), cost) >= 40) tips.push({ text: `«${byCost[0][0]}» concentra ${P(share(num(byCost[0][5]), cost))} del costo: pide cotizaciones, es donde más puedes ahorrar.`, tone: "info" });
    return {
      kpis: [{ label: "Costo de materiales", value: soles(cost) }, { label: "Atenciones", value: String(num(r.summary.total?.[2])) }, { label: "Frente a lo cobrado", value: ctx.summary.income ? P(ratio) : "—" }],
      headline: `Los materiales costaron ${soles(cost)} en ${ctx.periodLabel}; el que más pesa es «${byCost[0][0]}»`,
      points: byCost.slice(0, 3).map((x) => `${x[0]}: ${x[3]} ${x[1]} usados, ${soles(num(x[5]))}.`),
      tips, charts: [{ kind: "bars", title: "Costo por material", unit: "money", rows: top(rows.map((x) => ({ label: String(x[0]), value: num(x[5]) }))) }],
    };
  },

  // ───────────── Materiales por tratamiento
  matsvc(r, ctx) {
    const rows = r.summary.rows; if (!rows.length) return empty(ctx, "materiales por tratamiento");
    const bySvc = new Map<string, { cost: number; at: number }>();
    for (const x of rows) { const k = String(x[0]), c = bySvc.get(k) ?? { cost: 0, at: 0 }; bySvc.set(k, { cost: c.cost + num(x[5]), at: Math.max(c.at, num(x[3])) }); }
    const list = [...bySvc].map(([label, v]) => ({ label, cost: v.cost, per: v.at ? v.cost / v.at : 0 })).sort((a, b) => b.cost - a.cost);
    const costly = list.slice().sort((a, b) => b.per - a.per)[0], total = sum(list.map((x) => x.cost));
    const tips: Story["tips"] = [
      { text: `«${costly.label}» es el más caro por atención (${soles(costly.per)} de materiales). Verifica que su precio cubra ese costo y deje margen.`, tone: "warn" },
      { text: "Estandariza cuánto material se usa en cada tratamiento: si dos doctores gastan distinto en lo mismo, hay desperdicio o falta de protocolo.", tone: "info" },
    ];
    if (list[0].label !== costly.label) tips.push({ text: `«${list[0].label}» es el que más material gasta en total porque se hace mucho; reducir un poco por atención ahí rinde más.`, tone: "info" });
    return {
      kpis: [{ label: "Costo total", value: soles(total) }, { label: "Tratamientos", value: String(list.length) }, { label: "Más caro por atención", value: soles(costly.per) }],
      headline: `«${list[0].label}» es el tratamiento que más material consume (${soles(list[0].cost)})`,
      points: list.slice(0, 3).map((x) => `${x.label}: ${soles(x.cost)} en total, ${soles(x.per)} por atención.`),
      tips, charts: [{ kind: "bars", title: "Costo de materiales por tratamiento", unit: "money", rows: top(list.map((x) => ({ label: x.label, value: x.cost }))) }, { kind: "bars", title: "Costo de materiales por atención", unit: "money", rows: top(list.map((x) => ({ label: x.label, value: Math.round(x.per * 100) / 100 }))) }],
    };
  },
};

/** Periodo anterior para comparar: la semana anterior, el mismo tramo del mes o del año pasado, o el rango anterior de igual duración. */
export function previousRange(today: string, period: 0 | 1 | 2 | 3, range: Range): { range: Range; label: string } {
  const days = dayNumber(range.to) - dayNumber(range.from) + 1;
  if (period === 1) {
    const [y, m] = range.from.split("-").map(Number), py = m === 1 ? y - 1 : y, pm = m === 1 ? 12 : m - 1;
    const last = new Date(Date.UTC(py, pm, 0)).getUTCDate(), day = Math.min(Number(range.to.slice(8, 10)), last);
    const ym = `${py}-${String(pm).padStart(2, "0")}`;
    return { range: { from: `${ym}-01`, to: `${ym}-${String(day).padStart(2, "0")}` }, label: "mes anterior" };
  }
  if (period === 2) {
    const y = Number(range.from.slice(0, 4)) - 1;
    const to = `${y}-${range.to.slice(5)}`;
    return { range: { from: `${y}-01-01`, to: isISODate(to) ? to : `${y}-12-31` }, label: "año anterior" };
  }
  void today;
  return { range: { from: addDays(range.from, -days), to: addDays(range.from, -1) }, label: period === 0 ? "semana anterior" : "periodo anterior" };
}
