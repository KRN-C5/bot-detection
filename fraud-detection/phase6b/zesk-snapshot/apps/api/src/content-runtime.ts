import { createAdapters, integrationConfigFromEnv, platformCapabilities, type FetchLike, type PlatformAdapter, type SupportedPlatform } from "@clipx/integrations";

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
