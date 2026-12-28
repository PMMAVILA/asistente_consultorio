import type { MetadataRoute } from "next";
import { PLATFORM_PANEL } from "@/lib/backend/config";
import { siteBase } from "@/lib/backend/site-url";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const base = await siteBase();
  if (!base || PLATFORM_PANEL) return [];
  return ["", "/reserva", "/privacidad"].map((p) => ({ url: `${base}${p}`, changeFrequency: "weekly" as const }));
}
