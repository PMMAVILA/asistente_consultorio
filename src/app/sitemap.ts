import type { MetadataRoute } from "next";
import { siteBase } from "@/lib/backend/site-url";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const base = await siteBase();
  if (!base) return [];
  return ["", "/reserva", "/privacidad"].map((p) => ({ url: `${base}${p}`, changeFrequency: "weekly" as const }));
}
