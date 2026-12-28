import type { Metadata } from "next";
import Landing from "@/components/public/Landing";
import SaasLanding from "@/components/saas/SaasLanding";
import { PLATFORM_PANEL } from "@/lib/backend/config";

// En el despliegue de la plataforma la portada es la de DentAssist (venta del servicio); en el de una clínica, su web.
export const metadata: Metadata | undefined = PLATFORM_PANEL
  ? {
      title: { absolute: "DentAssist · Software para consultorios dentales" },
      description: "Agenda, historia clínica con odontograma, reserva en línea, inventario, finanzas y facturación SUNAT para consultorios dentales del Perú. Funciona en la computadora y el celular, incluso sin internet.",
      openGraph: { title: "DentAssist · Software para consultorios dentales", description: "Todo tu consultorio en un solo lugar: agenda, pacientes, odontograma, cobros y SUNAT.", siteName: "DentAssist" },
    }
  : undefined;

// Sin título propio en la web de una clínica: la portada usa el nombre de la clínica (definido en el layout).
export default function Page() {
  return PLATFORM_PANEL ? <SaasLanding /> : <Landing />;
}
