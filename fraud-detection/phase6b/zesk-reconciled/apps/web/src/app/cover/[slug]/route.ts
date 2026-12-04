import { coverSvg } from "@/lib/cover-art";

/** Generated cover art. Pure function of the path and query, so it is cached for a year. */
export async function GET(request: Request, context: { params: Promise<{ slug: string }> }) {
  const { slug } = await context.params;
  const url = new URL(request.url);
  const category = url.searchParams.get("c")?.slice(0, 40) ?? null;
  const variant = Math.min(3, Math.max(0, Number(url.searchParams.get("v") ?? 0) || 0));
  const safe = slug.replace(/[^a-z0-9-]/gi, "").slice(0, 120);
  return new Response(coverSvg(safe, category, variant), {
    headers: {
      "content-type": "image/svg+xml; charset=utf-8",
      "cache-control": "public, max-age=31536000, immutable",
      "content-security-policy": "default-src 'none'; style-src 'unsafe-inline'",
      "x-content-type-options": "nosniff",
    },
  });
}
