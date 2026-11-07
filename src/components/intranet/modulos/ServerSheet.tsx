"use client";
import { useEffect, useState } from "react";
import { SUPABASE_KEY, SUPABASE_URL } from "@/lib/backend/config";
import { type Level, type ServerRow, createServerToken, fetchServers, installCommands, overallLevel, presence, revokeServer, serverChecks } from "@/lib/backend/server-status";
import { toast } from "@/lib/toast";
import { Actions, SheetSub, TextField } from "./kit";

const DOT: Record<Level, string> = { ok: "var(--success-fg)", warn: "var(--warning-fg)", bad: "var(--error-fg)", none: "var(--ink-300)" };
const BG: Record<Level, string> = { ok: "var(--success-bg)", warn: "var(--warning-bg)", bad: "var(--error-bg)", none: "var(--surface)" };
const FG: Record<Level, string> = { ok: "var(--success-fg)", warn: "var(--warning-fg)", bad: "var(--error-fg)", none: "var(--ink-700)" };
const code: React.CSSProperties = { display: "block", padding: "8px 10px", borderRadius: 8, background: "var(--surface-2, var(--brand-50))", fontFamily: "ui-monospace, monospace", fontSize: 12, overflowWrap: "anywhere", userSelect: "all" };

/** Estado del servidor físico (la laptop): quién avisa, cómo está y cómo conectarlo. Solo administradores. */
export default function ServerSheet() {
  const [rows, setRows] = useState<ServerRow[] | null>(null);
  const [err, setErr] = useState("");
  const [tick, setTick] = useState(0);
  const [now, setNow] = useState(() => Date.now());
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState("Laptop servidor");
  const [token, setToken] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let alive = true;
    fetchServers().then((r) => { if (alive) { setRows(r); setNow(Date.now()); } }).catch((e) => alive && setErr(e instanceof Error ? e.message : "No se pudo consultar"));
    return () => { alive = false; };
  }, [tick]);
  // Se actualiza solo cada 30 s mientras está abierto.
  useEffect(() => { const t = setInterval(() => setTick((x) => x + 1), 30_000); return () => clearInterval(t); }, []);

  async function connect() {
    setBusy(true); setErr("");
    try { setToken(await createServerToken(name.trim())); setTick((x) => x + 1); }
    catch (e) { setErr(e instanceof Error ? e.message : "No se pudo crear el token"); }
    setBusy(false);
  }
  async function remove(r: ServerRow) {
    if (!window.confirm(`¿Quitar «${r.name}»? Dejará de poder avisar. Para volver a conectarlo hay que crear un token nuevo.`)) return;
    try { await revokeServer(r.id); toast("Servidor quitado"); setTick((x) => x + 1); } catch (e) { setErr(e instanceof Error ? e.message : "No se pudo quitar"); }
  }

  if (err && !rows) return <div role="alert" style={{ fontSize: 13, color: "var(--error-fg)", fontWeight: 600 }}>{err}</div>;
  if (!rows) return <div role="status" style={{ fontSize: 13, color: "var(--ink-500)" }}>Consultando…</div>;
  const cmds = installCommands({ supaUrl: SUPABASE_URL, supaKey: SUPABASE_KEY, base: typeof window !== "undefined" ? window.location.origin : "" });

  return (
    <>
      <SheetSub sub="La laptop servidor avisa cada 5 minutos cómo está (sin abrir ningún puerto en tu casa). Aquí ves si está encendida, si el disco está sano y si la descarga de copias funciona." />
      {err && <div role="alert" style={{ fontSize: 13, color: "var(--error-fg)", fontWeight: 600 }}>{err}</div>}
      {rows.length === 0 && !adding && <div style={{ padding: 12, borderRadius: 12, background: "var(--warning-bg)", color: "var(--warning-fg)", fontWeight: 600, fontSize: 14 }}>Todavía no hay ningún servidor conectado.</div>}
      {rows.map((r) => {
        const pr = presence(r.last_seen, now), lvl = overallLevel(r, now), checks = serverChecks(r.payload), b = r.payload?.backup;
        return (
          <div key={r.id} style={{ display: "flex", flexDirection: "column", gap: 10, padding: 14, borderRadius: 14, boxShadow: "inset 0 0 0 1px var(--line)" }}>
            <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
              <b style={{ fontSize: 16, flex: 1 }}>{r.name}{r.payload?.host ? ` · ${r.payload.host}` : ""}</b>
              <span style={{ padding: "5px 12px", borderRadius: 999, fontSize: 13, fontWeight: 700, background: BG[lvl === "none" ? pr.level : lvl], color: FG[lvl === "none" ? pr.level : lvl] }}>{lvl === "ok" ? "Todo bien" : lvl === "warn" ? "Revisar" : lvl === "bad" ? "Atención" : pr.badge}</span>
            </div>
            <span style={{ fontSize: 13, color: FG[pr.level], fontWeight: 600 }}>{pr.text}</span>
            {checks.length > 0 && (
              <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                {checks.map((c) => (
                  <div key={c.key} style={{ display: "flex", gap: 8, alignItems: "baseline", fontSize: 14 }}>
                    <span aria-hidden="true" style={{ width: 10, height: 10, borderRadius: "50%", background: DOT[c.level], flexShrink: 0, transform: "translateY(1px)" }} />
                    <span style={{ minWidth: 150, color: "var(--ink-500)" }}>{c.label}</span>
                    <b className="tnum" style={{ color: c.level === "bad" ? "var(--error-fg)" : "var(--ink-900)", overflowWrap: "anywhere" }}>{c.value}</b>
                  </div>
                ))}
              </div>
            )}
            {b && <div className="tnum" style={{ fontSize: 13, color: "var(--ink-500)", lineHeight: 1.5 }}>{b.copias} copias diarias y {b.docs} documentos de pacientes guardados en la laptop · revisado {b.revision}</div>}
            <button type="button" onClick={() => void remove(r)} style={{ alignSelf: "flex-start", cursor: "pointer", border: 0, background: "transparent", color: "var(--error-fg)", fontWeight: 700, fontSize: 13, fontFamily: "inherit", padding: "4px 0" }}>Quitar este servidor</button>
          </div>
        );
      })}

      {adding ? (
        <div style={{ display: "flex", flexDirection: "column", gap: 10, padding: 14, borderRadius: 14, boxShadow: "inset 0 0 0 1.5px var(--brand-200)" }}>
          {!token ? (
            <>
              <TextField label="Nombre del servidor" value={name} onChange={setName} />
              <Actions items={[{ t: busy ? "Creando…" : "Crear token de conexión", kind: "p", icon: "check", run: () => { if (!busy && name.trim()) void connect(); } }, { t: "Cancelar", icon: "x", run: () => setAdding(false) }]} />
            </>
          ) : (
            <>
              <b style={{ fontSize: 14 }}>1. Copia este token. Solo se muestra ahora.</b>
              <code style={code}>{token}</code>
              <b style={{ fontSize: 14 }}>2. En el servidor (por SSH) ejecuta, una por una:</b>
              {cmds.map((c) => <code key={c} style={code}>{c}</code>)}
              <span style={{ fontSize: 12, color: "var(--ink-500)", lineHeight: 1.5 }}>La segunda orden (`less`) es para que <b>leas</b> el instalador antes de ejecutarlo; sal con la tecla q. Cuando la tercera te pida el token, pégalo (no se verá). Debe responder «Enviado»; en un par de minutos esta pantalla mostrará el estado.</span>
              <Actions items={[{ t: "Listo, ya lo instalé", kind: "p", icon: "check", run: () => { setToken(""); setAdding(false); setTick((x) => x + 1); } }]} />
            </>
          )}
        </div>
      ) : (
        <Actions items={[{ t: rows.length ? "Conectar otro servidor" : "Conectar un servidor", kind: rows.length ? undefined : "p", icon: "plus", run: () => setAdding(true) }, { t: "Actualizar", icon: "rotate-ccw", run: () => setTick((x) => x + 1) }]} />
      )}
    </>
  );
}
