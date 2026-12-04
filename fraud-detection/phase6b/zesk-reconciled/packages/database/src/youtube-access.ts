import type { Env } from "@clipx/config";
import { YouTubeError, decryptSecret, encryptSecret, refreshYouTubeToken, type OAuthFetch, type YouTubeOAuthConfig, type YouTubeTokens } from "@clipx/integrations";
import { prisma } from "./index";

/**
 * Using a connected channel's tokens. Shared by the API and the worker so both renew, store and
 * give up on a grant the same way.
 *
 * Tokens are encrypted before they reach the database and decrypted only here, for the length of
 * one call to Google. They are never logged and never put in an error.
 */

export interface YouTubeRuntime {
  config: YouTubeOAuthConfig;
  encryptionKey: string;
  fetch: OAuthFetch;
}

export function youtubeRuntimeFromEnv(env: Env, fetchImpl: OAuthFetch = fetch as unknown as OAuthFetch): YouTubeRuntime {
  return {
    config: { clientId: env.YOUTUBE_CLIENT_ID, clientSecret: env.YOUTUBE_CLIENT_SECRET, redirectUri: env.YOUTUBE_REDIRECT_URI },
    encryptionKey: env.ENCRYPTION_KEY_BASE64,
    fetch: fetchImpl,
  };
}

export const sealToken = (key: string, value: string): Uint8Array<ArrayBuffer> => Uint8Array.from(Buffer.from(encryptSecret(value, key), "utf8"));
export const unsealToken = (key: string, value: Uint8Array): string => decryptSecret(Buffer.from(value).toString("utf8"), key);

export function sealedCredential(key: string, tokens: YouTubeTokens, keepRefresh: Uint8Array | null = null) {
  const refresh = tokens.refreshToken ? sealToken(key, tokens.refreshToken) : keepRefresh ? Uint8Array.from(keepRefresh) : null;
  return { accessTokenEnc: sealToken(key, tokens.accessToken), refreshTokenEnc: refresh, scopes: tokens.scopes, expiresAt: tokens.expiresAt, keyVersion: 1 };
}

/**
 * Google withdrew the grant. The channel stays listed and asks to be reconnected. Its tokens and
 * everything read with them under that grant (analytics reports) are removed.
 */
export async function markNeedsReconnect(accountId: string): Promise<void> {
  await prisma.$transaction([
    prisma.socialCredential.deleteMany({ where: { socialAccountId: accountId } }),
    prisma.youTubeAnalyticsReport.deleteMany({ where: { socialAccountId: accountId } }),
    prisma.socialAccount.update({ where: { id: accountId }, data: { status: "NEEDS_RECONNECT", ownershipVerifiedAt: null, analyticsStatus: "RECONNECT" } }),
  ]);
}

async function freshAccessToken(runtime: YouTubeRuntime, accountId: string, force: boolean): Promise<string> {
  const credential = await prisma.socialCredential.findUnique({ where: { socialAccountId: accountId } });
  if (!credential) throw new YouTubeError("INVALID_GRANT", "This channel has no stored authorization");
  const live = credential.expiresAt !== null && credential.expiresAt.getTime() > Date.now();
  if (live && !force) return unsealToken(runtime.encryptionKey, credential.accessTokenEnc);
  if (!credential.refreshTokenEnc) {
    await markNeedsReconnect(accountId);
    throw new YouTubeError("INVALID_GRANT", "The authorization expired and cannot be renewed");
  }
  try {
    const tokens = await refreshYouTubeToken(runtime.config, unsealToken(runtime.encryptionKey, credential.refreshTokenEnc), runtime.fetch);
    // Google leaves the scope list out of some refresh replies; the grant has not changed.
    const kept = tokens.scopes.length > 0 ? tokens : { ...tokens, scopes: credential.scopes };
    await prisma.socialCredential.update({ where: { socialAccountId: accountId }, data: sealedCredential(runtime.encryptionKey, kept, credential.refreshTokenEnc) });
    return tokens.accessToken;
  } catch (error) {
    if (error instanceof YouTubeError && error.reason === "INVALID_GRANT") await markNeedsReconnect(accountId);
    throw error;
  }
}

/**
 * Runs one piece of work with a valid access token, renewing it first when it has expired and
 * once more if YouTube refuses it anyway. Throws YouTubeError.
 */
export async function withChannelAccess<T>(runtime: YouTubeRuntime, accountId: string, work: (accessToken: string) => Promise<T>): Promise<T> {
  const token = await freshAccessToken(runtime, accountId, false);
  try {
    return await work(token);
  } catch (error) {
    if (!(error instanceof YouTubeError) || error.reason !== "UNAUTHORIZED") throw error;
    const renewed = await freshAccessToken(runtime, accountId, true);
    try {
      return await work(renewed);
    } catch (again) {
      if (again instanceof YouTubeError && again.reason === "UNAUTHORIZED") await markNeedsReconnect(accountId);
      throw again;
    }
  }
}
