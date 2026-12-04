import { z } from "zod";

/** Languages a creator can list on their profile. Display names, stored as-is. */
export const CREATOR_LANGUAGES = [
  "English",
  "Hindi",
  "Bengali",
  "Marathi",
  "Telugu",
  "Tamil",
  "Gujarati",
  "Kannada",
  "Malayalam",
  "Punjabi",
  "Odia",
  "Urdu",
] as const;

const avatarUrl = z
  .string()
  .trim()
  .max(500, "Use a shorter image link.")
  .url("Use a full image link that starts with https://.")
  .refine((value) => value.startsWith("https://"), "Use an https:// image link.");

/** PATCH /me/profile. Every field is optional; send only what changed. */
export const profileEditSchema = z
  .object({
    displayName: z.string().trim().min(2, "Use at least 2 characters.").max(60, "Keep it under 60 characters.").optional(),
    avatarUrl: avatarUrl.nullable().optional(),
    bio: z.string().trim().max(280, "Keep your bio under 280 characters.").nullable().optional(),
    languages: z
      .array(z.enum(CREATOR_LANGUAGES))
      .min(1, "Choose at least one language.")
      .max(6, "Choose up to 6 languages.")
      .optional(),
  })
  .strict();

export type ProfileEditInput = z.input<typeof profileEditSchema>;

export interface CreatorProfileView {
  email: string;
  displayName: string;
  avatarUrl: string | null;
  username: string | null;
  bio: string | null;
  languages: string[];
  isCreator: boolean;
}

export type SocialAccountState = "connected" | "disconnected" | "error";

export interface SocialAccountView {
  id: string;
  platform: string;
  handle: string;
  displayName: string | null;
  avatarUrl: string | null;
  state: SocialAccountState;
  ownershipVerifiedAt: string | null;
  lastSyncedAt: string | null;
  /** A count as text. Null when the platform did not report it (hidden or never read). */
  subscriberCount: string | null;
  videoCount: number | null;
  channelUrl: string | null;
  /** Connected through the platform's own sign-in, so it can be refreshed, browsed and disconnected here. */
  managed: boolean;
  /** The owner also granted read-only YouTube Analytics. A separate permission from connecting. */
  analyticsAuthorized: boolean;
  /** When the worker last stored YouTube Analytics reports. Null = never. */
  analyticsSyncedAt: string | null;
}

/** Whole numbers as text, exactly as YouTube Analytics returned them. Null = not returned; never zero by default. */
export interface AuthorizedAnalyticsValues {
  views: string | null;
  engagedViews: string | null;
  /** Minutes. */
  estimatedMinutesWatched: string | null;
  /** Seconds. */
  averageViewDuration: string | null;
  likes: string | null;
  comments: string | null;
  shares: string | null;
}
export interface AuthorizedAnalyticsReport {
  /** Null for the whole channel. */
  videoId: string | null;
  startDate: string;
  endDate: string;
  /** Last day YouTube had finished processing. Null when it returned no days. */
  dataThrough: string | null;
  fetchedAt: string;
  totals: AuthorizedAnalyticsValues | null;
  daily: Array<AuthorizedAnalyticsValues & { day: string }>;
}
export interface AuthorizedAnalyticsResponse {
  /** Always this: numbers the channel owner authorized, from the YouTube Analytics API. Not public statistics, not verified views. */
  source: "YOUTUBE_ANALYTICS_API";
  authorized: boolean;
  /** OK | QUOTA | UNAVAILABLE | FORBIDDEN | RECONNECT | null (never synced). */
  status: string | null;
  lastSyncedAt: string | null;
  /** A sync is waiting or running. */
  syncing: boolean;
  channel: AuthorizedAnalyticsReport | null;
  videos: AuthorizedAnalyticsReport[];
}

/**
 * AVAILABLE       a working connection exists for this platform
 * NOT_CONFIGURED  built, but this deployment has no credentials for it
 * COMING_SOON     not built yet
 */
export type SocialConnectStatus = "AVAILABLE" | "NOT_CONFIGURED" | "COMING_SOON";

export interface SocialAccountsResponse {
  items: SocialAccountView[];
  connect: { platforms: Array<{ platform: string; status: SocialConnectStatus }> };
  /** Owner-authorised counts are shown for the creator's own videos. */
  videoStatistics: boolean;
  /** Read-only YouTube Analytics can be authorized on this deployment. */
  analytics: boolean;
}

export interface OwnedVideoView {
  id: string;
  url: string;
  title: string;
  thumbnailUrl: string | null;
  publishedAt: string | null;
  durationSeconds: number | null;
  privacyStatus: string | null;
  playable: boolean;
  embed: { provider: "youtube" | "tiktok" | "instagram" | "facebook"; src: string; allow: string; commands: "youtube" | "tiktok" | null; speedControl: boolean } | null;
  /** Null = not reported or not switched on. Never zero by default. */
  views: string | null;
  likes: string | null;
  comments: string | null;
  /** Already submitted to a campaign by this creator. */
  submissionId: string | null;
}

export interface OwnedVideosResponse {
  account: { id: string; displayName: string | null; handle: string };
  items: OwnedVideoView[];
  nextPageToken: string | null;
  statistics: boolean;
  fetchedAt: string;
}
