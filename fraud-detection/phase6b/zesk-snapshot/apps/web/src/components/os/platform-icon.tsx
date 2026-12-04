import * as React from "react";
import { cn } from "@/lib/utils";

/**
 * Simplified, single-colour platform marks drawn for Zesk at one stroke weight, used only
 * to identify where a post lives. Colour comes from `currentColor` unless `tone` is set.
 */
const PATHS: Record<string, React.ReactNode> = {
  YOUTUBE: (
    <>
      <rect x="2.5" y="5.5" width="19" height="13" rx="4" />
      <path d="M10.2 9.4v5.2l4.6-2.6z" fill="currentColor" stroke="none" />
    </>
  ),
  INSTAGRAM: (
    <>
      <rect x="3.5" y="3.5" width="17" height="17" rx="5" />
      <circle cx="12" cy="12" r="3.9" />
      <circle cx="17.2" cy="6.9" r="0.9" fill="currentColor" stroke="none" />
    </>
  ),
  TIKTOK: (
    <path d="M13.5 3.5v11.2a3.3 3.3 0 1 1-3.3-3.3M13.5 3.5c.4 2.6 2.3 4.4 5 4.6" />
  ),
  FACEBOOK: (
    <>
      <circle cx="12" cy="12" r="8.75" />
      <path d="M13.2 20.6v-7.2h2.4l.4-2.8h-2.8V8.9c0-.8.3-1.4 1.4-1.4H16V5.1a17 17 0 0 0-2.2-.1c-2.2 0-3.5 1.3-3.5 3.7v2h-2.4v2.8h2.4v7.2" />
    </>
  ),
  X: <path d="M4.5 4.5l15 15M19.5 4.5l-15 15" />,
};

export const PLATFORM_NAMES: Record<string, string> = {
  YOUTUBE: "YouTube Shorts",
  INSTAGRAM: "Instagram Reels",
  TIKTOK: "TikTok",
  FACEBOOK: "Facebook Reels",
  X: "X",
};

export const PLATFORM_TONES: Record<string, string> = {
  YOUTUBE: "var(--plat-youtube)",
  INSTAGRAM: "var(--plat-instagram)",
  TIKTOK: "var(--plat-tiktok)",
  FACEBOOK: "var(--plat-facebook)",
  X: "var(--plat-x)",
};

export function PlatformIcon({
  platform,
  size = 16,
  tone = false,
  className,
  title,
}: {
  platform: string;
  size?: number;
  tone?: boolean;
  className?: string;
  title?: string;
}) {
  const path = PATHS[platform];
  if (!path) return null;
  return (
    <svg
      viewBox="0 0 24 24"
      width={size}
      height={size}
      fill="none"
      stroke="currentColor"
      strokeWidth={1.75}
      strokeLinecap="round"
      strokeLinejoin="round"
      role={title ? "img" : undefined}
      aria-hidden={title ? undefined : true}
      aria-label={title}
      className={cn("shrink-0", className)}
      style={tone ? { color: PLATFORM_TONES[platform] } : undefined}
    >
      {path}
    </svg>
  );
}

/** A compact row of platform marks with an accessible list of names. */
export function PlatformRow({ platforms, size = 14, className }: { platforms: readonly string[]; size?: number; className?: string }) {
  const names = platforms.map((platform) => PLATFORM_NAMES[platform] ?? platform).join(", ");
  return (
    <span className={cn("os-platforms", className)} role="img" aria-label={names} title={names}>
      {platforms.map((platform) => (
        <PlatformIcon key={platform} platform={platform} size={size} />
      ))}
    </span>
  );
}
