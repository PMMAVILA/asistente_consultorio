"use client";
import { useEffect, useState } from "react";
import { getClient } from "../backend/client";
import { isRemote } from "../backend/config";
import { getCtx } from "../backend/sync";
import { type EmittedDoc, vigente } from "./client";

/** Cobros (por código de cita o de comprobante) que ya tienen una boleta o factura vigente; null mientras se consulta o si no se puede. */
export function useBilledCodes(active: boolean, refresh: unknown): Set<string> | null {
  const [set, setSet] = useState<Set<string> | null>(null);
  useEffect(() => {
    const ctx = getCtx();
    if (!isRemote || !active || !ctx) return;
    let alive = true;
    void (async () => {
      const { data, error } = await getClient().from("sunat_documents").select("payment_no, serie, numero, doc_type, status, ref_serie, ref_numero").eq("clinic_id", ctx.clinicId).not("payment_no", "is", null);
      if (!alive || error) return;
      const by = new Map<string, EmittedDoc[]>();
      for (const r of (data ?? []) as (EmittedDoc & { payment_no: string })[]) by.set(r.payment_no, [...(by.get(r.payment_no) ?? []), r]);
      setSet(new Set([...by].filter(([, docs]) => vigente(docs)).map(([code]) => code)));
    })();
    return () => { alive = false; };
  }, [active, refresh]);
  return set;
}
