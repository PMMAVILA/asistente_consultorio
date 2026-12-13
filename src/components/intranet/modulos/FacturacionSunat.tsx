"use client";
import { useEffect, useState } from "react";
import { type ConfigStatus, saveConfig } from "@/lib/sunat/client";
import { type DocRow, DOC_NAME, comprobantesDelMes, resumen } from "@/lib/sunat/list";
import { money } from "@/lib/payments";
import { todayISO } from "@/lib/dates";
import { toast } from "@/lib/toast";
import { Actions, E, Field, G, N, type Row, SheetSub, TextField, W } from "./kit";

const DAY = 86_400_000;

/** Filas de la pestaña «Facturación SUNAT». */
export function facturacionRows(s: ConfigStatus | null): Row[] {
  if (!s) return [{ id: "fx:emisor", t: "Datos del emisor", sub: "Comprobando…", badge: "…", tone: N }];
  const c = s.stored;
  const days = c.certExpires ? Math.floor((new Date(c.certExpires).getTime() - Date.now()) / DAY) : null;
  const cert: Row = !c.hasCert
    ? { id: "fx:cert", t: "Certificado digital", sub: "Archivo .pfx/.p12 con el que se firman los comprobantes", badge: "Falta", tone: E }
    : { id: "fx:cert", t: "Certificado digital", sub: `${c.certSubject} · vence ${new Date(c.certExpires!).toLocaleDateString("es-PE", { day: "2-digit", month: "short", year: "numeric" })}`, badge: days! < 0 ? "Vencido" : days! <= 30 ? `Vence en ${days} d` : "Cargado", tone: days! <= 30 ? W : G };
  return [
    { id: "fx:emisor", t: "Datos del emisor", sub: c.ruc ? `RUC ${c.ruc} · ${c.razonSocial}` : "RUC, razón social y entorno (pruebas o producción)", badge: c.ruc ? (c.env === "prod" ? "Producción" : "Pruebas") : "Falta", tone: !c.ruc ? E : c.env === "prod" ? G : W },
    { id: "fx:sol", t: "Usuario y clave SOL", sub: c.solUser ? `Usuario ${c.solUser}` : "Usuario secundario de SUNAT Operaciones en Línea", badge: c.hasSolPass ? "Guardada" : "Falta", tone: c.hasSolPass ? G : E },
    cert,
    { id: "fx:lista", t: "Comprobantes emitidos", sub: "Lista por mes de boletas, facturas y notas de crédito, con Excel para tu contador", badge: "Ver", tone: N },
    ...(s.envFallback && !(c.ruc && c.hasSolPass && c.hasCert) ? [{ id: "fx:env", t: "Configuración del servidor", sub: "Mientras esto esté incompleto se usan los datos de prueba del servidor", badge: "En uso", tone: N } as Row] : []),
  ];
}

function useSave(onDone: () => void) {
  const [busy, setBusy] = useState(false);
  return {
    busy,
    run: async (part: Record<string, unknown>, ok: string) => {
      setBusy(true);
      try { await saveConfig(part); toast(ok); onDone(); } catch (e) { toast((e as Error).message); } finally { setBusy(false); }
    },
  };
}

export function EmisorSheet({ s, onDone }: { s: ConfigStatus; onDone: () => void }) {
  const c = s.stored;
  const [ruc, setRuc] = useState(c.ruc);
  const [rs, setRs] = useState(c.razonSocial);
  const [nc, setNc] = useState(c.nombreComercial);
  const [dir, setDir] = useState(c.direccion);
  const [env, setEnv] = useState<"beta" | "prod">(c.env);
  const sv = useSave(onDone);
  return (
    <>
      <SheetSub sub="Datos con los que se emiten las boletas y facturas. Deben coincidir con el RUC registrado en SUNAT." />
      <TextField label="RUC (11 dígitos)" value={ruc} onChange={(v) => setRuc(v.replace(/\D/g, "").slice(0, 11))} />
      <TextField label="Razón social" value={rs} onChange={setRs} />
      <TextField label="Nombre comercial (opcional)" value={nc} onChange={setNc} />
      <TextField label="Dirección fiscal (opcional)" value={dir} onChange={setDir} />
      <Field label="Entorno">
        <select value={env} onChange={(e) => setEnv(e.target.value as "beta" | "prod")} style={{ height: 48, borderRadius: 12, border: 0, boxShadow: "inset 0 0 0 1px var(--line)", padding: "0 14px", fontSize: 15, background: "var(--surface)", color: "inherit" }}>
          <option value="beta">Pruebas (servidor de pruebas de SUNAT: sin validez, no usa tu clave SOL)</option>
          <option value="prod">Producción (comprobantes reales ante SUNAT)</option>
        </select>
      </Field>
      {env === "prod" && <SheetSub sub="En producción cada boleta o factura es un documento real ante SUNAT: se corrige solo con una nota de crédito. Usa pruebas hasta tener todo cargado." badge="Atención" tone={W} />}
      <Actions items={[{ t: sv.busy ? "Guardando…" : "Guardar", kind: "p", icon: "save", off: sv.busy, run: () => void sv.run({ action: "emisor", ruc, razonSocial: rs, nombreComercial: nc, direccion: dir, env }, "Datos del emisor guardados") }]} />
    </>
  );
}

export function SolSheet({ s, onDone }: { s: ConfigStatus; onDone: () => void }) {
  const [user, setUser] = useState(s.stored.solUser);
  const [pass, setPass] = useState("");
  const sv = useSave(onDone);
  return (
    <>
      <SheetSub sub="Es el usuario secundario que se crea en SUNAT Operaciones en Línea (Clave SOL → Usuarios secundarios), con permiso para facturación electrónica. No uses la clave del titular." />
      <TextField label="Usuario SOL secundario" value={user} onChange={setUser} />
      <TextField label={s.stored.hasSolPass ? "Nueva clave SOL (la actual no se muestra)" : "Clave SOL"} value={pass} onChange={setPass} type="password" />
      <SheetSub sub="La clave se cifra en el servidor y no se vuelve a mostrar. Solo el administrador puede cambiarla." />
      {!s.vaultReady && <SheetSub sub="El servidor aún no tiene la llave de cifrado: no se puede guardar. Avisa al responsable técnico." badge="No disponible" tone={E} />}
      <Actions items={[{ t: sv.busy ? "Guardando…" : "Guardar clave", kind: "p", icon: "save", off: sv.busy || !s.vaultReady, run: () => { if (!user.trim() || !pass) return toast("Completa usuario y clave"); void sv.run({ action: "sol", solUser: user, solPass: pass }, "Clave SOL guardada").then(() => setPass("")); } }]} />
    </>
  );
}

export function CertSheet({ s, onDone }: { s: ConfigStatus; onDone: () => void }) {
  const [file, setFile] = useState<File | null>(null);
  const [pass, setPass] = useState("");
  const sv = useSave(onDone);
  async function upload() {
    if (!file) return toast("Elige el archivo del certificado (.pfx o .p12)");
    if (file.size > 200_000) return toast("El archivo es demasiado grande para ser un certificado");
    const b64 = btoa(String.fromCharCode(...new Uint8Array(await file.arrayBuffer())));
    await sv.run({ action: "cert", pfxB64: b64, password: pass }, "Certificado guardado");
    setPass(""); setFile(null);
  }
  return (
    <>
      <SheetSub sub="Certificado digital del consultorio (archivo .pfx o .p12) y su contraseña. Se abre en el servidor, se valida y la llave privada se guarda cifrada; nunca vuelve al navegador." />
      {s.stored.hasCert && <SheetSub sub={`Actual: ${s.stored.certSubject}`} badge="Subir uno nuevo lo reemplaza" tone={W} />}
      <Field label="Archivo del certificado">
        <input type="file" accept=".pfx,.p12" onChange={(e) => setFile(e.target.files?.[0] ?? null)} aria-label="Archivo del certificado" />
      </Field>
      <TextField label="Contraseña del certificado" value={pass} onChange={setPass} type="password" />
      {!s.vaultReady && <SheetSub sub="El servidor aún no tiene la llave de cifrado: no se puede guardar. Avisa al responsable técnico." badge="No disponible" tone={E} />}
      <Actions items={[{ t: sv.busy ? "Validando…" : "Guardar certificado", kind: "p", icon: "save", off: sv.busy || !s.vaultReady, run: () => void upload() }]} />
    </>
  );
}

export function ListaSheet({ s }: { s: ConfigStatus }) {
  const [month, setMonth] = useState(todayISO().slice(0, 7));
  const [loaded, setLoaded] = useState<{ month: string; rows: DocRow[] } | null>(null);
  const rows = loaded?.month === month ? loaded.rows : null;
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    let alive = true;
    comprobantesDelMes(month, s.stored.env).then((r) => { if (alive) setLoaded({ month, rows: r }); }).catch((e) => { if (alive) { setLoaded({ month, rows: [] }); toast((e as Error).message); } });
    return () => { alive = false; };
  }, [month, s.stored.env]);
  const sum = rows ? resumen(rows) : null;
  async function excel() {
    if (!rows?.length) return;
    setBusy(true);
    try {
      const { buildComprobantesWorkbook } = await import("@/lib/sunat/list-xlsx");
      const blob = await buildComprobantesWorkbook({ clinic: s.stored.razonSocial, ruc: s.stored.ruc, month, rows });
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob); a.download = `comprobantes-${month}.xlsx`;
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 2000);
      toast("Excel descargado");
    } catch { toast("No se pudo generar el Excel"); } finally { setBusy(false); }
  }
  return (
    <>
      <SheetSub sub={`Comprobantes electrónicos emitidos desde DentAssist en ${s.stored.env === "prod" ? "producción (series B001, F001, BC01, FC01)" : "el entorno de pruebas (no tienen validez)"}. No aparecen en el listado «EB01» del portal SOL: aquí está el completo.`} />
      <Field label="Mes">
        <input type="month" aria-label="Mes" value={month} max={todayISO().slice(0, 7)} onChange={(e) => e.target.value && setMonth(e.target.value)} style={{ height: 48, borderRadius: 12, border: 0, boxShadow: "inset 0 0 0 1px var(--line)", padding: "0 14px", fontSize: 16, background: "var(--surface)", color: "inherit", fontFamily: "inherit" }} />
      </Field>
      {sum && rows!.length > 0 && <SheetSub sub={`Ventas ${money(sum.ventas)} − notas de crédito ${money(sum.notas)} = neto ${money(sum.neto)}${sum.rechazados ? ` · ${sum.rechazados} rechazado(s)` : ""}`} />}
      {rows === null && <SheetSub sub="Cargando…" />}
      {rows?.length === 0 && <SheetSub sub="No hay comprobantes en este mes." />}
      <div className="tnum" style={{ display: "flex", flexDirection: "column", gap: 6, fontSize: 13 }}>
        {rows?.map((d) => (
          <div key={d.serie + d.numero} style={{ display: "flex", justifyContent: "space-between", gap: 8, padding: "8px 10px", borderRadius: 10, boxShadow: "inset 0 0 0 1px var(--line)" }}>
            <span style={{ minWidth: 0 }}><b>{d.serie}-{d.numero}</b> · {DOC_NAME[d.doc_type]}<br /><span style={{ color: "var(--ink-500)" }}>{d.issued_on?.split("-").reverse().join("/")} · {d.customer_name || "CLIENTES VARIOS"}{d.ref_serie ? ` · anula ${d.ref_serie}-${d.ref_numero}` : ""}</span></span>
            <span style={{ textAlign: "right", whiteSpace: "nowrap" }}><b>{money(d.total)}</b><br /><span style={{ color: d.status === "aceptado" ? "var(--success-fg)" : d.status === "rechazado" ? "var(--error-fg)" : "var(--warning-fg)" }}>{d.status === "aceptado" ? "Aceptado" : d.status === "rechazado" ? "Rechazado" : "Pendiente"}</span></span>
          </div>
        ))}
      </div>
      <Actions items={[{ t: busy ? "Generando…" : "Descargar Excel del mes", kind: "p", icon: "download", off: busy || !rows?.length, run: () => void excel() }]} />
    </>
  );
}
