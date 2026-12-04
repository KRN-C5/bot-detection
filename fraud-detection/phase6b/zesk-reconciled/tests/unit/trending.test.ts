import { describe, expect, it } from "vitest";
import { rankTrending, TRENDING_LIMIT, type TrendingSignals } from "../../packages/database/src/trending";

const signals = (partial: Partial<TrendingSignals>): TrendingSignals => ({ viewGrowth: 0, creators: 0, approved: 0, joins: 0, recentJoins: 0, ...partial });

describe("trending rank", () => {
  it("orders by blended score and numbers ranks from one", () => {
    const ranked = rankTrending([
      { campaignId: "quiet", signals: signals({ viewGrowth: 2_000, creators: 2, approved: 1, joins: 2 }) },
      { campaignId: "busy", signals: signals({ viewGrowth: 400_000, creators: 14, approved: 12, joins: 20, recentJoins: 15 }) },
      { campaignId: "middle", signals: signals({ viewGrowth: 60_000, creators: 6, approved: 5, joins: 7, recentJoins: 3 }) },
    ]);
    expect(ranked.map((row) => row.campaignId)).toEqual(["busy", "middle", "quiet"]);
    expect(ranked.map((row) => row.rank)).toEqual([1, 2, 3]);
    expect(ranked[0]!.score).toBeLessThanOrEqual(1);
  });

  it("does not let one huge number beat broad activity", () => {
    const ranked = rankTrending([
      // One viral post from one creator.
      { campaignId: "spike", signals: signals({ viewGrowth: 9_000_000, creators: 1, approved: 1, joins: 1 }) },
      // Many creators, many approved posts, a tenth of the views.
      { campaignId: "broad", signals: signals({ viewGrowth: 900_000, creators: 25, approved: 22, joins: 30, recentJoins: 20 }) },
      { campaignId: "other", signals: signals({ viewGrowth: 50_000, creators: 4, approved: 3, joins: 5 }) },
    ]);
    expect(ranked[0]!.campaignId).toBe("broad");
  });

  it("leaves out campaigns with no real participation", () => {
    const ranked = rankTrending([
      { campaignId: "lonely", signals: signals({ viewGrowth: 500_000, creators: 1 }) },
      { campaignId: "empty", signals: signals({}) },
      { campaignId: "real", signals: signals({ viewGrowth: 1_000, creators: 2, joins: 3 }) },
    ]);
    expect(ranked.map((row) => row.campaignId)).toEqual(["real"]);
  });

  it("caps the list and breaks ties deterministically", () => {
    const many = Array.from({ length: 40 }, (_, index) => ({ campaignId: `c${String(index).padStart(2, "0")}`, signals: signals({ viewGrowth: 1_000, creators: 3, approved: 2, joins: 4 }) }));
    const ranked = rankTrending(many);
    expect(ranked).toHaveLength(TRENDING_LIMIT);
    expect(ranked[0]!.campaignId).toBe("c00");
    expect(rankTrending([...many].reverse()).map((row) => row.campaignId)).toEqual(ranked.map((row) => row.campaignId));
  });

  it("ignores negative inputs and rewards acceleration only with enough joins", () => {
    const [first, second] = rankTrending([
      { campaignId: "accelerating", signals: signals({ viewGrowth: 10_000, creators: 5, approved: 4, joins: 10, recentJoins: 10 }) },
      { campaignId: "steady", signals: signals({ viewGrowth: 10_000, creators: 5, approved: 4, joins: 10, recentJoins: 4 }) },
    ]);
    expect(first!.campaignId).toBe("accelerating");
    expect(first!.score).toBeGreaterThan(second!.score);
    expect(rankTrending([{ campaignId: "bad", signals: signals({ viewGrowth: -50, creators: -2, joins: -1 }) }])).toEqual([]);
  });
});
