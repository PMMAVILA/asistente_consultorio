import { agendaStore, patchAppt } from "./agenda-store";
import { patientOf, patientsStore } from "./patients";

/**
 * Un cobro del paciente (desde su ficha, su plan o Finanzas) cierra sus citas cuya atención ya terminó y seguían «en sala»:
 * pasan a «atendida», igual que cuando se cobra desde la agenda. Las que siguen en atención no se tocan.
 */
export function settleFinishedAppts(patientId: number): number {
  const p = patientsStore.get().find((x) => x.id === patientId);
  if (!p) return 0;
  const open = agendaStore.get().appts.filter((a) => a.st === "en-sala" && a.t1 && patientOf([p], a));
  for (const a of open) patchAppt(a.id, { st: "atendida" });
  return open.length;
}
