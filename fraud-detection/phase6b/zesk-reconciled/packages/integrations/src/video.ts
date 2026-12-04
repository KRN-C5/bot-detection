import { DomainError } from "@clipx/contracts";
import { resolveContentUrl, type ResolvedContent, type SupportedPlatform } from "./content.js";

/**
 * Playback and metadata for submitted posts, through each platform's official public
 * mechanisms only: the embed player a platform publishes, and its oEmbed / Data API
 * endpoints. Nothing here downloads, proxies or re-hosts video.
 *
 * Every outbound request goes to a fixed, allow-listed host. A creator's URL is parsed
 * into an id first and the request is rebuilt from that id, so a submitted link can never
 * steer the server to another address.
 */

export type FetchLike = (input: string, init?: { method?: string; redirect?: "manual" | "follow" | "error"; signal?: AbortSignal; headers?: Record<string, string> }) => Promise<{
  status: number;
  ok: boolean;
  headers: { get(name: string): string | null };
  json(): Promise<unknown>;
}>;

/* ------------------------------------------------------------------ */
/* Short links                                                         */
/* ------------------------------------------------------------------ */

const SHORT_HOSTS = new Set(["vm.tiktok.com", "vt.tiktok.com", "fb.watch"]);
/** Where a short link is allowed to land. Anything else is refused. */
const REDIRECT_HOSTS = new Set(["tiktok.com", "www.tiktok.com", "m.tiktok.com", "facebook.com", "www.facebook.com", "m.facebook.com", "vm.tiktok.com", "vt.tiktok.com"]);
const MAX_HOPS = 3;

export function isShortLink(raw: string): boolean {
  try {
    return SHORT_HOSTS.has(new URL(raw).hostname.toLowerCase());
  } catch {
    return false;
  }
}

/**
 * Follows a platform's own share link to the post it points at. Redirects are walked by
 * hand: each hop must be https, on the allow-list, and there are at most three.
 */
export async function expandShortLink(raw: string, fetchImpl: FetchLike, timeoutMs = 4000): Promise<string> {
  let current = new URL(raw);
  if (current.protocol !== "https:") current = new URL(`https://${current.host}${current.pathname}${current.search}`);
  for (let hop = 0; hop < MAX_HOPS; hop += 1) {
    if (!SHORT_HOSTS.has(current.hostname.toLowerCase())) return current.href;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    let location: string | null;
    try {
      const response = await fetchImpl(current.href, { method: "GET", redirect: "manual", signal: controller.signal });
      location = response.status >= 300 && response.status < 400 ? response.headers.get("location") : null;
    } catch {
      throw new DomainError("INVALID_CONTENT_URL", "That share link could not be opened. Paste the full link to the post instead.");
    } finally {
      clearTimeout(timer);
    }
    if (!location) throw new DomainError("INVALID_CONTENT_URL", "That share link does not lead to a post. Paste the full link instead.");
    const next = new URL(location, current);
    if (next.protocol !== "https:" || !REDIRECT_HOSTS.has(next.hostname.toLowerCase())) {
      throw new DomainError("INVALID_CONTENT_URL", "That share link leads somewhere we do not accept.");
    }
    current = next;
  }
  if (SHORT_HOSTS.has(current.hostname.toLowerCase())) {
    throw new DomainError("INVALID_CONTENT_URL", "That share link redirects too many times. Paste the full link instead.");
  }
  return current.href;
}

/** Resolves any accepted link, expanding a share link first. */
export async function resolveSubmittedUrl(raw: string, fetchImpl: FetchLike): Promise<ResolvedContent> {
  const trimmed = raw.trim();
  return resolveContentUrl(isShortLink(trimmed) ? await expandShortLink(trimmed, fetchImpl) : trimmed);
}

/* ------------------------------------------------------------------ */
/* Embeds                                                              */
/* ------------------------------------------------------------------ */

export interface EmbedConfig {
  provider: "youtube" | "tiktok" | "instagram" | "facebook";
  /** Built by the server from a validated id. The browser never receives creator-supplied HTML. */
  src: string;
  allow: string;
  /** The player accepts pause / rate commands by postMessage. */
  commands: "youtube" | "tiktok" | null;
  speedControl: boolean;
}

const YOUTUBE_ID = /^[A-Za-z0-9_-]{6,20}$/;
const TIKTOK_ID = /^\d{6,25}$/;
const INSTAGRAM_CODE = /^[A-Za-z0-9_-]{5,40}$/;

/** The origins an embed may load from. The web app's `frame-src` policy is built from this list. */
export const EMBED_ORIGINS = ["https://www.youtube-nocookie.com", "https://www.tiktok.com", "https://www.instagram.com", "https://www.facebook.com"] as const;

export function buildEmbed(platform: string, externalId: string, canonicalUrl: string): EmbedConfig | null {
  if (platform === "YOUTUBE" && YOUTUBE_ID.test(externalId)) {
    return {
      provider: "youtube",
      src: `https://www.youtube-nocookie.com/embed/${externalId}?autoplay=1&playsinline=1&rel=0&enablejsapi=1`,
      allow: "autoplay; encrypted-media; picture-in-picture; fullscreen",
      commands: "youtube",
      speedControl: true,
    };
  }
  if (platform === "TIKTOK" && TIKTOK_ID.test(externalId)) {
    return {
      provider: "tiktok",
      src: `https://www.tiktok.com/player/v1/${externalId}?autoplay=1&rel=0&description=0&music_info=0`,
      allow: "autoplay; encrypted-media; fullscreen",
      commands: "tiktok",
      speedControl: false,
    };
  }
  if (platform === "INSTAGRAM" && INSTAGRAM_CODE.test(externalId)) {
    const kind = /instagram\.com\/(reel|p|tv)\//.exec(canonicalUrl)?.[1] ?? "reel";
    return {
      provider: "instagram",
      src: `https://www.instagram.com/${kind}/${externalId}/embed/`,
      allow: "autoplay; encrypted-media; fullscreen",
      commands: null,
      speedControl: false,
    };
  }
  if (platform === "FACEBOOK" && /^https:\/\/www\.facebook\.com\//.test(canonicalUrl)) {
    return {
      provider: "facebook",
      src: `https://www.facebook.com/plugins/video.php?href=${encodeURIComponent(canonicalUrl)}&show_text=false`,
      allow: "autoplay; encrypted-media; picture-in-picture; fullscreen",
      commands: null,
      speedControl: false,
    };
  }
  return null;
}

/* ------------------------------------------------------------------ */
/* Capability registry                                                 */
/* ------------------------------------------------------------------ */

export type CapabilityKey = "playback" | "metadata" | "publicStats" | "engagement" | "analytics" | "history" | "ownership" | "refresh";
/**
 * ACTIVE              works in this deployment now
 * NEEDS_CREDENTIALS   official route exists; the deployment has no key or app for it
 * NEEDS_ACCOUNT       official route exists; each creator must connect their account
 * UNSUPPORTED         the platform publishes no route we may use
 */
export type CapabilityStatus = "ACTIVE" | "NEEDS_CREDENTIALS" | "NEEDS_ACCOUNT" | "UNSUPPORTED";

export interface Capability {
  status: CapabilityStatus;
  via: string;
  requires?: string;
}

export interface IntegrationConfig {
  youtubeApiKey: string;
  youtubeStatsEnabled: boolean;
  youtubeOAuthConfigured: boolean;
  instagramConfigured: boolean;
  /** Optional so fixtures written before the flag existed still describe a safe configuration. */
  providerAutoVerify?: boolean;
}

export function integrationConfigFromEnv(env: Record<string, string | undefined>): IntegrationConfig {
  const on = (value: string | undefined) => value === "1" || value?.toLowerCase() === "true";
  return {
    providerAutoVerify: on(env["FEATURE_PROVIDER_AUTO_VERIFY"]),
    youtubeApiKey: env["YOUTUBE_API_KEY"] ?? "",
    youtubeStatsEnabled: on(env["FEATURE_YOUTUBE"]) && Boolean(env["YOUTUBE_API_KEY"]),
    youtubeOAuthConfigured: Boolean(env["YOUTUBE_CLIENT_ID"] && env["YOUTUBE_CLIENT_SECRET"] && env["YOUTUBE_REDIRECT_URI"]),
    instagramConfigured: on(env["FEATURE_INSTAGRAM"]) && Boolean(env["INSTAGRAM_CLIENT_ID"] && env["INSTAGRAM_CLIENT_SECRET"]),
  };
}

const unsupported = (via: string): Capability => ({ status: "UNSUPPORTED", via });

export function platformCapabilities(config: IntegrationConfig): Record<SupportedPlatform, Record<CapabilityKey, Capability>> {
  const ytStats: Capability = config.youtubeStatsEnabled
    ? { status: "ACTIVE", via: "YouTube Data API v3" }
    : { status: "NEEDS_CREDENTIALS", via: "YouTube Data API v3", requires: "YOUTUBE_API_KEY and FEATURE_YOUTUBE=1" };
  const ytOwner: Capability = { status: "NEEDS_ACCOUNT", via: "Google OAuth (youtube.readonly)", requires: config.youtubeOAuthConfigured ? "Creator connects their channel" : "YOUTUBE_CLIENT_ID, YOUTUBE_CLIENT_SECRET, YOUTUBE_REDIRECT_URI" };
  const metaApp = "A Meta app with Instagram Graph API access";
  const tiktokApp = "A TikTok developer app approved for the Display API";
  return {
    YOUTUBE: {
      playback: { status: "ACTIVE", via: "YouTube IFrame Player" },
      metadata: { status: "ACTIVE", via: "YouTube oEmbed" },
      publicStats: ytStats,
      engagement: ytStats,
      analytics: { status: "NEEDS_ACCOUNT", via: "YouTube Analytics API", requires: ytOwner.requires ?? "" },
      history: { status: config.youtubeStatsEnabled ? "ACTIVE" : "NEEDS_CREDENTIALS", via: "Zesk snapshots of each sync", ...(config.youtubeStatsEnabled ? {} : { requires: "A stats source to snapshot" }) },
      ownership: ytOwner,
      refresh: { status: "ACTIVE", via: "Worker sync job" },
    },
    TIKTOK: {
      playback: { status: "ACTIVE", via: "TikTok Embed Player" },
      metadata: { status: "ACTIVE", via: "TikTok oEmbed" },
      publicStats: { status: "NEEDS_CREDENTIALS", via: "TikTok Display API", requires: tiktokApp },
      engagement: { status: "NEEDS_CREDENTIALS", via: "TikTok Display API", requires: tiktokApp },
      analytics: unsupported("No public analytics API for third parties"),
      history: { status: "NEEDS_CREDENTIALS", via: "Zesk snapshots of each sync", requires: "A stats source to snapshot" },
      ownership: { status: "NEEDS_CREDENTIALS", via: "TikTok Login Kit", requires: tiktokApp },
      refresh: { status: "ACTIVE", via: "Worker sync job" },
    },
    INSTAGRAM: {
      playback: { status: "ACTIVE", via: "Instagram embed" },
      metadata: { status: "NEEDS_CREDENTIALS", via: "Instagram oEmbed (Meta app token)", requires: metaApp },
      publicStats: { status: "NEEDS_ACCOUNT", via: "Instagram Graph API", requires: `${metaApp}; creator connects a professional account` },
      engagement: { status: "NEEDS_ACCOUNT", via: "Instagram Insights", requires: `${metaApp}; creator connects a professional account` },
      analytics: { status: "NEEDS_ACCOUNT", via: "Instagram Insights", requires: `${metaApp}; creator connects a professional account` },
      history: { status: "NEEDS_CREDENTIALS", via: "Zesk snapshots of each sync", requires: "A stats source to snapshot" },
      ownership: { status: "NEEDS_ACCOUNT", via: "Instagram Login", requires: metaApp },
      refresh: { status: "NEEDS_CREDENTIALS", via: "Worker sync job", requires: metaApp },
    },
    FACEBOOK: {
      playback: { status: "ACTIVE", via: "Facebook video plugin" },
      metadata: { status: "NEEDS_CREDENTIALS", via: "Facebook oEmbed (Meta app token)", requires: metaApp },
      publicStats: { status: "NEEDS_ACCOUNT", via: "Facebook Graph API", requires: metaApp },
      engagement: { status: "NEEDS_ACCOUNT", via: "Facebook Graph API", requires: metaApp },
      analytics: { status: "NEEDS_ACCOUNT", via: "Page Insights", requires: metaApp },
      history: { status: "NEEDS_CREDENTIALS", via: "Zesk snapshots of each sync", requires: "A stats source to snapshot" },
      ownership: { status: "NEEDS_ACCOUNT", via: "Facebook Login", requires: metaApp },
      refresh: { status: "NEEDS_CREDENTIALS", via: "Worker sync job", requires: metaApp },
    },
    X: {
      playback: unsupported("No iframe player; posts open on X"),
      metadata: unsupported("X API (paid tier)"),
      publicStats: unsupported("X API (paid tier)"),
      engagement: unsupported("X API (paid tier)"),
      analytics: unsupported("X API (paid tier)"),
      history: unsupported("X API (paid tier)"),
      ownership: unsupported("X API (paid tier)"),
      refresh: unsupported("X API (paid tier)"),
    },
  };
}

/* ------------------------------------------------------------------ */
/* Adapters                                                            */
/* ------------------------------------------------------------------ */

export interface VideoRef {
  platform: SupportedPlatform;
  externalId: string;
  canonicalUrl: string;
}

export interface VideoMetadata {
  availability: "AVAILABLE" | "UNAVAILABLE";
  embeddable: boolean | null;
  title: string | null;
  authorName: string | null;
  authorUrl: string | null;
  thumbnailUrl: string | null;
  width: number | null;
  height: number | null;
  source: string;
}

export interface VideoStats {
  /** null = the platform did not report it (hidden or not offered). Never coerced to 0. */
  views: bigint | null;
  likes: bigint | null;
  comments: bigint | null;
  durationSeconds: number | null;
  publishedAt: Date | null;
  embeddable: boolean | null;
  /** The channel the platform reports the video on, when it says. Used to check ownership, never taken from a URL. */
  channelId?: string | null;
  source: string;
}

/** The platform asked us to slow down. The job is retried after `retryAfterSeconds`. */
export class RateLimitedError extends Error {
  constructor(
    readonly retryAfterSeconds: number,
    message = "Rate limited by the platform",
  ) {
    super(message);
    this.name = "RateLimitedError";
  }
}

/** A failure worth retrying: timeouts, 5xx, network errors. */
export class TransientPlatformError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "TransientPlatformError";
  }
}

export interface PlatformAdapter {
  platform: SupportedPlatform;
  fetchMetadata?: (ref: VideoRef) => Promise<VideoMetadata>;
  fetchStats?: (ref: VideoRef) => Promise<VideoStats | null>;
}

const THUMBNAIL_HOSTS = /(^|\.)(ytimg\.com|tiktokcdn\.com|tiktokcdn-us\.com|tiktokcdn-eu\.com|tiktokv\.com)$/;

function safeThumbnail(value: unknown): string | null {
  if (typeof value !== "string") return null;
  try {
    const url = new URL(value);
    return url.protocol === "https:" && THUMBNAIL_HOSTS.test(url.hostname.toLowerCase()) ? url.href : null;
  } catch {
    return null;
  }
}

const text = (value: unknown, max = 300): string | null => (typeof value === "string" && value.trim() ? value.trim().slice(0, max) : null);
const int = (value: unknown): number | null => (typeof value === "number" && Number.isFinite(value) ? Math.round(value) : null);

async function getJson(fetchImpl: FetchLike, url: string, timeoutMs: number): Promise<{ status: number; body: unknown; retryAfter: number | null }> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetchImpl(url, { method: "GET", redirect: "manual", signal: controller.signal, headers: { accept: "application/json" } });
    let body: unknown = null;
    try {
      body = await response.json();
    } catch {
      body = null;
    }
    const retry = Number(response.headers.get("retry-after"));
    return { status: response.status, body, retryAfter: Number.isFinite(retry) && retry > 0 ? retry : null };
  } catch (error) {
    throw new TransientPlatformError(error instanceof Error && error.name === "AbortError" ? "The platform did not answer in time" : "The platform could not be reached");
  } finally {
    clearTimeout(timer);
  }
}

function oembedResult(body: unknown, source: string): VideoMetadata {
  const record = (body ?? {}) as Record<string, unknown>;
  return {
    availability: "AVAILABLE",
    embeddable: true,
    title: text(record["title"]),
    authorName: text(record["author_name"], 120),
    authorUrl: text(record["author_url"], 300),
    thumbnailUrl: safeThumbnail(record["thumbnail_url"]),
    width: int(record["width"]),
    height: int(record["height"]),
    source,
  };
}

const UNAVAILABLE = (source: string, embeddable: boolean | null = null): VideoMetadata => ({
  availability: embeddable === false ? "AVAILABLE" : "UNAVAILABLE",
  embeddable,
  title: null,
  authorName: null,
  authorUrl: null,
  thumbnailUrl: null,
  width: null,
  height: null,
  source,
});

/** ISO 8601 duration (PT1M5S) to seconds. */
export function parseIsoDuration(value: unknown): number | null {
  if (typeof value !== "string") return null;
  const match = /^P(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$/.exec(value);
  if (!match) return null;
  const [, d, h, m, s] = match;
  return Number(d ?? 0) * 86_400 + Number(h ?? 0) * 3600 + Number(m ?? 0) * 60 + Number(s ?? 0);
}

const count = (value: unknown): bigint | null => (typeof value === "string" && /^\d{1,18}$/.test(value) ? BigInt(value) : null);

export function createAdapters(config: IntegrationConfig, fetchImpl: FetchLike, timeoutMs = 5000): Record<SupportedPlatform, PlatformAdapter> {
  const youtube: PlatformAdapter = {
    platform: "YOUTUBE",
    async fetchMetadata(ref) {
      if (!YOUTUBE_ID.test(ref.externalId)) return UNAVAILABLE("youtube_oembed");
      // Asked as a Shorts link so the reply carries the post's real orientation.
      const target = encodeURIComponent(`https://www.youtube.com/shorts/${ref.externalId}`);
      const { status, body, retryAfter } = await getJson(fetchImpl, `https://www.youtube.com/oembed?format=json&url=${target}`, timeoutMs);
      if (status === 200) return oembedResult(body, "youtube_oembed");
      // 401: the owner turned embedding off. The post exists; it just cannot be played here.
      if (status === 401) return UNAVAILABLE("youtube_oembed", false);
      if (status === 400 || status === 403 || status === 404) return UNAVAILABLE("youtube_oembed");
      if (status === 429) throw new RateLimitedError(retryAfter ?? 900);
      throw new TransientPlatformError(`YouTube oEmbed answered ${status}`);
    },
    ...(config.youtubeStatsEnabled
      ? {
          async fetchStats(ref: VideoRef) {
            if (!YOUTUBE_ID.test(ref.externalId)) return null;
            const url = `https://www.googleapis.com/youtube/v3/videos?part=statistics,contentDetails,snippet,status&id=${ref.externalId}&key=${encodeURIComponent(config.youtubeApiKey)}`;
            const { status, body, retryAfter } = await getJson(fetchImpl, url, timeoutMs);
            if (status === 403 || status === 429) {
              const reason = JSON.stringify((body as { error?: unknown } | null)?.error ?? "");
              if (status === 429 || /quota|rateLimit/i.test(reason)) throw new RateLimitedError(retryAfter ?? 3600, "YouTube Data API quota reached");
              throw new TransientPlatformError("YouTube Data API refused the key");
            }
            if (status !== 200) throw new TransientPlatformError(`YouTube Data API answered ${status}`);
            const item = ((body as { items?: unknown[] } | null)?.items ?? [])[0] as
              | { statistics?: Record<string, unknown>; contentDetails?: Record<string, unknown>; snippet?: Record<string, unknown>; status?: Record<string, unknown> }
              | undefined;
            if (!item) return null;
            const published = typeof item.snippet?.["publishedAt"] === "string" ? new Date(item.snippet["publishedAt"]) : null;
            return {
              views: count(item.statistics?.["viewCount"]),
              likes: count(item.statistics?.["likeCount"]),
              comments: count(item.statistics?.["commentCount"]),
              durationSeconds: parseIsoDuration(item.contentDetails?.["duration"]),
              publishedAt: published && !Number.isNaN(published.getTime()) ? published : null,
              embeddable: typeof item.status?.["embeddable"] === "boolean" ? (item.status["embeddable"] as boolean) : null,
              channelId: typeof item.snippet?.["channelId"] === "string" ? (item.snippet["channelId"] as string) : null,
              source: "youtube_data_api",
            };
          },
        }
      : {}),
  };

  const tiktok: PlatformAdapter = {
    platform: "TIKTOK",
    async fetchMetadata(ref) {
      if (!TIKTOK_ID.test(ref.externalId)) return UNAVAILABLE("tiktok_oembed");
      const { status, body, retryAfter } = await getJson(fetchImpl, `https://www.tiktok.com/oembed?url=${encodeURIComponent(ref.canonicalUrl)}`, timeoutMs);
      if (status === 200 && body && typeof body === "object" && "html" in body) return oembedResult(body, "tiktok_oembed");
      if (status === 200 || status === 400 || status === 404) return UNAVAILABLE("tiktok_oembed");
      if (status === 429) throw new RateLimitedError(retryAfter ?? 900);
      throw new TransientPlatformError(`TikTok oEmbed answered ${status}`);
    },
  };

  return { YOUTUBE: youtube, TIKTOK: tiktok, INSTAGRAM: { platform: "INSTAGRAM" }, FACEBOOK: { platform: "FACEBOOK" }, X: { platform: "X" } };
}
