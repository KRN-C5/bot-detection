import { DomainError } from "@clipx/contracts";

export type SupportedPlatform = "YOUTUBE" | "INSTAGRAM" | "TIKTOK" | "X" | "FACEBOOK";

export interface ResolvedContent {
  platform: SupportedPlatform;
  canonicalUrl: string;
  externalContentId: string;
}

function safeUrl(raw: string): URL {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new DomainError("INVALID_CONTENT_URL", "That link is not a valid URL");
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") {
    throw new DomainError("INVALID_CONTENT_URL", "Only http and https links are accepted");
  }
  return url;
}

export function resolveContentUrl(raw: string): ResolvedContent {
  const url = safeUrl(raw);
  const host = url.hostname.toLowerCase().replace(/^www\./, "").replace(/^m\./, "");

  if (host === "youtu.be") {
    const id = url.pathname.split("/").filter(Boolean)[0];
    if (!id) throw new DomainError("INVALID_CONTENT_URL", "YouTube link has no video id");
    return {
      platform: "YOUTUBE",
      canonicalUrl: `https://www.youtube.com/watch?v=${id}`,
      externalContentId: id,
    };
  }

  if (host === "youtube.com") {
    if (url.pathname === "/watch") {
      const id = url.searchParams.get("v");
      if (!id) throw new DomainError("INVALID_CONTENT_URL", "YouTube link has no video id");
      return {
        platform: "YOUTUBE",
        canonicalUrl: `https://www.youtube.com/watch?v=${id}`,
        externalContentId: id,
      };
    }
    const parts = url.pathname.split("/").filter(Boolean);
    if ((parts[0] === "shorts" || parts[0] === "live" || parts[0] === "embed") && parts[1]) {
      return {
        platform: "YOUTUBE",
        canonicalUrl: `https://www.youtube.com/watch?v=${parts[1]}`,
        externalContentId: parts[1],
      };
    }
    throw new DomainError("INVALID_CONTENT_URL", "Use a YouTube video, Shorts, or live link");
  }

  if (host === "instagram.com") {
    const parts = url.pathname.split("/").filter(Boolean);
    if ((parts[0] === "reel" || parts[0] === "p" || parts[0] === "tv") && parts[1]) {
      return {
        platform: "INSTAGRAM",
        canonicalUrl: `https://www.instagram.com/${parts[0]}/${parts[1]}/`,
        externalContentId: parts[1],
      };
    }
    throw new DomainError("INVALID_CONTENT_URL", "Use an Instagram reel or post link");
  }

  if (host === "tiktok.com") {
    const parts = url.pathname.split("/").filter(Boolean);
    const videoIndex = parts.indexOf("video");
    const id = videoIndex >= 0 ? parts[videoIndex + 1] : undefined;
    if (!id) throw new DomainError("INVALID_CONTENT_URL", "TikTok link has no video id");
    return {
      platform: "TIKTOK",
      canonicalUrl: `https://www.tiktok.com/@${parts[0]?.replace("@", "") ?? "user"}/video/${id}`,
      externalContentId: id,
    };
  }

  if (host === "x.com" || host === "twitter.com") {
    const parts = url.pathname.split("/").filter(Boolean);
    const statusIndex = parts.indexOf("status");
    const id = statusIndex >= 0 ? parts[statusIndex + 1] : undefined;
    if (!id) throw new DomainError("INVALID_CONTENT_URL", "X link has no post id");
    return {
      platform: "X",
      canonicalUrl: `https://x.com/${parts[0] ?? "i"}/status/${id}`,
      externalContentId: id,
    };
  }

  if (host === "facebook.com" || host === "fb.watch") {
    const parts = url.pathname.split("/").filter(Boolean);
    const id = parts.at(-1);
    if (!id) throw new DomainError("INVALID_CONTENT_URL", "Facebook link has no video id");
    return {
      platform: "FACEBOOK",
      canonicalUrl: `https://www.facebook.com${url.pathname}`,
      externalContentId: id,
    };
  }

  throw new DomainError("UNSUPPORTED_PLATFORM", "CLIPX does not accept links from this platform yet");
}

export function platformLabel(platform: string): string {
  return platform.charAt(0) + platform.slice(1).toLowerCase();
}
