import { redirect } from "next/navigation";
import { PLATFORM_PANEL } from "@/lib/backend/config";

/** El despliegue del panel de la plataforma no tiene intranet de clínica. */
export default function IntranetLayout({ children }: { children: React.ReactNode }) {
  if (PLATFORM_PANEL) redirect("/plataforma");
  return <>{children}</>;
}
