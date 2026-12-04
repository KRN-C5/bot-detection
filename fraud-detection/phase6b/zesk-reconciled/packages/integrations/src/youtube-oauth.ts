import { createHash, randomBytes } from "node:crypto";

/**
 * Connecting a creator's YouTube channel with Google OAuth 2.0 (authorization code + PKCE).
 *
 * One read-only scope. Every request goes to a fixed Google host; nothing here takes a URL
 * from a caller. Tokens are returned to the caller, which encrypts them before storing, and
 * are never logged or put in an error message.
 */

export const YOUTUBE_SCOPES = ["https://www.googleapis.com/auth/youtube.readonly"] as const;

const AUTH_ENDPOINT = "https://accounts.google.com/o/oauth2/v2/auth";
const TOKEN_ENDPOINT = "https://oauth2.googleapis.com/token";
const REVOKE_ENDPOINT = "https://oauth2.googleapis.com/revoke";
const API = "https://www.googleapis.com/youtube/v3";

export type OAuthFetch = (
  input: string,
  init?: { method?: string; redirect?: "manual" | "follow" | "error"; signal?: AbortSignal; headers?: Record<string, string>; body?: string },
) => Promise<{ status: number; ok: boolean; json(): Promise<unknown> }>;

export interface YouTubeOAuthConfig {
  clientId: string;
  clientSecret: string;
  redirectUri: string;
}

export type YouTubeFailure =
  /** The grant is gone: revoked by the person, expired, or the code was already used. Reconnect. */
  | "INVALID_GRANT"
  /** The access token was refused. Refresh, then reconnect if that fails too. */
  | "UNAUTHORIZED"
  | "QUOTA"
  | "FORBIDDEN"
  /** The request itself is not one the API supports. Retrying it unchanged cannot help. */
  | "UNSUPPORTED"
  | "UNAVAILABLE";

export class YouTubeError extends Error {
  constructor(
    readonly reason: YouTubeFailure,
    message: string,
  ) {
    super(message);
    this.name = "YouTubeError";
  }
}

export interface YouTubeTokens {
  accessToken: string;
  /** Google sends this on first consent only. Null on a refresh. */
  refreshToken: string | null;
  expiresAt: Date;
  scopes: string[];
}

export interface YouTubeChannel {
  id: string;
  title: string;
  /** "@handle" when the channel has one. */
  handle: string | null;
  avatarUrl: string | null;
  /** Null when the owner hides the count. Never coerced to 0. */
  subscriberCount: bigint | null;
  videoCount: number | null;
  uploadsPlaylistId: string | null;
}

export interface YouTubeVideo {
  id: string;
  channelId: string;
  title: string;
  thumbnailUrl: string | null;
  publishedAt: string | null;
  durationSeconds: number | null;
  privacyStatus: string | null;
  embeddable: boolean | null;
  /** Null = not reported. */
  views: string | null;
  likes: string | null;
  comments: string | null;
}

const CHANNEL_ID = /^UC[A-Za-z0-9_-]{22}$/;
const VIDEO_ID = /^[A-Za-z0-9_-]{6,20}$/;
const PLAYLIST_ID = /^[A-Za-z0-9_-]{10,64}$/;
const PAGE_TOKEN = /^[A-Za-z0-9_-]{1,200}$/;
const IMAGE_HOSTS = /(^|\.)(ggpht\.com|googleusercontent\.com|ytimg\.com)$/;

export const isYouTubeChannelId = (value: string): boolean => CHANNEL_ID.test(value);

const str = (value: unknown, max = 300): string | null => (typeof value === "string" && value.trim() ? value.trim().slice(0, max) : null);
const digits = (value: unknown): string | null => (typeof value === "string" && /^\d{1,18}$/.test(value) ? value : null);
const record = (value: unknown): Record<string, unknown> => (value && typeof value === "object" ? (value as Record<string, unknown>) : {});

function image(value: unknown): string | null {
  if (typeof value !== "string") return null;
  try {
    const url = new URL(value);
    return url.protocol === "https:" && IMAGE_HOSTS.test(url.hostname.toLowerCase()) ? url.href : null;
  } catch {
    return null;
  }
}

function bestThumbnail(thumbnails: unknown): string | null {
  const all = record(thumbnails);
  for (const key of ["medium", "high", "default"]) {
    const found = image(record(all[key])["url"]);
    if (found) return found;
  }
  return null;
}

function isoDuration(value: unknown): number | null {
  if (typeof value !== "string") return null;
  const match = /^P(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$/.exec(value);
  if (!match) return null;
  const [, d, h, m, s] = match;
  return Number(d ?? 0) * 86_400 + Number(h ?? 0) * 3600 + Number(m ?? 0) * 60 + Number(s ?? 0);
}

/* ------------------------------------------------------------------ */
/* Authorization                                                       */
/* ------------------------------------------------------------------ */

export function createPkcePair(): { verifier: string; challenge: string } {
  const verifier = randomBytes(48).toString("base64url");
  return { verifier, challenge: createHash("sha256").update(verifier).digest("base64url") };
}

/**
 * `scopes` beyond the default are asked for incrementally: Google adds them to what the person
 * already granted this app, so one token then covers both.
 */
export function buildYouTubeAuthUrl(config: YouTubeOAuthConfig, input: { state: string; codeChallenge: string; scopes?: readonly string[] }): string {
  const url = new URL(AUTH_ENDPOINT);
  url.search = new URLSearchParams({
    client_id: config.clientId,
    redirect_uri: config.redirectUri,
    response_type: "code",
    scope: (input.scopes ?? YOUTUBE_SCOPES).join(" "),
    state: input.state,
    code_challenge: input.codeChallenge,
    code_challenge_method: "S256",
    // offline + consent: Google returns a refresh token every time, including on a reconnect.
    access_type: "offline",
    prompt: "consent select_account",
    include_granted_scopes: input.scopes ? "true" : "false",
  }).toString();
  return url.href;
}

/** One JSON request to a fixed Google host. Never follows a redirect; never throws anything but YouTubeError. */
export async function googleJson(fetchImpl: OAuthFetch, url: string, init: Parameters<OAuthFetch>[1], timeoutMs: number): Promise<{ status: number; body: Record<string, unknown> }> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetchImpl(url, { ...init, redirect: "error", signal: controller.signal });
    let body: unknown = null;
    try {
      body = await response.json();
    } catch {
      body = null;
    }
    return { status: response.status, body: record(body) };
  } catch {
    throw new YouTubeError("UNAVAILABLE", "Google could not be reached");
  } finally {
    clearTimeout(timer);
  }
}

function tokensFrom(body: Record<string, unknown>): YouTubeTokens {
  const accessToken = str(body["access_token"], 4096);
  const expiresIn = typeof body["expires_in"] === "number" && body["expires_in"] > 0 ? body["expires_in"] : null;
  if (!accessToken || !expiresIn) throw new YouTubeError("UNAVAILABLE", "Google returned an incomplete token response");
  return {
    accessToken,
    refreshToken: str(body["refresh_token"], 4096),
    // A minute early, so a token is never used in its last seconds.
    expiresAt: new Date(Date.now() + Math.max(0, expiresIn - 60) * 1000),
    scopes: (str(body["scope"], 2000) ?? "").split(/\s+/).filter(Boolean),
  };
}

async function tokenRequest(config: YouTubeOAuthConfig, params: Record<string, string>, fetchImpl: OAuthFetch, timeoutMs: number): Promise<YouTubeTokens> {
  const { status, body } = await googleJson(
    fetchImpl,
    TOKEN_ENDPOINT,
    {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded", accept: "application/json" },
      body: new URLSearchParams({ client_id: config.clientId, client_secret: config.clientSecret, ...params }).toString(),
    },
    timeoutMs,
  );
  if (status === 200) return tokensFrom(body);
  const code = str(body["error"], 80) ?? "";
  if (status === 400 && code === "invalid_grant") throw new YouTubeError("INVALID_GRANT", "Google no longer accepts this authorization");
  if (status >= 500) throw new YouTubeError("UNAVAILABLE", `Google token endpoint answered ${status}`);
  // invalid_client, redirect_uri_mismatch and the like: a deployment problem, never the creator's.
  throw new YouTubeError("FORBIDDEN", `Google refused the token request (${code || status})`);
}

export function exchangeYouTubeCode(config: YouTubeOAuthConfig, input: { code: string; codeVerifier: string }, fetchImpl: OAuthFetch, timeoutMs = 8000): Promise<YouTubeTokens> {
  return tokenRequest(config, { grant_type: "authorization_code", code: input.code, code_verifier: input.codeVerifier, redirect_uri: config.redirectUri }, fetchImpl, timeoutMs);
}

export function refreshYouTubeToken(config: YouTubeOAuthConfig, refreshToken: string, fetchImpl: OAuthFetch, timeoutMs = 8000): Promise<YouTubeTokens> {
  return tokenRequest(config, { grant_type: "refresh_token", refresh_token: refreshToken }, fetchImpl, timeoutMs);
}

/** Best effort: tells Google to forget the grant. Returns whether Google confirmed. */
export async function revokeYouTubeToken(token: string, fetchImpl: OAuthFetch, timeoutMs = 5000): Promise<boolean> {
  try {
    const { status } = await googleJson(
      fetchImpl,
      REVOKE_ENDPOINT,
      { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ token }).toString() },
      timeoutMs,
    );
    return status === 200;
  } catch {
    return false;
  }
}

/* ------------------------------------------------------------------ */
/* Data API, as the channel owner                                      */
/* ------------------------------------------------------------------ */

async function apiGet(accessToken: string, path: string, params: Record<string, string>, fetchImpl: OAuthFetch, timeoutMs: number): Promise<Record<string, unknown>> {
  const { status, body } = await googleJson(
    fetchImpl,
    `${API}/${path}?${new URLSearchParams(params).toString()}`,
    { method: "GET", headers: { authorization: `Bearer ${accessToken}`, accept: "application/json" } },
    timeoutMs,
  );
  if (status === 200) return body;
  if (status === 401) throw new YouTubeError("UNAUTHORIZED", "YouTube refused the access token");
  if (status === 403 || status === 429) {
    const reason = JSON.stringify(body["error"] ?? "");
    if (status === 429 || /quota|rateLimit/i.test(reason)) throw new YouTubeError("QUOTA", "YouTube Data API quota reached");
    throw new YouTubeError("FORBIDDEN", "YouTube did not allow this request");
  }
  throw new YouTubeError("UNAVAILABLE", `YouTube Data API answered ${status}`);
}

/** The channels of the Google account (or brand account) the person chose on the consent screen. */
export async function fetchOwnChannels(accessToken: string, fetchImpl: OAuthFetch, timeoutMs = 8000): Promise<YouTubeChannel[]> {
  const body = await apiGet(accessToken, "channels", { part: "id,snippet,statistics,contentDetails", mine: "true", maxResults: "50" }, fetchImpl, timeoutMs);
  const items = Array.isArray(body["items"]) ? body["items"] : [];
  const channels: YouTubeChannel[] = [];
  for (const raw of items) {
    const item = record(raw);
    const id = str(item["id"], 40);
    const snippet = record(item["snippet"]);
    const statistics = record(item["statistics"]);
    const title = str(snippet["title"], 120);
    if (!id || !CHANNEL_ID.test(id) || !title) continue;
    const customUrl = str(snippet["customUrl"], 60);
    const uploads = str(record(record(item["contentDetails"])["relatedPlaylists"])["uploads"], 64);
    const subscribers = statistics["hiddenSubscriberCount"] === true ? null : digits(statistics["subscriberCount"]);
    const videos = digits(statistics["videoCount"]);
    channels.push({
      id,
      title,
      handle: customUrl && /^@[\w.-]{2,40}$/.test(customUrl) ? customUrl : null,
      avatarUrl: bestThumbnail(snippet["thumbnails"]),
      subscriberCount: subscribers === null ? null : BigInt(subscribers),
      videoCount: videos === null ? null : Number(videos),
      uploadsPlaylistId: uploads && PLAYLIST_ID.test(uploads) ? uploads : null,
    });
  }
  return channels;
}

function videoFrom(raw: unknown): YouTubeVideo | null {
  const item = record(raw);
  const id = str(item["id"], 20);
  const snippet = record(item["snippet"]);
  const channelId = str(snippet["channelId"], 40);
  if (!id || !VIDEO_ID.test(id) || !channelId) return null;
  const statistics = record(item["statistics"]);
  const status = record(item["status"]);
  return {
    id,
    channelId,
    title: str(snippet["title"], 200) ?? "Untitled video",
    thumbnailUrl: bestThumbnail(snippet["thumbnails"]),
    publishedAt: str(snippet["publishedAt"], 40),
    durationSeconds: isoDuration(record(item["contentDetails"])["duration"]),
    privacyStatus: str(status["privacyStatus"], 20),
    embeddable: typeof status["embeddable"] === "boolean" ? status["embeddable"] : null,
    views: digits(statistics["viewCount"]),
    likes: digits(statistics["likeCount"]),
    comments: digits(statistics["commentCount"]),
  };
}

/** Videos by id, read with the owner's token. Ids that do not exist are simply absent. */
export async function fetchVideos(accessToken: string, videoIds: string[], fetchImpl: OAuthFetch, timeoutMs = 8000): Promise<YouTubeVideo[]> {
  const ids = [...new Set(videoIds.filter((id) => VIDEO_ID.test(id)))].slice(0, 50);
  if (ids.length === 0) return [];
  const body = await apiGet(accessToken, "videos", { part: "snippet,statistics,contentDetails,status", id: ids.join(","), maxResults: "50" }, fetchImpl, timeoutMs);
  const found = (Array.isArray(body["items"]) ? body["items"] : []).map(videoFrom).filter((video): video is YouTubeVideo => video !== null);
  const order = new Map(ids.map((id, index) => [id, index]));
  return found.sort((a, b) => (order.get(a.id) ?? 0) - (order.get(b.id) ?? 0));
}

/** One page of a channel's uploads, newest first. */
export async function listUploads(
  accessToken: string,
  input: { uploadsPlaylistId: string; pageToken?: string | undefined; pageSize?: number },
  fetchImpl: OAuthFetch,
  timeoutMs = 8000,
): Promise<{ videos: YouTubeVideo[]; nextPageToken: string | null }> {
  if (!PLAYLIST_ID.test(input.uploadsPlaylistId)) return { videos: [], nextPageToken: null };
  const params: Record<string, string> = { part: "contentDetails", playlistId: input.uploadsPlaylistId, maxResults: String(Math.min(Math.max(input.pageSize ?? 12, 1), 50)) };
  if (input.pageToken && PAGE_TOKEN.test(input.pageToken)) params["pageToken"] = input.pageToken;
  let body: Record<string, unknown>;
  try {
    body = await apiGet(accessToken, "playlistItems", params, fetchImpl, timeoutMs);
  } catch (error) {
    // A channel with no uploads has no uploads playlist to read.
    if (error instanceof YouTubeError && error.reason === "UNAVAILABLE" && /answered 404/.test(error.message)) return { videos: [], nextPageToken: null };
    throw error;
  }
  const ids = (Array.isArray(body["items"]) ? body["items"] : [])
    .map((raw) => str(record(record(raw)["contentDetails"])["videoId"], 20))
    .filter((id): id is string => id !== null);
  const next = str(body["nextPageToken"], 200);
  return { videos: await fetchVideos(accessToken, ids, fetchImpl, timeoutMs), nextPageToken: next && PAGE_TOKEN.test(next) ? next : null };
}
