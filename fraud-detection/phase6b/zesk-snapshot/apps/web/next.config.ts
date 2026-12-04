import type { NextConfig } from "next";

/**
 * The only origins a page may frame: the official embedded players. Kept in step with
 * EMBED_ORIGINS in packages/integrations/src/video.ts (a unit test compares the two).
 */
const EMBED_ORIGINS = ["https://www.youtube-nocookie.com", "https://www.tiktok.com", "https://www.instagram.com", "https://www.facebook.com"];

const securityHeaders = [
  // Scoped to what this policy can promise today: which frames load, who may frame us, no plugins, no <base> hijack.
  { key: "Content-Security-Policy", value: `frame-src 'self' ${EMBED_ORIGINS.join(" ")}; frame-ancestors 'self'; object-src 'none'; base-uri 'self'; form-action 'self'` },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "SAMEORIGIN" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=()" },
];

const nextConfig: NextConfig = {
  async headers() {
    return [{ source: "/:path*", headers: securityHeaders }];
  },
  transpilePackages: ["@clipx/utilities", "@clipx/contracts"],
  // Lets a production build run beside a live dev server (used for performance checks).
  distDir: process.env.NEXT_DIST_DIR ?? ".next",
  // Without this, opening the dev server on 127.0.0.1 blocks /_next dev resources and pages never hydrate.
  allowedDevOrigins: ["127.0.0.1"],
  async rewrites() {
    return [
      {
        source: "/api/v1/:path*",
        destination: `${process.env.API_INTERNAL_URL ?? "http://127.0.0.1:4000"}/api/v1/:path*`,
      },
    ];
  },
};

export default nextConfig;
