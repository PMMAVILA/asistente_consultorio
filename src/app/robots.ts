import type { MetadataRoute } from "next";
import { PLATFORM_PANEL } from "@/lib/backend/config";
import { siteBase } from "@/lib/backend/site-url";

export default async function robots(): Promise<MetadataRoute.Robots> {
  if (PLATFORM_PANEL) return { rules: { userAgent: "*", allow: "/", disallow: ["/plataforma", "/intranet", "/api/"] } };
  const base = await siteBase();
  return {
    rules: { userAgent: "*", allow: "/", disallow: ["/intranet", "/plataforma", "/clientes", "/mi-cita", "/mis-citas"] },
    ...(base ? { sitemap: `${base}/sitemap.xml` } : {}),
  };
}
