import { coverGround } from "./cover-art";

/** Photographs bundled for the original pilot campaigns. */
const photoCovers: Record<string, string> = {
  "5am-club-fitness-app": "/art/briefs/track.webp",
  "cold-brew-hot-takes-brew-co": "/art/briefs/coffee.webp",
  "indie-game-launch-pixel-forge": "/art/briefs/game.webp",
  "monsoon-reset-glow-theory": "/art/briefs/skincare.webp",
  "streetwear-drop-004-nocturne": "/art/briefs/streetwear.webp",
  "fintech-for-freelancers-ledgerly": "/art/briefs/studio.webp",
  "speedrun-highlights-pixel-forge": "/art/skate-session.webp",
  "mobile-esports-clutch-moments": "/art/briefs/game.webp",
  "five-minute-glow-routine": "/art/briefs/skincare.webp",
  "first-salary-budget-ledgerly": "/art/zesk-studio.webp",
  "street-food-sound-bites": "/art/briefs/coffee.webp",
};

interface ArtSource {
  slug: string;
  category?: string | null | undefined;
  coverImageUrl?: string | null | undefined;
}

function generated(slug: string, category: string | null | undefined, variant: number) {
  const query = new URLSearchParams();
  if (category) query.set("c", category);
  if (variant) query.set("v", String(variant));
  const suffix = query.toString();
  return `/cover/${encodeURIComponent(slug)}${suffix ? `?${suffix}` : ""}`;
}

/**
 * The frames a campaign cover can show. The first is the poster; the rest are
 * alternates the living-cover scheduler may crossfade to.
 */
export function campaignFrames(source: ArtSource | string): string[] {
  const input = typeof source === "string" ? { slug: source } : source;
  const uploaded = input.coverImageUrl ?? photoCovers[input.slug];
  if (uploaded) return [uploaded, generated(input.slug, input.category, 1)];
  return [generated(input.slug, input.category, 0), generated(input.slug, input.category, 1), generated(input.slug, input.category, 2)];
}

export function campaignArt(source: ArtSource | string): string {
  return campaignFrames(source)[0]!;
}

export function campaignGround(slug: string): string {
  return coverGround(slug);
}

export function coverName(slug: string) {
  return "brief-" + Array.from(slug, (char) => char.codePointAt(0)!.toString(16)).join("-");
}

/** Stable 0..n-1 pick from a slug, used to give each card one motion style. */
export function slugIndex(slug: string, modulo: number): number {
  let value = 0;
  for (let index = 0; index < slug.length; index += 1) value = (value * 31 + slug.charCodeAt(index)) >>> 0;
  return value % modulo;
}
