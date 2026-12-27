import type { MetadataRoute } from "next";
import { siteBase } from "@/lib/backend/site-url";

export default async function robots(): Promise<MetadataRoute.Robots> {
  const base = await siteBase();
  return {
    rules: { userAgent: "*", allow: "/", disallow: ["/intranet", "/plataforma", "/clientes", "/mi-cita", "/mis-citas"] },
    ...(base ? { sitemap: `${base}/sitemap.xml` } : {}),
  };
}
