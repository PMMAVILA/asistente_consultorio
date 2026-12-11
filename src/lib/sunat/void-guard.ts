"use client";
import { isRemote } from "../backend/config";
import { toast } from "../toast";
import { anularComprobante, documentosDe, vigente } from "./client";

const NAME: Record<string, string> = { "01": "factura", "03": "boleta" };

/**
 * Antes de anular o eliminar un cobro: si la cita tiene una boleta o factura vigente ante SUNAT, ofrece emitir la nota de crédito.
 * Devuelve true si se puede seguir con la anulación del cobro y false si se debe detener (el administrador canceló o SUNAT rechazó la nota).
 * Sin comprobante vigente, sin conexión a la base o si no se puede consultar, no estorba.
 */
export async function confirmarAnulacion(code: string): Promise<boolean> {
  if (!isRemote) return true;
  let doc;
  try { doc = vigente(await documentosDe(code)); } catch { return true; }
  if (!doc) return true;
  const nombre = `${NAME[doc.doc_type] ?? "comprobante"} ${doc.serie}-${doc.numero}`;
  if (window.confirm(`Este cobro tiene la ${nombre} vigente ante SUNAT.\n\n¿Emitir la nota de crédito y anular el cobro?\n\nAceptar: se emite la nota de crédito por el total y luego se anula el cobro.\nCancelar: ver otra opción.`)) {
    try {
      const r = await anularComprobante(doc.serie, doc.numero);
      if (!r.accepted) { toast(`SUNAT rechazó la nota de crédito: ${r.description}. El cobro no se anuló.`); return false; }
      toast(`Nota de crédito ${r.serie}-${r.numero} aceptada`);
      return true;
    } catch (e) { toast(`${(e as Error).message}. El cobro no se anuló.`); return false; }
  }
  return window.confirm(`¿Anular solo el cobro?\n\nLa ${nombre} seguirá vigente ante SUNAT y contará en tus ventas e IGV, aunque en Finanzas el cobro ya no aparezca.`);
}
