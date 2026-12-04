import type { Metadata, Viewport } from "next";
import { cookies } from "next/headers";
import "./globals.css";
import { MotionProvider } from "@/components/preferences";
import { Providers } from "@/components/providers";
import { SITE_URL } from "@/lib/site";

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: {
    default: "Zesk: the creator rewards marketplace",
    template: "%s · Zesk",
  },
  description:
    "Brands fund campaigns. Creators and clippers publish short-form video and earn a set rate for verified views.",
  applicationName: "Zesk",
  icons: {
    icon: [
      {
        url:
          "data:image/svg+xml," +
          encodeURIComponent(
            '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><rect width="32" height="32" rx="7" fill="#e50920"/><path d="M9 9.5h14L9 22.5h14" fill="none" stroke="#fffdf7" stroke-width="3.4" stroke-linejoin="miter"/></svg>',
          ),
        type: "image/svg+xml",
      },
    ],
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#f7f7f7" },
    { media: "(prefers-color-scheme: dark)", color: "#0a0a0b" },
  ],
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const store = await cookies();
  const preference = store.get("zesk-theme")?.value;
  const theme = preference === "dark" || preference === "light" ? preference : undefined;
  const rail = store.get("zesk-rail")?.value === "collapsed" ? "collapsed" : "expanded";
  return (
    <html
      lang="en"
      data-theme={theme}
      data-rail={rail}
      suppressHydrationWarning
    >
      <body>
        <MotionProvider initialTheme={theme ?? "system"} initialRail={rail}>
          <Providers>{children}</Providers>
        </MotionProvider>
      </body>
    </html>
  );
}
