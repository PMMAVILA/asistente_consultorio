// COPIA AUTOMÁTICA DIARIA a Backblaze B2 (compatible con S3).
// Lee los datos de cada clínica, los cifra con BACKUP_PASSPHRASE (mismo formato que el respaldo manual de la app y que
// scripts/descifrar-respaldo.mjs) y los sube a B2. Cada ejecución queda registrada en la tabla backup_runs.
// La llama el programador de Supabase (pg_cron) con el encabezado x-backup-secret; sin él responde 401.
//
// Secretos de la función (Supabase → Edge Functions → Secrets): B2_KEY_ID, B2_APP_KEY, B2_BUCKET, B2_ENDPOINT
// (por ejemplo https://s3.us-west-004.backblazeb2.com) y BACKUP_PASSPHRASE (la clave de cifrado: guárdala aparte, sin ella no se abre la copia).
import { createClient } from "npm:@supabase/supabase-js@2";
import { encryptBackup, fileEncryptor } from "./crypto.ts";
import { objectExists, putObject } from "./sigv4.ts";

const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { "Content-Type": "application/json" } });
const TABLES: [string, string[]][] = [
  ["patients", ["id"]], ["appointments", ["date", "slot"]], ["payments", ["id"]], ["patient_records", ["patient_id", "kind"]],
  ["clinical_notes", ["id"]], ["patient_files", ["id"]], ["outbox", ["id"]], ["staff", ["created_at"]], ["clinic_docs", ["key"]],
  ["payment_audit", ["id"]], ["clinical_note_audit", ["id"]], ["receipt_counters", ["clinic_id"]],
];
const PAGE = 1000;
const MAX_NUEVOS = 30;

/** Lista todos los archivos de un bucket bajo una carpeta (recorre las subcarpetas). Las carpetas vienen con id nulo. */
// deno-lint-ignore no-explicit-any
async function listarArchivos(db: any, bucket: string, prefijo: string): Promise<string[]> {
  const out: string[] = [];
  const pendientes = [prefijo];
  while (pendientes.length) {
    const p = pendientes.pop()!;
    for (let offset = 0; ; offset += 100) {
      const { data, error } = await db.storage.from(bucket).list(p, { limit: 100, offset });
      if (error) throw error;
      for (const x of (data ?? []) as { name: string; id: string | null }[]) (x.id === null ? pendientes : out).push(`${p}/${x.name}`);
      if (!data || data.length < 100) break;
    }
  }
  return out;
}

Deno.serve(async (req) => {
  const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
  const ok = await db.rpc("backup_secret_ok", { p: req.headers.get("x-backup-secret") ?? "" });
  if (ok.error || ok.data !== true) return json({ error: "unauthorized" }, 401);

  const keyId = Deno.env.get("B2_KEY_ID")?.trim(), appKey = Deno.env.get("B2_APP_KEY")?.trim(), bucket = Deno.env.get("B2_BUCKET")?.trim();
  // Se acepta con o sin «https://», con espacios o con una barra final: se normaliza a https://s3.<región>.backblazeb2.com
  const rawEndpoint = (Deno.env.get("B2_ENDPOINT") ?? "").trim().replace(/^https?:\/\//i, "").split("/")[0];
  const endpoint = rawEndpoint ? `https://${rawEndpoint}` : "", pass = Deno.env.get("BACKUP_PASSPHRASE");
  const log = (r: Record<string, unknown>) => db.from("backup_runs").insert(r);
  if (!keyId || !appKey || !bucket || !endpoint || !pass) {
    await log({ ok: false, error: "Falta configurar los secretos de la copia automática (B2_KEY_ID, B2_APP_KEY, B2_BUCKET, B2_ENDPOINT o BACKUP_PASSPHRASE)" });
    return json({ error: "not_configured" }, 503);
  }
  const region = /^https:\/\/s3\.([^.]+)\.backblazeb2\.com$/.exec(endpoint)?.[1];
  if (!region) {
    await log({ ok: false, error: `B2_ENDPOINT no es válido (se recibió «${rawEndpoint.slice(0, 60)}»). Debe ser como s3.us-west-004.backblazeb2.com` });
    return json({ error: "bad_endpoint" }, 500);
  }

  const { data: clinics, error: ce } = await db.from("clinics").select("*");
  if (ce) { await log({ ok: false, error: "No se pudo leer la lista de clínicas" }); return json({ error: "db" }, 500); }
  const results: unknown[] = [];
  for (const clinic of clinics ?? []) {
    try {
      const tables: Record<string, unknown[]> = {};
      for (const [t, order] of TABLES) {
        const rows: unknown[] = [];
        for (let from = 0; ; from += PAGE) {
          let q = db.from(t).select("*").eq("clinic_id", clinic.id);
          for (const o of order) q = q.order(o);
          const { data, error } = await q.range(from, from + PAGE - 1);
          if (error) throw new Error(`No se pudo leer ${t}: ${error.message}`);
          rows.push(...(data ?? []));
          if (!data || data.length < PAGE) break;
        }
        tables[t] = rows;
      }
      const body = new TextEncoder().encode(await encryptBackup(JSON.stringify({ app: "DentAssist", version: 1, createdAt: new Date().toISOString(), clinic, tables }), pass));
      const file = `${clinic.slug}/respaldo-${new Date().toISOString().slice(0, 10)}.cifrado.json`;
      await putObject({ endpoint, region, bucket, key: file, body, accessKey: keyId, secretKey: appKey, contentType: "application/json" });
      // Archivos del paciente (radiografías, fotos, PDF): viven en el almacenamiento privado, no en las tablas. Cada día se copian a B2,
      // cifrados y en binario (formato DAF1, sin inflarlos), los que todavía no están allí. Se revisa cada uno (HEAD), así que si una
      // copia falla o se borra, la siguiente ejecución la repone. Hasta MAX_NUEVOS por ejecución para no pasar el tiempo límite.
      let copied = 0, failed = 0, pending = 0, present = 0, encryptFile: Awaited<ReturnType<typeof fileEncryptor>> | null = null;
      for (const f of (tables.patient_files ?? []) as { id: number; patient_id: number; name: string; storage_path: string | null }[]) {
        if (!f.storage_path) continue;
        try {
          const key = `${clinic.slug}/archivos/${f.id}.cifrado.bin`;
          if (await objectExists({ endpoint, region, bucket, key, accessKey: keyId, secretKey: appKey })) { present++; continue; }
          if (copied >= MAX_NUEVOS) { pending++; continue; }
          const dl = await db.storage.from("patient-files").download(f.storage_path);
          if (dl.error || !dl.data) throw new Error(dl.error?.message ?? "sin contenido");
          encryptFile ??= await fileEncryptor(pass);
          const body = await encryptFile({ app: "DentAssist", kind: "archivo", id: f.id, patient_id: f.patient_id, name: f.name, path: f.storage_path }, new Uint8Array(await dl.data.arrayBuffer()));
          await putObject({ endpoint, region, bucket, key, body, accessKey: keyId, secretKey: appKey, contentType: "application/octet-stream" });
          copied++;
        } catch { failed++; }
      }
      // Medios del sitio (fotos y videos de la web, logos, doctores): bucket público «clinic-media». Se copian tal cual (ya son públicos)
      // a <clínica>/medios/… en B2. Los nombres llevan fecha y no se reescriben, así que basta con revisar si ya existen.
      let mCopiados = 0, mPresentes = 0, mPendientes = 0, mFallidos = 0;
      try {
        for (const ruta of await listarArchivos(db, "clinic-media", clinic.id)) {
          try {
            const key = `${clinic.slug}/medios/${ruta.slice(clinic.id.length + 1)}`;
            if (await objectExists({ endpoint, region, bucket, key, accessKey: keyId, secretKey: appKey })) { mPresentes++; continue; }
            if (mCopiados >= MAX_NUEVOS) { mPendientes++; continue; }
            const dl = await db.storage.from("clinic-media").download(ruta);
            if (dl.error || !dl.data) throw new Error(dl.error?.message ?? "sin contenido");
            await putObject({ endpoint, region, bucket, key, body: new Uint8Array(await dl.data.arrayBuffer()), accessKey: keyId, secretKey: appKey, contentType: dl.data.type || "application/octet-stream" });
            mCopiados++;
          } catch { mFallidos++; }
        }
      } catch { mFallidos++; }
      const counts = { ...Object.fromEntries(Object.entries(tables).map(([k, v]) => [k, v.length])), medios: mCopiados + mPresentes, medios_nuevos: mCopiados, ...(mPendientes ? { medios_pendientes: mPendientes } : {}), ...(mFallidos ? { medios_fallidos: mFallidos } : {}), archivos: copied + present, archivos_nuevos: copied, ...(pending ? { archivos_pendientes: pending } : {}), ...(failed ? { archivos_fallidos: failed } : {}) };
      await log({ clinic_id: clinic.id, ok: true, file, bytes: body.length, counts });
      results.push({ clinic: clinic.slug, file, bytes: body.length, archivos: copied + present, nuevos: copied, pendientes: pending, fallidos: failed, medios: mCopiados + mPresentes, medios_nuevos: mCopiados });
    } catch (e) {
      await log({ clinic_id: clinic.id, ok: false, error: String(e instanceof Error ? e.message : e).slice(0, 500) });
      results.push({ clinic: clinic.slug, error: true });
    }
  }
  return json({ results });
});
