"use client";
import { useEffect, useState } from "react";
import { mfaConfirm, mfaDisable, mfaEnroll, mfaFactor } from "@/lib/backend/auth";
import { toast } from "@/lib/toast";
import { Actions, G, N, SheetSub, TextField } from "./kit";

/** Doble factor de la cuenta de quien está usando la app: código de 6 dígitos de una app (Google Authenticator, Microsoft Authenticator, Authy…). */
export default function MfaSheet({ onChange }: { onChange?: () => void }) {
  const [factor, setFactor] = useState<string | null | undefined>(undefined);
  const [setup, setSetup] = useState<{ id: string; qr: string; secret: string } | null>(null);
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");

  const load = () => void mfaFactor().then(setFactor).catch(() => setFactor(null));
  useEffect(load, []);

  async function start() {
    setBusy(true); setMsg("");
    const r = await mfaEnroll();
    setBusy(false);
    if ("error" in r) return setMsg(r.error);
    setSetup(r);
  }
  async function confirm() {
    if (!setup || code.replace(/\D/g, "").length !== 6) return setMsg("Escribe los 6 dígitos que muestra la app");
    setBusy(true); setMsg("");
    const err = await mfaConfirm(setup.id, code);
    setBusy(false);
    if (err) return setMsg(err);
    setSetup(null); setCode("");
    toast("Doble factor activado: desde ahora se pedirá el código al iniciar sesión");
    load(); onChange?.();
  }
  async function disable() {
    if (!factor || !confirm_("¿Desactivar el doble factor? Tu cuenta quedará protegida solo con la contraseña.")) return;
    setBusy(true);
    const err = await mfaDisable(factor);
    setBusy(false);
    if (err) return setMsg(err);
    toast("Doble factor desactivado");
    load(); onChange?.();
  }

  if (factor === undefined) return <div style={{ fontSize: 13, color: "var(--ink-500)" }}>Cargando…</div>;
  if (factor) return (
    <>
      <SheetSub sub="Al iniciar sesión se pide, además de la contraseña, el código de 6 dígitos de tu app de autenticación. Aunque alguien robe tu contraseña, no puede entrar ni leer datos sin tu celular." badge="Activo" tone={G} />
      {msg && <div role="alert" style={{ fontSize: 13, color: "var(--error-fg)", fontWeight: 600 }}>{msg}</div>}
      <Actions items={[{ t: busy ? "Un momento…" : "Desactivar doble factor", kind: "x", icon: "lock", run: () => { if (!busy) void disable(); } }]} />
    </>
  );
  return (
    <>
      <SheetSub sub="Protege tu cuenta con un segundo paso: además de la contraseña, un código de 6 dígitos que cambia cada 30 segundos en tu celular. Recomendado para administradores." badge="Apagado" tone={N} />
      {!setup && <Actions items={[{ t: busy ? "Un momento…" : "Activar doble factor", kind: "p", icon: "shield-check", run: () => { if (!busy) void start(); } }]} />}
      {setup && (
        <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
          <div style={{ fontSize: 14, lineHeight: 1.5 }}>1. Instala <b>Google Authenticator</b> o <b>Microsoft Authenticator</b> en tu celular.<br />2. Escanea este código QR (o escribe la clave a mano).<br />3. Escribe el código de 6 dígitos que aparece en la app.</div>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={setup.qr} alt="Código QR para la app de autenticación" width={180} height={180} style={{ background: "#fff", borderRadius: 12, padding: 8, alignSelf: "center" }} />
          <code style={{ fontSize: 13, overflowWrap: "anywhere", textAlign: "center" }}>{setup.secret}</code>
          <TextField label="Código de 6 dígitos" value={code} onChange={(v) => setCode(v.replace(/\D/g, "").slice(0, 6))} />
          <Actions items={[{ t: busy ? "Verificando…" : "Confirmar y activar", kind: "p", icon: "shield-check", run: () => { if (!busy) void confirm(); } }]} />
        </div>
      )}
      {msg && <div role="alert" style={{ fontSize: 13, color: "var(--error-fg)", fontWeight: 600 }}>{msg}</div>}
    </>
  );
}

const confirm_ = (m: string) => typeof window !== "undefined" && window.confirm(m);
