/** Imagen (PNG) de un odontograma con su lista de hallazgos, para guardarla como copia histórica en el archivo del paciente. */
const FONT = "Arial, sans-serif";

function wrap(ctx: CanvasRenderingContext2D, text: string, max: number): string[] {
  const out: string[] = [];
  for (const para of text.split("\n")) {
    let line = "";
    for (const w of para.split(" ")) {
      const t = line ? line + " " + w : w;
      if (ctx.measureText(t).width > max && line) { out.push(line); line = w; } else line = t;
    }
    out.push(line);
  }
  return out;
}

export async function odontogramPng(o: { svg: string; title: string; subtitle: string; lines: string[]; spec: string; obs: string[]; expedicion?: string }): Promise<Blob> {
  const W = 1400, M = 40;
  const svgText = o.svg.includes("xmlns=") ? o.svg : o.svg.replace("<svg ", '<svg xmlns="http://www.w3.org/2000/svg" ');
  const img = new Image();
  const url = URL.createObjectURL(new Blob([svgText], { type: "image/svg+xml" }));
  try {
    await new Promise<void>((res, rej) => { img.onload = () => res(); img.onerror = () => rej(new Error("No se pudo dibujar el odontograma")); img.src = url; });
  } finally { URL.revokeObjectURL(url); }
  const ratio = (img.naturalHeight || 458) / (img.naturalWidth || 740);
  const chartH = Math.round((W - 2 * M) * ratio);
  const probe = document.createElement("canvas").getContext("2d")!;
  probe.font = `22px ${FONT}`;
  const body: { t: string; bold?: boolean }[] = [];
  const push = (t: string, bold = false) => wrap(probe, t, W - 2 * M).forEach((l) => body.push({ t: l, bold }));
  if (o.lines.length) { push("Hallazgos", true); o.lines.forEach((l) => push("• " + l)); }
  if (o.spec.trim()) { push("Especificaciones", true); push(o.spec.trim()); }
  if (o.obs.length) { push("Observaciones", true); o.obs.forEach((l) => push("• " + l)); }
  const H = M + 70 + chartH + 24 + body.length * 30 + (o.expedicion ? 70 : 20) + M;
  const c = document.createElement("canvas");
  c.width = W; c.height = H;
  const ctx = c.getContext("2d")!;
  ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = "#111"; ctx.font = `bold 32px ${FONT}`; ctx.fillText(o.title, M, M + 28);
  ctx.fillStyle = "#555"; ctx.font = `20px ${FONT}`; ctx.fillText(o.subtitle, M, M + 60);
  ctx.drawImage(img, M, M + 78, W - 2 * M, chartH);
  let y = M + 78 + chartH + 40;
  for (const b of body) { ctx.fillStyle = "#111"; ctx.font = `${b.bold ? "bold " : ""}22px ${FONT}`; ctx.fillText(b.t, M, y); y += 30; }
  if (o.expedicion) { ctx.fillStyle = "#111"; ctx.font = `bold 22px ${FONT}`; ctx.fillText(`Fecha de expedición: ${o.expedicion}`, M, H - M - 10); }
  return await new Promise<Blob>((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error("No se pudo crear la imagen"))), "image/png"));
}
