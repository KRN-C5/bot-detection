import { createAdapters, integrationConfigFromEnv, platformCapabilities, type FetchLike, type OAuthFetch, type PlatformAdapter, type SupportedPlatform } from "@clipx/integrations";

/**
 * The platform adapters this process uses. Built once from the environment; tests swap
 * them for fixtures with `useAdapters` so no test ever calls a real platform.
 */
export const integrationConfig = integrationConfigFromEnv(process.env);
export const capabilities = platformCapabilities(integrationConfig);

let current: Record<SupportedPlatform, PlatformAdapter> = createAdapters(integrationConfig, fetch as unknown as FetchLike);
let currentFetch: FetchLike = fetch as unknown as FetchLike;

export const adapters = (): Record<SupportedPlatform, PlatformAdapter> => current;
export const platformFetch = (): FetchLike => currentFetch;
export const canFetchMetadata = (platform: string): boolean => Boolean(current[platform as SupportedPlatform]?.fetchMetadata);

export function useAdapters(next: Record<SupportedPlatform, PlatformAdapter>, fetchImpl?: FetchLike): void {
  current = next;
  if (fetchImpl) currentFetch = fetchImpl;
}

/** Whether a platform reading may verify a post without a reviewer. Off unless FEATURE_PROVIDER_AUTO_VERIFY=1. */
let policy = { autoVerify: integrationConfig.providerAutoVerify === true };
export const syncPolicy = (): { autoVerify: boolean } => policy;
export function useSyncPolicy(next: { autoVerify: boolean }): void {
  policy = next;
}

/** Calls to Google for a creator's connected channel. Tests replace it; no test reaches Google. */
let currentOAuthFetch: OAuthFetch = fetch as unknown as OAuthFetch;
export const oauthFetch = (): OAuthFetch => currentOAuthFetch;
export function useOAuthFetch(next: OAuthFetch | null): void {
  currentOAuthFetch = next ?? (fetch as unknown as OAuthFetch);
}
