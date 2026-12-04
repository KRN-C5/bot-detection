/** Public origin of the site, for canonical links, social previews and the sitemap. */
export const SITE_URL = (process.env.NEXT_PUBLIC_SITE_URL ?? process.env.APP_URL ?? "http://localhost:3000").replace(/\/$/, "");
