import ConsentBanner from "@/components/public/ConsentBanner";
import PublicGate from "@/components/public/PublicGate";
import { MULTI_TENANT, PLATFORM_PANEL, isRemote } from "@/lib/backend/config";
import { getClinicSlug, getSite } from "@/lib/backend/site-server";

function Unavailable({ title, text }: { title: string; text: string }) {
  return (
    <main style={{ minHeight: "100vh", display: "flex", alignItems: "center", justifyContent: "center", padding: 24, textAlign: "center", fontFamily: "system-ui, sans-serif" }}>
      <div style={{ maxWidth: 420 }}>
        <h1 style={{ fontSize: 24, margin: "0 0 8px" }}>{title}</h1>
        <p style={{ color: "#6b7280", margin: 0 }}>{text}</p>
      </div>
    </main>
  );
}

export default async function PublicLayout({ children }: { children: React.ReactNode }) {
  // Despliegue de la plataforma: solo llega aquí la portada de DentAssist (el resto lo redirige src/proxy.ts).
  if (PLATFORM_PANEL) return <>{children}</>;
  if (isRemote) {
    // Plataforma: un dominio que no es de ningún consultorio no muestra la web de otro.
    if (MULTI_TENANT && !(await getClinicSlug())) return <Unavailable title="Consultorio no encontrado" text="Esta dirección no corresponde a ningún consultorio. Revisa el enlace." />;
    const site = await getSite();
    if (site?.license === "suspendida") return <Unavailable title={site.clinic?.name ?? "Sitio no disponible"} text="Este sitio no está disponible por el momento. Si tienes una cita, comunícate directamente con el consultorio." />;
  }
  return (
    <>
      <PublicGate>{children}</PublicGate>
      <ConsentBanner />
    </>
  );
}
