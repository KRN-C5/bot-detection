import type { PublicCampaign } from "@clipx/contracts";
import type { CampaignInsights } from "./campaign-insights";

const INTERNAL = process.env.API_INTERNAL_URL ?? "http://127.0.0.1:4000";

export interface CampaignQuery {
  search?: string | undefined;
  platform?: string | undefined;
  rewardModel?: string | undefined;
  sort?: string | undefined;
  limit?: number | undefined;
  specialty?: string | undefined;
  category?: string | undefined;
  closingWithinDays?: string | undefined;
  minRateMinor?: string | undefined;
  minimumViewsAtMost?: string | undefined;
}

const QUERY_KEYS = [
  "search",
  "platform",
  "rewardModel",
  "sort",
  "specialty",
  "category",
  "closingWithinDays",
  "minRateMinor",
  "minimumViewsAtMost",
] as const;

export interface CatalogPage {
  items: PublicCampaign[];
  total: number;
}

/** The filtered catalog with its total, or null when the API is unreachable. */
export async function readCatalog(query: CampaignQuery = {}): Promise<CatalogPage | null> {
  const params = new URLSearchParams();
  params.set("limit", String(query.limit ?? 12));
  for (const key of QUERY_KEYS) {
    const value = query[key];
    if (value) params.set(key, value);
  }
  try {
    const response = await fetch(`${INTERNAL}/api/v1/campaigns?${params.toString()}`, { cache: "no-store" });
    if (!response.ok) return null;
    const payload = (await response.json()) as { data?: { items?: PublicCampaign[]; total?: number } };
    if (!Array.isArray(payload.data?.items)) return null;
    return { items: payload.data.items, total: payload.data.total ?? payload.data.items.length };
  } catch {
    return null;
  }
}

export async function readPublicCampaigns(query: CampaignQuery = {}): Promise<PublicCampaign[] | null> {
  return (await readCatalog(query))?.items ?? null;
}

export interface DiscoverFeed {
  total: number;
  trending: Array<{ rank: number; campaign: PublicCampaign }>;
  trendingComputedAt: string | null;
  featured: PublicCampaign[];
  newest: PublicCampaign[];
  endingSoon: PublicCampaign[];
  highPaying: PublicCampaign[];
  categories: Array<{ name: string; count: number }>;
  platforms: Array<{ platform: string; count: number }>;
}

export interface SampleClipData {
  id: string;
  platform: string;
  url: string;
  posterUrl: string | null;
  verifiedViews: string | null;
  observedAt: string | null;
  creator: string;
}

export interface CatalogCursorPage {
  items: PublicCampaign[];
  total: number;
  nextCursor: string | null;
  hasMore: boolean;
}

/** One page of the catalog for an already-validated filter query. Null when the API is unreachable. */
export async function readCatalogPage(query: URLSearchParams, limit: number): Promise<CatalogCursorPage | null> {
  const params = new URLSearchParams(query);
  params.set("limit", String(limit));
  try {
    const response = await fetch(`${INTERNAL}/api/v1/campaigns?${params.toString()}`, { cache: "no-store" });
    if (!response.ok) return null;
    const payload = (await response.json()) as { data?: CatalogCursorPage };
    return payload.data && Array.isArray(payload.data.items) ? payload.data : null;
  } catch {
    return null;
  }
}

export async function readDiscoverFeed(): Promise<DiscoverFeed | null> {
  try {
    const response = await fetch(`${INTERNAL}/api/v1/campaigns/discover`, { cache: "no-store" });
    if (!response.ok) return null;
    const payload = (await response.json()) as { data?: DiscoverFeed };
    return payload.data ?? null;
  } catch {
    return null;
  }
}

export async function listPublicCampaigns(query: CampaignQuery = {}): Promise<PublicCampaign[]> {
  return (await readPublicCampaigns(query)) ?? [];
}

export async function getPublicCampaign(idOrSlug: string): Promise<PublicCampaign | null> {
  const response = await fetch(`${INTERNAL}/api/v1/campaigns/${encodeURIComponent(idOrSlug)}`, { cache: "no-store" });
  if (response.status === 404) return null;
  if (!response.ok) throw new Error("Campaign unavailable");
  const payload = await response.json() as { data?: { campaign?: PublicCampaign } };
  if (!payload.data?.campaign) throw new Error("Missing campaign data");
  return payload.data.campaign;
}

export interface CampaignPage {
  campaign: PublicCampaign;
  sampleClips: SampleClipData[];
}

/** Campaign plus its approved example clips. Signed-out view; viewer state loads in the browser. */
export async function getCampaignPage(idOrSlug: string): Promise<CampaignPage | null> {
  const response = await fetch(`${INTERNAL}/api/v1/campaigns/${encodeURIComponent(idOrSlug)}`, { cache: "no-store" });
  if (response.status === 404) return null;
  if (!response.ok) throw new Error("Campaign unavailable");
  const payload = (await response.json()) as { data?: Partial<CampaignPage> };
  if (!payload.data?.campaign) throw new Error("Missing campaign data");
  return { campaign: payload.data.campaign, sampleClips: payload.data.sampleClips ?? [] };
}

/** Server-rendered first paint for the campaign page. Null when unavailable; the browser retries. */
export async function getCampaignInsights(idOrSlug: string): Promise<CampaignInsights | null> {
  try {
    const response = await fetch(`${INTERNAL}/api/v1/campaigns/${encodeURIComponent(idOrSlug)}/insights?range=30`, { cache: "no-store" });
    if (!response.ok) return null;
    const payload = (await response.json()) as { data?: CampaignInsights };
    return payload.data ?? null;
  } catch {
    return null;
  }
}
