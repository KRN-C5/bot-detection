import type { PublicCampaign } from "@clipx/contracts";

export interface CatalogFilters {
  search?: string | undefined;
  specialty?: string | undefined;
  category?: string | undefined;
  closingWithinDays?: number | undefined;
  minRateMinor?: string | undefined;
  minimumViewsAtMost?: number | undefined;
}

export type CatalogSort = "recommended" | "newest" | "budget" | "rate" | "ending" | "beginner";

const DAY = 86_400_000;

function rate(campaign: PublicCampaign): bigint {
  return campaign.rules ? BigInt(campaign.rules.ratePerThousandMinor) : 0n;
}

function time(value: string | null | undefined, fallback: number): number {
  if (!value) return fallback;
  const parsed = Date.parse(value);
  return Number.isNaN(parsed) ? fallback : parsed;
}

/** Pure filter over serialized campaigns, so the rules are unit-testable without a database. */
export function filterCampaigns(campaigns: PublicCampaign[], filters: CatalogFilters, now = Date.now()): PublicCampaign[] {
  const search = filters.search?.trim().toLowerCase();
  const specialty = filters.specialty?.trim().toLowerCase();
  const category = filters.category?.trim().toLowerCase();
  const minRate = filters.minRateMinor ? BigInt(filters.minRateMinor) : null;

  return campaigns.filter((campaign) => {
    if (search) {
      const haystack = [campaign.title, campaign.description, campaign.brand.name, ...(campaign.specialties ?? [])]
        .join(" ")
        .toLowerCase();
      if (!haystack.includes(search)) return false;
    }
    if (category && campaign.category?.toLowerCase() !== category) return false;
    if (specialty && !(campaign.specialties ?? []).some((value) => value.toLowerCase() === specialty)) return false;
    if (filters.closingWithinDays !== undefined) {
      const end = time(campaign.endsAt, Number.POSITIVE_INFINITY);
      if (end > now + filters.closingWithinDays * DAY) return false;
    }
    if (minRate !== null && rate(campaign) < minRate) return false;
    if (filters.minimumViewsAtMost !== undefined) {
      if (!campaign.rules || campaign.rules.minimumEligibleViews > filters.minimumViewsAtMost) return false;
    }
    return true;
  });
}

export function sortCampaigns(campaigns: PublicCampaign[], sort: CatalogSort): PublicCampaign[] {
  const list = [...campaigns];
  const byNewest = (a: PublicCampaign, b: PublicCampaign) =>
    time(b.publishedAt, 0) - time(a.publishedAt, 0) || a.id.localeCompare(b.id);
  switch (sort) {
    case "rate":
      return list.sort((a, b) => Number(rate(b) - rate(a)) || byNewest(a, b));
    case "budget":
      return list.sort((a, b) => Number(BigInt(b.rewardBudgetMinor) - BigInt(a.rewardBudgetMinor)) || byNewest(a, b));
    case "ending":
      return list.sort(
        (a, b) => time(a.endsAt, Number.POSITIVE_INFINITY) - time(b.endsAt, Number.POSITIVE_INFINITY) || byNewest(a, b),
      );
    case "beginner":
      return list.sort(
        (a, b) =>
          (a.rules?.minimumEligibleViews ?? Number.MAX_SAFE_INTEGER) -
            (b.rules?.minimumEligibleViews ?? Number.MAX_SAFE_INTEGER) || Number(rate(b) - rate(a)),
      );
    case "recommended": {
      // Most budget still open first, so creators land on campaigns that can pay,
      // then dealt out one category at a time so a page is never a wall of one vertical.
      const ranked = list.sort(
        (a, b) => Number(BigInt(b.remainingMinor ?? b.rewardBudgetMinor) - BigInt(a.remainingMinor ?? a.rewardBudgetMinor)) || byNewest(a, b),
      );
      const queues = new Map<string, PublicCampaign[]>();
      for (const campaign of ranked) {
        const key = campaign.category ?? "";
        const queue = queues.get(key) ?? [];
        queue.push(campaign);
        queues.set(key, queue);
      }
      if (queues.size < 2) return ranked;
      const dealt: PublicCampaign[] = [];
      while (dealt.length < ranked.length) {
        for (const queue of queues.values()) {
          const next = queue.shift();
          if (next) dealt.push(next);
        }
      }
      return dealt;
    }
    case "newest":
    default:
      return list.sort(byNewest);
  }
}

export function encodeOffset(offset: number): string {
  return Buffer.from(`o:${offset}`, "utf8").toString("base64url");
}

export function decodeOffset(cursor: string | undefined): number {
  if (!cursor) return 0;
  try {
    const decoded = Buffer.from(cursor, "base64url").toString("utf8");
    const match = /^o:(\d{1,6})$/.exec(decoded);
    return match ? Number(match[1]) : 0;
  } catch {
    return 0;
  }
}
