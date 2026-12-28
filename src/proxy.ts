import { NextResponse, type NextRequest } from "next/server";

// Despliegue de la plataforma (NEXT_PUBLIC_PLATFORM_PANEL=1): solo existen la portada de DentAssist (/) y el panel
// (/plataforma); las rutas de una clínica (reserva, mis citas…) llevan al panel. En las clínicas no hace nada.
const PANEL = process.env.NEXT_PUBLIC_PLATFORM_PANEL === "1";

export function proxy(req: NextRequest) {
  if (!PANEL || req.nextUrl.pathname === "/") return NextResponse.next();
  return NextResponse.redirect(new URL("/plataforma", req.url));
}

export const config = {
  matcher: ["/((?!_next/|api/|plataforma|intranet|icon|favicon|manifest|pwa-icon|robots|sitemap|sw\\.js|.*\\.[a-z0-9]+$).*)"],
};
