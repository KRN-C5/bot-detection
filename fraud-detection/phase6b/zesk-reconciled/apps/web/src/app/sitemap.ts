import type { MetadataRoute } from "next";
import { SITE_URL } from "@/lib/site";

/** Public pages only. Workspaces and the console are behind sign-in and are not listed. */
export default function sitemap(): MetadataRoute.Sitemap {
  const pages: Array<[string, number]> = [["/", 1], ["/discover", 0.9], ["/creators", 0.8], ["/agencies", 0.6], ["/pricing", 0.7], ["/book", 0.5]];
  return pages.map(([path, priority]) => ({ url: `${SITE_URL}${path}`, changeFrequency: "weekly", priority }));
}
