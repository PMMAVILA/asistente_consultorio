const esc = (t: string) => t.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);

export interface ConsentInput {
  clinic: string; ruc?: string; address?: string;
  patient: { name: string; doc: string; age: number | null };
  /** presente solo si el paciente es menor de edad: firma en su lugar */
  guardian?: { name: string; doc: string };
  /** tratamientos que se autorizan (vacío: quedan líneas en blanco para escribirlos) */
  treatments: string[];
  /** fecha ya formateada */ date: string;
}

/** Consentimiento informado para imprimir y firmar. Si el paciente es menor firma el apoderado. Texto general: la clínica debe revisarlo con su asesor legal. */
export function consentHtml(i: ConsentInput): string {
  const minor = !!i.guardian;
  const who = minor ? `${esc(i.guardian!.name)} (${esc(i.guardian!.doc)}), apoderado de ${esc(i.patient.name)}` : esc(i.patient.name);
  const items = i.treatments.length
    ? `<ul>${i.treatments.map((t) => `<li>${esc(t)}</li>`).join("")}</ul>`
    : `<div class="blank"></div><div class="blank"></div><div class="blank"></div>`;
  const sig = minor
    ? `<div>Apoderado: ${esc(i.guardian!.name)}<br>${esc(i.guardian!.doc)}<br>Huella digital</div>`
    : `<div>Paciente: ${esc(i.patient.name)}<br>${esc(i.patient.doc)}<br>Huella digital</div>`;
  return `<!doctype html><html lang="es"><head><meta charset="utf-8"><title>Consentimiento informado · ${esc(i.patient.name)}</title><style>
body{font-family:Arial,sans-serif;color:#111;margin:24px;font-size:13px;line-height:1.5}
h1{font-size:18px;margin:0 0 2px;text-align:center}.sub{text-align:center;color:#555;margin-bottom:16px}
h2{font-size:13px;margin:14px 0 4px;text-transform:uppercase;letter-spacing:.05em}
.box{border:1px solid #4a6fa5;padding:8px 10px;border-radius:4px}.blank{border-bottom:1px solid #888;height:22px}
.f{display:flex;gap:36px;margin-top:64px;font-size:12px}.f div{flex:1;border-top:1px solid #111;padding-top:4px;text-align:center}
button{margin-bottom:14px;padding:8px 16px;font-size:14px;cursor:pointer}@media print{button{display:none}body{margin:12mm}}
</style></head><body><button onclick="window.print()">Imprimir / guardar PDF</button>
<h1>CONSENTIMIENTO INFORMADO</h1><div class="sub">${esc(i.clinic)}${i.ruc ? ` · RUC ${esc(i.ruc)}` : ""}${i.address ? ` · ${esc(i.address)}` : ""}</div>
<div class="box"><b>Paciente:</b> ${esc(i.patient.name)} · ${esc(i.patient.doc)}${i.patient.age !== null ? ` · ${i.patient.age} años` : ""}${minor ? `<br><b>Apoderado:</b> ${esc(i.guardian!.name)} · ${esc(i.guardian!.doc)}` : ""}<br><b>Fecha:</b> ${esc(i.date)}</div>
<h2>Tratamiento o procedimiento a realizar</h2>${items}
<h2>Información recibida</h2>
<p>Yo, ${who}, declaro que el odontólogo me explicó en términos claros el diagnóstico, el tratamiento propuesto, su finalidad, la duración aproximada, los beneficios esperados, los riesgos y molestias posibles (dolor, inflamación, sangrado, sensibilidad, reacciones a la anestesia o a los materiales, y la necesidad de ajustes o procedimientos adicionales), las alternativas de tratamiento y las consecuencias de no tratarse.</p>
<p>Pude hacer preguntas y fueron respondidas. Informé de mis antecedentes médicos, alergias y medicamentos${minor ? " (los del paciente)" : ""} con veracidad, y me comprometo a seguir las indicaciones y asistir a los controles.</p>
<h2>Autorización</h2>
<p>${minor ? "Como apoderado, autorizo" : "Autorizo"} libremente la realización del tratamiento indicado${minor ? " al paciente" : ""} y los actos clínicos necesarios para ello, incluida la anestesia local. Entiendo que puedo retirar este consentimiento antes del procedimiento. Autorizo el tratamiento de los datos personales y de salud${minor ? " del paciente" : ""} para su atención y su historia clínica, conforme a las Leyes 29733 y 29414.</p>
<div class="f">${sig}<div>Odontólogo responsable<br>(firma y sello)</div></div>
</body></html>`;
}

const CONSENT_PREFIX = "Consentimiento firmado";
/** Nombre con el que se guarda la copia firmada en los archivos del paciente: «Consentimiento firmado - Nombre - 2026-12-12.pdf». */
export function consentFileName(patient: string, date: string, original: string, n = 1): string {
  const ext = /\.([A-Za-z0-9]{2,5})$/.exec(original)?.[1]?.toLowerCase() ?? "pdf";
  const who = patient.replace(/[\\/:*?"<>|]/g, " ").replace(/\s+/g, " ").trim();
  return `${CONSENT_PREFIX} - ${who} - ${date}${n > 1 ? ` (${n})` : ""}.${ext}`;
}
export const isConsentFile = (name: string) => name.startsWith(CONSENT_PREFIX);

/** ¿El servicio de la cita exige consentimiento firmado antes de atender? (se busca por nombre en el catálogo) */
export const consentRequired = (services: { name: string; consent?: boolean }[], serviceName: string): boolean =>
  services.some((x) => x.name === serviceName && x.consent === true);
/** ¿El paciente ya tiene guardada una copia del consentimiento firmado? */
export const hasSignedConsent = (files: { n: string }[] | undefined): boolean => (files ?? []).some((f) => isConsentFile(f.n));
