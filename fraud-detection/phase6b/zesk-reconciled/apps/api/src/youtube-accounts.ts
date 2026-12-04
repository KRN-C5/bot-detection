import { getEnv, type Env } from "@clipx/config";
import { DomainError, type SocialAccountView } from "@clipx/contracts";
import { prisma, sealedCredential, withChannelAccess, youtubeRuntimeFromEnv, type SocialAccount, type YouTubeRuntime } from "@clipx/database";
import { YOUTUBE_ANALYTICS_SCOPE, YouTubeError, decryptSecret, encryptSecret, fetchVideos, isYouTubeChannelId, type YouTubeOAuthConfig, type YouTubeTokens } from "@clipx/integrations";
import { oauthFetch } from "./content-runtime.js";

/**
 * A creator's connected YouTube channel: where its tokens live and how they are used.
 *
 * Tokens are encrypted with ENCRYPTION_KEY_BASE64 before they reach the database and are
 * decrypted only here, for the length of one call to Google. They never leave this process.
 */

export const youtubeConnectEnabled = (env: Env): boolean =>
  env.FEATURE_YOUTUBE_CONNECT && env.YOUTUBE_CLIENT_ID !== "" && env.YOUTUBE_CLIENT_SECRET !== "" && env.YOUTUBE_REDIRECT_URI !== "";

export const youtubeConfig = (env: Env): YouTubeOAuthConfig => ({
  clientId: env.YOUTUBE_CLIENT_ID,
  clientSecret: env.YOUTUBE_CLIENT_SECRET,
  redirectUri: env.YOUTUBE_REDIRECT_URI,
});

export const sealText = (env: Env, value: string): string => encryptSecret(value, env.ENCRYPTION_KEY_BASE64);
export const unsealText = (env: Env, value: string): string => decryptSecret(value, env.ENCRYPTION_KEY_BASE64);
export const seal = (env: Env, value: string): Uint8Array<ArrayBuffer> => Uint8Array.from(Buffer.from(sealText(env, value), "utf8"));
export const unseal = (env: Env, value: Uint8Array): string => decryptSecret(Buffer.from(value).toString("utf8"), env.ENCRYPTION_KEY_BASE64);

export const credentialData = (env: Env, tokens: YouTubeTokens, keepRefresh: Uint8Array | null = null) => sealedCredential(env.ENCRYPTION_KEY_BASE64, tokens, keepRefresh);

/** The same token handling the worker uses, with this process's (replaceable) route to Google. */
export const youtubeRuntime = (env: Env): YouTubeRuntime => youtubeRuntimeFromEnv(env, oauthFetch());

/** The YouTube Analytics API is a separate switch and a separate permission from connecting a channel. */
export const youtubeAnalyticsEnabled = (env: Env): boolean => youtubeConnectEnabled(env) && env.FEATURE_YOUTUBE_ANALYTICS_API;

export function toSocialAccountView(account: SocialAccount & { credentials?: { socialAccountId: string; scopes?: string[] } | null }): SocialAccountView {
  const status = account.status.toUpperCase();
  const state: SocialAccountView["state"] = status === "CONNECTED" ? "connected" : status === "DISCONNECTED" || status === "REVOKED" ? "disconnected" : "error";
  return {
    id: account.id,
    platform: account.platform,
    handle: account.handle,
    displayName: account.displayName,
    avatarUrl: account.avatarUrl,
    state,
    ownershipVerifiedAt: account.ownershipVerifiedAt?.toISOString() ?? null,
    lastSyncedAt: account.lastSyncedAt?.toISOString() ?? null,
    subscriberCount: account.subscriberCount?.toString() ?? null,
    videoCount: account.videoCount,
    // Built from the channel id the platform returned, never from stored text.
    channelUrl: account.platform === "YOUTUBE" && isYouTubeChannelId(account.externalAccountId) ? `https://www.youtube.com/channel/${account.externalAccountId}` : null,
    managed: Boolean(account.credentials),
    analyticsAuthorized: Boolean(account.credentials?.scopes?.includes(YOUTUBE_ANALYTICS_SCOPE)),
    analyticsSyncedAt: account.analyticsSyncedAt?.toISOString() ?? null,
  };
}

export function asDomainError(error: unknown): unknown {
  if (!(error instanceof YouTubeError)) return error;
  if (error.reason === "INVALID_GRANT" || error.reason === "UNAUTHORIZED") {
    return new DomainError("SOCIAL_ACCOUNT_NOT_CONNECTED", "YouTube no longer allows access to this channel. Reconnect it.");
  }
  if (error.reason === "QUOTA") return new DomainError("SOCIAL_METRICS_UNAVAILABLE", "YouTube is limiting requests right now. Try again later.");
  return new DomainError("SOCIAL_METRICS_UNAVAILABLE", "YouTube could not be reached. Try again in a moment.");
}

/**
 * Runs one piece of work with a valid access token, renewing it first when it has expired
 * and once more if YouTube refuses it anyway.
 */
export async function withYouTubeAccess<T>(env: Env, accountId: string, work: (accessToken: string) => Promise<T>): Promise<T> {
  try {
    return await withChannelAccess(youtubeRuntime(env), accountId, work);
  } catch (error) {
    throw asDomainError(error);
  }
}

/**
 * Which of the creator's accounts a submitted post belongs to, if any can be shown to own it.
 *
 * For a channel connected through YouTube, ownership is the platform's answer to "which channel
 * is this video on?", asked with that channel's own token. The URL being public proves nothing.
 * Returns null when nothing proves ownership; the post is then verified by a reviewer as before.
 */
export async function resolveOwningAccount(input: { creatorId: string; platform: string; externalContentId: string; socialAccountId?: string | undefined }): Promise<string | null> {
  const env = getEnv();

  if (input.socialAccountId) {
    const account = await prisma.socialAccount.findUnique({ where: { id: input.socialAccountId }, include: { credentials: { select: { socialAccountId: true } } } });
    if (!account || account.userId !== input.creatorId || account.platform !== input.platform || account.status !== "CONNECTED") {
      throw new DomainError("SOCIAL_OWNERSHIP_MISMATCH", "That social account is not yours or is for another platform.");
    }
    if (account.platform !== "YOUTUBE" || !account.credentials) return account.id;
    // The creator named a channel. Fail closed: no answer from YouTube means no claim is recorded.
    const [video] = await withYouTubeAccess(env, account.id, (token) => fetchVideos(token, [input.externalContentId], oauthFetch()));
    if (!video || video.channelId !== account.externalAccountId) {
      throw new DomainError("SOCIAL_OWNERSHIP_MISMATCH", "This video is not on the YouTube channel you connected.");
    }
    return account.id;
  }

  if (input.platform !== "YOUTUBE" || !youtubeConnectEnabled(env)) return null;
  const accounts = await prisma.socialAccount.findMany({
    where: { userId: input.creatorId, platform: "YOUTUBE", status: "CONNECTED", credentials: { isNot: null } },
    select: { id: true, externalAccountId: true },
  });
  for (const account of accounts) {
    try {
      const [video] = await withYouTubeAccess(env, account.id, (token) => fetchVideos(token, [input.externalContentId], oauthFetch()));
      if (video && video.channelId === account.externalAccountId) return account.id;
    } catch {
      // Unproven, not refused: the creator made no claim here, so the post goes to a reviewer.
    }
  }
  return null;
}
