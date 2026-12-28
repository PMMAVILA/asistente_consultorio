import type { Metadata } from "next";
import { notFound } from "next/navigation";
import Plataforma from "@/components/plataforma/Plataforma";
import { PLATFORM_PANEL } from "@/lib/backend/config";

export const metadata: Metadata = { title: { absolute: "DentAssist · Plataforma" }, robots: { index: false, follow: false } };

/** Solo existe en el despliegue del panel (dominio propio de la plataforma); en los dominios de las clínicas responde 404. */
export default function Page() {
  if (!PLATFORM_PANEL) notFound();
  return <Plataforma />;
}
