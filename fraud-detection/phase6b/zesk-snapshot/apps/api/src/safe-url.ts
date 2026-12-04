import { isIP } from "node:net";

/**
 * Validation for links a brand attaches to a campaign. These are shown to creators and
 * opened in their browser, never fetched by the server, so the job here is to refuse
 * anything that is not a plain public https link.
 */
export type ResourceKind = "DRIVE" | "NOTION" | "DROPBOX" | "BRAND_ASSETS" | "VIDEO" | "GUIDELINES" | "BRIEF" | "LOGO" | "LINK";

export const RESOURCE_KINDS: readonly ResourceKind[] = ["DRIVE", "NOTION", "DROPBOX", "BRAND_ASSETS", "VIDEO", "GUIDELINES", "BRIEF", "LOGO", "LINK"];

const PRIVATE_HOST = /^(localhost|.*\.local|.*\.internal|.*\.localhost)$/i;

function isPrivateIp(host: string): boolean {
  const version = isIP(host);
  if (version === 4) {
    const [a = 0, b = 0] = host.split(".").map(Number);
    return a === 10 || a === 127 || a === 0 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || a >= 224;
  }
  return version === 6;
}

export type SafeUrlResult = { ok: true; url: string; host: string } | { ok: false; message: string };

export function validateResourceUrl(input: string): SafeUrlResult {
  let url: URL;
  try {
    url = new URL(input.trim());
  } catch {
    return { ok: false, message: "Enter a full link, starting with https://" };
  }
  if (url.protocol !== "https:") return { ok: false, message: "Only https links are allowed." };
  if (url.username || url.password) return { ok: false, message: "Links cannot contain a username or password." };
  const host = url.hostname.replace(/^\[|\]$/g, "").toLowerCase();
  if (!host.includes(".") || PRIVATE_HOST.test(host) || isPrivateIp(host)) {
    return { ok: false, message: "This link does not point to a public website." };
  }
  if (url.port && url.port !== "443") return { ok: false, message: "Links cannot use a custom port." };
  if (url.href.length > 600) return { ok: false, message: "This link is too long." };
  return { ok: true, url: url.href, host };
}

const HOST_KIND: Array<[RegExp, ResourceKind]> = [
  [/(^|\.)drive\.google\.com$|(^|\.)docs\.google\.com$/, "DRIVE"],
  [/(^|\.)notion\.(so|site)$/, "NOTION"],
  [/(^|\.)dropbox\.com$/, "DROPBOX"],
  [/(^|\.)(youtube\.com|youtu\.be|vimeo\.com)$/, "VIDEO"],
];

/** Suggests a type from the host, so pasting a Drive link picks Drive without asking. */
export function inferResourceKind(host: string): ResourceKind {
  for (const [pattern, kind] of HOST_KIND) if (pattern.test(host)) return kind;
  return "LINK";
}
