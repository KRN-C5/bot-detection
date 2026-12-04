import { describe, expect, it } from "vitest";
import type { PublicCampaign } from "@clipx/contracts";
import { decodeOffset, encodeOffset, filterCampaigns, sortCampaigns } from "../../apps/api/src/catalog";

function campaign(id: string, overrides: Partial<PublicCampaign> & { rate?: string; minViews?: number } = {}): PublicCampaign {
  const { rate = "9000", minViews = 1000, ...rest } = overrides;
  return {
    id, slug: id, title: `Campaign ${id}`, description: "", contentType: "CLIPPING", rewardModel: "CPM",
    visibility: "PUBLIC", status: "ACTIVE", currency: "INR", rewardBudgetMinor: "1000000", allocatedMinor: "0",
    reservedMinor: "0", startsAt: null, endsAt: null, brand: { id: "b", name: "Brand", logoUrl: null },
    platforms: ["YOUTUBE"], rateLabel: "", ruleVersionId: "v1", creatorCount: 0, capacityPercent: 0, isDemo: true,
    version: 1, specialties: [], publishedAt: "2026-11-01T00:00:00Z", remainingMinor: "1000000",
    rules: { ratePerThousandMinor: rate, perSubmissionCapMinor: null, minimumEligibleViews: minViews, trackingPeriodDays: 30, requiredHashtags: [], requiredMentions: [] },
    ...rest,
  };
}

const now = Date.parse("2026-12-02T00:00:00Z");
const list = [
  campaign("a", { rate: "15000", minViews: 5000, specialties: ["Gaming"], endsAt: "2026-12-04T00:00:00Z" }),
  campaign("b", { rate: "6000", minViews: 250, specialties: ["Beauty"], endsAt: "2026-12-30T00:00:00Z", publishedAt: "2026-12-01T00:00:00Z" }),
  campaign("c", { rate: "9000", minViews: 1000, specialties: ["gaming", "Lifestyle"], title: "Speedrun", rules: null }),
];

describe("catalog filters", () => {
  it("matches specialty case-insensitively and searches specialties too", () => {
    expect(filterCampaigns(list, { specialty: "Gaming" }, now).map((c) => c.id)).toEqual(["a", "c"]);
    expect(filterCampaigns(list, { search: "lifestyle" }, now).map((c) => c.id)).toEqual(["c"]);
  });
  it("filters by closing window, minimum rate and qualifying views", () => {
    expect(filterCampaigns(list, { closingWithinDays: 7 }, now).map((c) => c.id)).toEqual(["a"]);
    expect(filterCampaigns(list, { minRateMinor: "9000" }, now).map((c) => c.id)).toEqual(["a"]);
    expect(filterCampaigns(list, { minimumViewsAtMost: 1000 }, now).map((c) => c.id)).toEqual(["b"]);
  });
});

describe("catalog sorts", () => {
  it("sorts by rate, closing date, beginner threshold and recency", () => {
    expect(sortCampaigns(list, "rate").map((c) => c.id)).toEqual(["a", "b", "c"]);
    expect(sortCampaigns(list, "ending").map((c) => c.id)).toEqual(["a", "b", "c"]);
    expect(sortCampaigns(list, "beginner").map((c) => c.id)).toEqual(["b", "a", "c"]);
    expect(sortCampaigns(list, "newest")[0]!.id).toBe("b");
  });
  it("round-trips the offset cursor and ignores garbage", () => {
    expect(decodeOffset(encodeOffset(48))).toBe(48);
    expect(decodeOffset("not-a-cursor")).toBe(0);
    expect(decodeOffset(undefined)).toBe(0);
  });
});
