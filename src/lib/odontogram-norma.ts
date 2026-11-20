import type { Surface } from "./clinical";
import { surfaceMap } from "./clinical";

/**
 * Odontograma según la Norma Técnica del Odontograma (Colegio Odontológico del Perú):
 * numeración FDI, solo rojo y azul (rojo = patología o tratamiento en mal estado / temporal, azul = tratamiento en buen estado
 * o anomalía), hallazgos dibujados con su forma y siglas en los recuadros.
 */
export type Pt = [number, number];
export type Estado = "bueno" | "malo";
export type Modo = "forma" | "linea" | "diente" | "par" | "tramo" | "arco" | "flecha" | "puente" | "texto";

export type Kind =
  | "caries" | "restauracion" | "restauracion_temporal" | "fractura"
  | "corona_definitiva" | "corona_temporal" | "tratamiento_pulpar" | "remanente_radicular" | "implante"
  | "ausente" | "desgaste" | "discromico" | "ectopico" | "impactacion" | "semi_impactacion" | "macrodoncia" | "microdoncia" | "movilidad"
  | "clavija" | "en_erupcion" | "extruido" | "intruido" | "giroversion" | "migracion"
  | "supernumerario" | "diastema" | "geminacion" | "transposicion"
  | "sellante" | "texto" | "puente" | "aparato_fijo" | "aparato_removible" | "protesis_removible" | "protesis_total" | "edentulo_total";

export interface KindDef {
  kind: Kind; label: string; grupo: "Patología" | "Tratamiento" | "Anomalía" | "Entre piezas / arco";
  modo: Modo;
  /** "fijo-rojo" / "fijo-azul": el color lo manda la norma; "estado": azul si está en buen estado y rojo si está en mal estado */
  color: "fijo-rojo" | "fijo-azul" | "estado";
  /** siglas que se anotan en el recuadro (la primera es la predeterminada); `libre` = el odontólogo la escribe (movilidad: M1, M2…) */
  siglas?: string[]; sigla?: string; ayuda: string;
}

export const MATERIALES = ["AM", "R", "IV", "IM", "IE"] as const;
export const MATERIAL_NOMBRE: Record<string, string> = { AM: "Amalgama", R: "Resina", IV: "Ionómero de vidrio", IM: "Incrustación metálica", IE: "Incrustación estética" };
export const CORONAS = ["CC", "CF", "CMC", "3/4", "4/5", "7/8", "CV", "CJ"] as const;
export const CORONA_NOMBRE: Record<string, string> = { CC: "Corona completa (metálica)", CF: "Corona fenestrada", CMC: "Corona metal cerámica", "3/4": "Corona parcial 3/4", "4/5": "Corona parcial 4/5", "7/8": "Corona parcial 7/8", CV: "Corona veneer", CJ: "Corona jacket" };
export const PULPARES = ["TC", "PC", "PP"] as const;
export const PULPAR_NOMBRE: Record<string, string> = { TC: "Tratamiento de conductos", PC: "Pulpectomía", PP: "Pulpotomía" };

export const CATALOGO: KindDef[] = [
  { kind: "caries", label: "Caries", grupo: "Patología", modo: "forma", color: "fijo-rojo", ayuda: "Dibuja la lesión con su forma sobre el diente; se pinta de rojo." },
  { kind: "fractura", label: "Fractura", grupo: "Patología", modo: "linea", color: "fijo-rojo", ayuda: "Traza una línea en el sentido de la fractura, en la corona y/o la raíz." },
  { kind: "remanente_radicular", label: "Remanente radicular", grupo: "Patología", modo: "diente", color: "fijo-rojo", sigla: "RR", ayuda: "RR en rojo sobre la raíz." },
  { kind: "restauracion", label: "Restauración", grupo: "Tratamiento", modo: "forma", color: "estado", siglas: [...MATERIALES], ayuda: "Dibuja la restauración con su forma. Azul si está en buen estado, rojo si está en mal estado. Material en el recuadro." },
  { kind: "restauracion_temporal", label: "Restauración temporal", grupo: "Tratamiento", modo: "forma", color: "fijo-rojo", ayuda: "Contorno de la restauración en rojo." },
  { kind: "sellante", label: "Sellante", grupo: "Tratamiento", modo: "diente", color: "estado", sigla: "S", ayuda: "Letra S en el recuadro de la pieza: azul si está en buen estado, rojo si está en mal estado." },
  { kind: "corona_definitiva", label: "Corona definitiva", grupo: "Tratamiento", modo: "diente", color: "estado", siglas: [...CORONAS], ayuda: "Circunferencia que encierra la corona; siglas del tipo en el recuadro." },
  { kind: "corona_temporal", label: "Corona temporal", grupo: "Tratamiento", modo: "diente", color: "fijo-rojo", ayuda: "Circunferencia roja que encierra la corona." },
  { kind: "tratamiento_pulpar", label: "Tratamiento pulpar", grupo: "Tratamiento", modo: "diente", color: "estado", siglas: [...PULPARES], ayuda: "Línea vertical en la raíz; siglas TC, PC o PP en el recuadro." },
  { kind: "implante", label: "Implante", grupo: "Tratamiento", modo: "diente", color: "estado", sigla: "IMP", ayuda: "IMP en el recuadro de la pieza reemplazada." },
  { kind: "puente", label: "Puente", grupo: "Entre piezas / arco", modo: "puente", color: "estado", ayuda: "Toca todas las piezas del puente (dos o más, del mismo maxilar), escribe el material (por ejemplo CMP) y confirma. Una línea une las piezas y el material sale en el recuadro de cada una." },
  { kind: "aparato_fijo", label: "Aparato ortodóntico fijo", grupo: "Entre piezas / arco", modo: "tramo", color: "estado", ayuda: "Toca la pieza de un extremo y luego la del otro. Cuadrados con cruz unidos por una línea." },
  { kind: "aparato_removible", label: "Aparato ortodóntico removible", grupo: "Entre piezas / arco", modo: "tramo", color: "estado", ayuda: "Toca el primer y el último diente: zig-zag a la altura de los ápices." },
  { kind: "protesis_removible", label: "Prótesis removible", grupo: "Entre piezas / arco", modo: "tramo", color: "estado", ayuda: "Toca las piezas reemplazadas (primera y última): dos líneas paralelas a nivel de los ápices." },
  { kind: "protesis_total", label: "Prótesis total", grupo: "Entre piezas / arco", modo: "arco", color: "estado", ayuda: "Toca el maxilar: dos líneas paralelas sobre las coronas." },
  { kind: "edentulo_total", label: "Edéntulo total", grupo: "Entre piezas / arco", modo: "arco", color: "fijo-azul", ayuda: "Toca el maxilar: línea horizontal sobre las coronas ausentes." },
  { kind: "diastema", label: "Diastema", grupo: "Entre piezas / arco", modo: "par", color: "fijo-azul", ayuda: "Toca las dos piezas contiguas: paréntesis invertido entre ellas." },
  { kind: "geminacion", label: "Geminación / fusión", grupo: "Entre piezas / arco", modo: "par", color: "fijo-azul", ayuda: "Toca las dos piezas: dos circunferencias que se cruzan." },
  { kind: "transposicion", label: "Transposición", grupo: "Entre piezas / arco", modo: "par", color: "fijo-azul", ayuda: "Toca las dos piezas: dos flechas curvas entrecruzadas." },
  { kind: "supernumerario", label: "Supernumerario", grupo: "Entre piezas / arco", modo: "par", color: "fijo-azul", sigla: "S", ayuda: "Toca las dos piezas vecinas: S dentro de una circunferencia entre los ápices." },
  { kind: "texto", label: "Texto libre en recuadro", grupo: "Anomalía", modo: "texto", color: "estado", ayuda: "Toca la pieza y escribe lo que necesites en su recuadro, en azul o en rojo. También puedes tocar directamente un recuadro del esquema para escribir o corregir su texto." },
  { kind: "ausente", label: "Diente ausente", grupo: "Anomalía", modo: "diente", color: "fijo-azul", ayuda: "Aspa azul sobre la pieza." },
  { kind: "desgaste", label: "Desgaste oclusal/incisal", grupo: "Anomalía", modo: "diente", color: "fijo-azul", sigla: "DES", ayuda: "DES en azul en el recuadro." },
  { kind: "discromico", label: "Diente discrómico", grupo: "Anomalía", modo: "diente", color: "fijo-azul", sigla: "DIS", ayuda: "DIS en azul en el recuadro." },
  { kind: "ectopico", label: "Diente ectópico", grupo: "Anomalía", modo: "diente", color: "fijo-azul", sigla: "E", ayuda: "E en azul en el recuadro." },
  { kind: "impactacion", label: "Impactación", grupo: "Anomalía", modo: "diente", color: "fijo-azul", sigla: "I", ayuda: "I en azul en el recuadro." },
  { kind: "semi_impactacion", label: "Semi-impactación", grupo: "Anomalía", modo: "diente", color: "fijo-azul", sigla: "SI", ayuda: "SI en azul en el recuadro." },
  { kind: "macrodoncia", label: "Macrodoncia", grupo: "Anomalía", modo: "diente", color: "fijo-azul", sigla: "MAC", ayuda: "MAC en azul en el recuadro." },
  { kind: "microdoncia", label: "Microdoncia", grupo: "Anomalía", modo: "diente", color: "fijo-azul", sigla: "MIC", ayuda: "MIC en azul en el recuadro." },
  { kind: "movilidad", label: "Movilidad patológica", grupo: "Anomalía", modo: "diente", color: "fijo-azul", siglas: ["M1", "M2", "M3"], ayuda: "M y el grado (1, 2, 3) en azul; anota la clasificación usada en especificaciones." },
  { kind: "clavija", label: "Diente en clavija", grupo: "Anomalía", modo: "diente", color: "fijo-azul", ayuda: "Triángulo azul alrededor del número." },
  { kind: "en_erupcion", label: "Diente en erupción", grupo: "Anomalía", modo: "diente", color: "fijo-azul", ayuda: "Flecha azul en zig-zag que baja desde la raíz hasta la corona, con la punta de flecha hacia el plano oclusal." },
  { kind: "extruido", label: "Diente extruido", grupo: "Anomalía", modo: "flecha", color: "fijo-azul", ayuda: "Flecha azul hacia el plano oclusal." },
  { kind: "intruido", label: "Diente intruido", grupo: "Anomalía", modo: "flecha", color: "fijo-azul", ayuda: "Flecha azul hacia el ápice." },
  { kind: "giroversion", label: "Giroversión", grupo: "Anomalía", modo: "flecha", color: "fijo-azul", ayuda: "Flecha curva azul en el sentido de la giroversión." },
  { kind: "migracion", label: "Migración", grupo: "Anomalía", modo: "flecha", color: "fijo-azul", ayuda: "Flecha horizontal azul en el sentido de la migración." },
];
export const DEF = (k: Kind): KindDef => CATALOGO.find((d) => d.kind === k)!;

export interface Finding {
  id: string; kind: Kind;
  /** piezas: una; en «par» y «tramo», los dos extremos; en «arco», una pieza del maxilar (sup. o inf.) */
  teeth: number[];
  estado?: Estado; sigla?: string;
  /** formas dibujadas (polígonos) o líneas, en el espacio del diente: x 0–100, corona y 0–100, raíz fuera de ese rango */
  shapes?: Pt[][]; lines?: Pt[][];
  /** sentido de una flecha: -1 izquierda/abajo, 1 derecha/arriba */ dir?: 1 | -1;
  /** texto y color escritos a mano en el recuadro (reemplazan a la sigla automática) */ texto?: string; colorTxt?: "rojo" | "azul";
  at: string; by?: string;
}
/** Observación libre (hallazgos que el odontograma no describe): solo se agregan, con fecha y autor; también en el inicial ya fijado. */
export interface Obs { id: string; text: string; at: string; by?: string; tooth?: number }
export interface Chart { items: Finding[]; spec: string; obs?: Obs[]; log: { at: string; by?: string; text: string }[]; /** fijado: ya no se modifica (odontograma inicial) */ locked?: { at: string; by?: string } }
/** Copia histórica de un odontograma en un momento dado (se conserva aunque el administrador luego lo cambie o elimine). */
export interface Copia { id: string; at: string; by?: string; cual: "initial" | "evolution"; motivo: string; chart: Chart; /** fecha de expedición (AAAA-MM-DD) si fue una impresión */ expedicion?: string }
export interface OdoV2 { initial: Chart; evolution: Chart; /** copias históricas (más recientes al final) */ historial?: Copia[] }
export const emptyChart = (): Chart => ({ items: [], spec: "", log: [] });
export const emptyV2 = (): OdoV2 => ({ initial: emptyChart(), evolution: emptyChart() });

export const colorOf = (f: Pick<Finding, "kind" | "estado">): "rojo" | "azul" => {
  const d = DEF(f.kind);
  return d.color === "fijo-rojo" ? "rojo" : d.color === "fijo-azul" ? "azul" : f.estado === "malo" ? "rojo" : "azul";
};
export const COLOR_HEX = { rojo: "#D92D20", azul: "#1D4ED8" } as const;

// ───────────── Piezas ─────────────
export const PERM_UP = [18, 17, 16, 15, 14, 13, 12, 11, 21, 22, 23, 24, 25, 26, 27, 28];
export const PERM_LOW = [48, 47, 46, 45, 44, 43, 42, 41, 31, 32, 33, 34, 35, 36, 37, 38];
export const TEMP_UP = [55, 54, 53, 52, 51, 61, 62, 63, 64, 65];
export const TEMP_LOW = [85, 84, 83, 82, 81, 71, 72, 73, 74, 75];
export const isTemp = (n: number) => Math.floor(n / 10) >= 5;
export const isUpperTooth = (n: number) => [1, 2, 5, 6].includes(Math.floor(n / 10));
export const validTooth = (n: number) => [...PERM_UP, ...PERM_LOW, ...TEMP_UP, ...TEMP_LOW].includes(n);
/** Columna (0–15) de una pieza en el esquema: las temporales quedan bajo las permanentes que reemplazan (55→15 … 51→11). */
export function columnOf(n: number): number {
  const arr = isUpperTooth(n) ? PERM_UP : PERM_LOW;
  const perm = isTemp(n) ? n - 40 : n;
  return arr.indexOf(perm);
}

// ───────────── Geometría de la corona (espacio 0–100) ─────────────
export type Zona = "top" | "bottom" | "left" | "right" | "center";
const C0 = 30, C1 = 70;
/** Zona de la corona a la que pertenece un punto (cuadro central y cuatro trapecios). */
export function zonaDe(x: number, y: number): Zona | null {
  if (x < 0 || x > 100 || y < 0 || y > 100) return null;
  if (x >= C0 && x <= C1 && y >= C0 && y <= C1) return "center";
  const dx = x - 50, dy = y - 50;
  if (Math.abs(dy) >= Math.abs(dx)) return dy < 0 ? "top" : "bottom";
  return dx < 0 ? "left" : "right";
}
export const ZONA_POLI: Record<Zona, Pt[]> = {
  top: [[0, 0], [100, 0], [70, 30], [30, 30]], bottom: [[0, 100], [100, 100], [70, 70], [30, 70]],
  left: [[0, 0], [30, 30], [30, 70], [0, 100]], right: [[100, 0], [70, 30], [70, 70], [100, 100]],
  center: [[30, 30], [70, 30], [70, 70], [30, 70]],
};

export function dentro(p: Pt, poly: Pt[]): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i], [xj, yj] = poly[j];
    if (yi > p[1] !== yj > p[1] && p[0] < ((xj - xi) * (p[1] - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

export interface Medida { superficies: Surface[]; zonas: Zona[]; pct: number; clase: "simple" | "compuesta" | "compleja" | null }
const N = 50;
/** Qué superficies cubre un dibujo y de qué tamaño es: 1 superficie = simple, 2 = compuesta, 3 o más = compleja. */
export function medir(shapes: Pt[][], num: number): Medida {
  const tot: Record<Zona, number> = { top: 0, bottom: 0, left: 0, right: 0, center: 0 };
  const cub: Record<Zona, number> = { top: 0, bottom: 0, left: 0, right: 0, center: 0 };
  let all = 0, cubAll = 0;
  for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) {
    const p: Pt = [((i + 0.5) / N) * 100, ((j + 0.5) / N) * 100];
    const z = zonaDe(p[0], p[1])!;
    tot[z]++; all++;
    if (shapes.some((s) => s.length >= 3 && dentro(p, s))) { cub[z]++; cubAll++; }
  }
  const zonas = (Object.keys(cub) as Zona[]).filter((z) => cub[z] / tot[z] >= 0.2);
  const map = surfaceMap(num);
  const superficies = zonas.map((z) => map[z]);
  return { superficies, zonas, pct: Math.round((cubAll / all) * 100), clase: superficies.length === 0 ? null : superficies.length === 1 ? "simple" : superficies.length === 2 ? "compuesta" : "compleja" };
}

/** Polígonos de las zonas (para marcar por toque en vez de dibujar). */
export const zonaComoForma = (z: Zona): Pt[] => ZONA_POLI[z].map(([x, y]) => [x, y] as Pt);

/** Simplifica un trazo a mano: descarta puntos muy cercanos y limita la cantidad. */
export function simplificar(pts: Pt[], min = 2.5, max = 80): Pt[] {
  const out: Pt[] = [];
  for (const p of pts) { const l = out[out.length - 1]; if (!l || Math.hypot(p[0] - l[0], p[1] - l[1]) >= min) out.push([Math.round(p[0] * 10) / 10, Math.round(p[1] * 10) / 10]); }
  if (out.length <= max) return out;
  const step = out.length / max;
  return Array.from({ length: max }, (_, i) => out[Math.floor(i * step)]);
}

// ───────────── Operaciones sobre un odontograma ─────────────
export const nuevoId = () => Math.random().toString(36).slice(2, 10);
const label = (k: Kind) => DEF(k).label.toLowerCase();

export function textoHallazgo(f: Finding): string {
  const d = DEF(f.kind);
  const piezas = d.modo === "puente" ? f.teeth.join(", ") : f.teeth.length === 2 ? `${f.teeth[0]}–${f.teeth[1]}` : String(f.teeth[0]);
  const est = d.modo === "texto" ? ` en ${f.colorTxt ?? colorOf(f)}` : d.color === "estado" ? (f.estado === "malo" ? " en mal estado" : " en buen estado") : "";
  const sg = d.modo === "texto" ? ` «${f.texto ?? f.sigla ?? ""}»` : f.sigla && ((d.sigla === undefined && d.siglas) || d.modo === "puente") ? ` (${f.texto ?? f.sigla})` : "";
  let med = "";
  if (f.shapes?.length && (f.kind === "caries" || f.kind === "restauracion" || f.kind === "restauracion_temporal")) {
    const m = medir(f.shapes, f.teeth[0]);
    if (m.clase) med = ` · ${m.clase} (${m.superficies.join("")}) ${m.pct}%`;
  }
  return `${piezas} · ${label(f.kind)}${sg}${est}${med}`;
}

export function agregar(c: Chart, f: Finding): Chart {
  if (c.locked) return c;
  return { ...c, items: [...c.items, f], log: [...c.log, { at: f.at, by: f.by, text: `Se registró: ${textoHallazgo(f)}` }] };
}
export function quitar(c: Chart, id: string, by?: string, ahora = new Date().toISOString()): Chart {
  if (c.locked) return c;
  const f = c.items.find((x) => x.id === id);
  if (!f) return c;
  return { ...c, items: c.items.filter((x) => x.id !== id), log: [...c.log, { at: ahora, by, text: `Se quitó: ${textoHallazgo(f)}` }] };
}
export function fijar(c: Chart, by?: string, ahora = new Date().toISOString()): Chart {
  return c.locked ? c : { ...c, locked: { at: ahora, by } };
}

/** Siglas que van en los recuadros de cada pieza: la primera en la fila junto al diente y las siguientes en la fila de afuera. */
export function recuadros(items: Finding[]): Map<number, { sigla: string; color: "rojo" | "azul"; id: string }[]> {
  const out = new Map<number, { sigla: string; color: "rojo" | "azul"; id: string }[]>();
  for (const f of items) {
    const d = DEF(f.kind);
    const sg = f.texto ?? f.sigla ?? d.sigla;
    if (!sg || d.modo === "par" || d.modo === "tramo") continue;
    // el material de un puente se anota en el recuadro de todas sus piezas
    for (const n of d.modo === "puente" ? f.teeth : [f.teeth[0]]) {
      const arr = out.get(n) ?? [];
      arr.push({ sigla: sg, color: f.colorTxt ?? colorOf(f), id: f.id });
      out.set(n, arr);
    }
  }
  return out;
}

/** Convierte los hallazgos del odontograma anterior (por superficie) a la norma, sin perder nada de lo marcado. */
export function desdeAnterior(t: Record<string, { s: Partial<Record<Surface, string>>; w: string | null; n: string }>, by: string | undefined, ahora: string): Chart {
  let c = emptyChart();
  const spec: string[] = [];
  const zonaPorSuperficie = (num: number): Partial<Record<Surface, Zona>> => { const m = surfaceMap(num); return { [m.top]: "top", [m.bottom]: "bottom", [m.left]: "left", [m.right]: "right", [m.center]: "center" }; };
  for (const [k, th] of Object.entries(t)) {
    const num = Number(k);
    if (!validTooth(num)) continue;
    const zp = zonaPorSuperficie(num);
    const forma = (surf: Surface[]) => surf.map((s) => zp[s]).filter((z): z is Zona => !!z).map(zonaComoForma);
    const push = (f: Omit<Finding, "id" | "at" | "by" | "teeth"> & { teeth?: number[] }) => { c = agregar(c, { id: nuevoId(), teeth: [num], at: ahora, by, ...f }); };
    const porHerr = (h: string) => (Object.entries(th.s) as [Surface, string][]).filter(([, v]) => v === h).map(([s]) => s);
    if (porHerr("caries").length) push({ kind: "caries", shapes: forma(porHerr("caries")) });
    if (porHerr("obturado").length) push({ kind: "restauracion", estado: "bueno", sigla: "R", shapes: forma(porHerr("obturado")) });
    if (porHerr("fractura").length) push({ kind: "fractura", lines: [[[20, 20], [80, 80]]] });
    if (porHerr("sellante").length) spec.push(`${num}: sellante en ${porHerr("sellante").join(", ")}`);
    if (th.w === "ausente") push({ kind: "ausente" });
    else if (th.w === "corona") push({ kind: "corona_definitiva", estado: "bueno", sigla: "CC" });
    else if (th.w === "endodoncia") push({ kind: "tratamiento_pulpar", estado: "bueno", sigla: "TC" });
    else if (th.w === "implante") push({ kind: "implante", estado: "bueno" });
    else if (th.w === "extraccion") spec.push(`${num}: extracción indicada`);
    if (th.n) spec.push(`${num}: ${th.n}`);
  }
  return { ...c, spec: spec.join(" · ") };
}

/** Agrega un hallazgo; los de una sola pieza sin dibujo (ausente, corona, siglas…) reemplazan al mismo tipo ya anotado en esa pieza. */
export function poner(c: Chart, f: Finding): Chart {
  if (c.locked) return c;
  const d = DEF(f.kind);
  if (d.modo === "forma" || d.modo === "linea") return agregar(c, f);
  const igual = c.items.find((x) => x.kind === f.kind && x.teeth.join() === f.teeth.join());
  if (!igual) return agregar(c, f);
  return { ...c, items: c.items.map((x) => (x === igual ? { ...f, id: igual.id } : x)), log: [...c.log, { at: f.at, by: f.by, text: `Se actualizó: ${textoHallazgo(f)}` }] };
}

/** Agrega una observación libre. Se permite aunque el odontograma esté fijado (no altera lo graficado); no se puede editar ni borrar. */
export function observar(c: Chart, text: string, by?: string, tooth?: number, ahora = new Date().toISOString()): Chart {
  const t = text.trim();
  if (!t) return c;
  const o: Obs = { id: nuevoId(), text: t, at: ahora, ...(by ? { by } : {}), ...(tooth !== undefined && validTooth(tooth) ? { tooth } : {}) };
  return { ...c, obs: [...(c.obs ?? []), o], log: [...c.log, { at: ahora, by, text: `Observación${o.tooth ? ` (pieza ${o.tooth})` : ""}: ${t}` }] };
}

/** Solo el administrador: reabre el odontograma inicial fijado para poder modificarlo (queda constancia). */
export function reabrir(c: Chart, by?: string, ahora = new Date().toISOString()): Chart {
  if (!c.locked) return c;
  const { locked: _l, ...rest } = c; void _l;
  return { ...rest, log: [...c.log, { at: ahora, by, text: "El administrador reabrió el odontograma inicial para modificarlo" }] };
}
/** Solo el administrador: elimina todo lo graficado del odontograma (queda constancia: se conserva el registro de cambios). */
export function reiniciar(c: Chart, by?: string, ahora = new Date().toISOString()): Chart {
  return { items: [], spec: "", log: [...c.log, { at: ahora, by, text: "El administrador eliminó el odontograma" }] };
}
/** Guarda una copia histórica (máximo 60: las más antiguas se descartan). */
export function copiar(v: OdoV2, cual: "initial" | "evolution", motivo: string, by?: string, expedicion?: string, ahora = new Date().toISOString()): OdoV2 {
  const c: Copia = { id: nuevoId(), at: ahora, cual, motivo, chart: JSON.parse(JSON.stringify(v[cual])), ...(by ? { by } : {}), ...(expedicion ? { expedicion } : {}) };
  return { ...v, historial: [...(v.historial ?? []), c].slice(-60) };
}

/** Un puente lleva dos o más piezas del mismo maxilar; las devuelve en el orden del esquema (de derecha a izquierda del paciente). */
export function puenteValido(teeth: number[]): { ok: true; teeth: number[] } | { ok: false; error: string } {
  const u = [...new Set(teeth)].filter(validTooth);
  if (u.length < 2) return { ok: false, error: "Un puente lleva dos o más piezas" };
  if (new Set(u.map(isUpperTooth)).size > 1) return { ok: false, error: "Las piezas del puente deben ser del mismo maxilar" };
  return { ok: true, teeth: u.sort((a, b) => columnOf(a) - columnOf(b)) };
}

/** Escribe a mano el texto y el color (azul o rojo) del recuadro de un hallazgo. Un texto vacío deja el recuadro en blanco. */
export function editarCuadro(c: Chart, id: string, texto: string, color: "rojo" | "azul", by?: string, ahora = new Date().toISOString()): Chart {
  if (c.locked) return c;
  const f = c.items.find((x) => x.id === id);
  if (!f) return c;
  const t = texto.trim().slice(0, 12);
  const nuevo: Finding = { ...f, texto: t, colorTxt: color };
  return { ...c, items: c.items.map((x) => (x.id === id ? nuevo : x)), log: [...c.log, { at: ahora, by, text: `Se editó el recuadro de la pieza ${f.teeth[0]}: «${t}» en ${color}` }] };
}
/** Deja el recuadro como lo generó el sistema (quita el texto y el color escritos a mano). */
export function restablecerCuadro(c: Chart, id: string, by?: string, ahora = new Date().toISOString()): Chart {
  if (c.locked) return c;
  const f = c.items.find((x) => x.id === id);
  if (!f || (f.texto === undefined && f.colorTxt === undefined)) return c;
  const { texto: _t, colorTxt: _c, ...rest } = f; void _t; void _c;
  return { ...c, items: c.items.map((x) => (x.id === id ? rest : x)), log: [...c.log, { at: ahora, by, text: `Se restableció el recuadro de la pieza ${f.teeth[0]}` }] };
}
