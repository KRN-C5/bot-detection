import { describe, expect, it } from "vitest";
import { calculateCpmReward, parseCpmRules } from "../../packages/reward-engine/src/cpm.js";

const base = {
  eligibleViews: 25_000n,
  ratePerThousandMinor: 7_500n,
  perSubmissionCapMinor: null,
  previouslyAllocatedGrossMinor: 0n,
  creatorRemainingMinor: 100_000_000n,
  campaignRemainingMinor: 100_000_000n,
  minimumEligibleViews: 1_000,
};

describe("calculateCpmReward", () => {
  it("pays 25,000 views at ₹75 / 1K as ₹1,875 gross and ₹1,781.25 net", () => {
    const result = calculateCpmReward(base);
    expect(result.eligible).toBe(true);
    expect(result.cumulativeGrossMinor).toBe(187_500n);
    expect(result.allocationMinor).toBe(187_500n);
    expect(result.creatorFeeMinor).toBe(9_375n);
    expect(result.netMinor).toBe(178_125n);
    expect(result.calculationVersion).toBe("cpm-v1");
  });

  it("rejects views below the minimum without allocating", () => {
    const result = calculateCpmReward({ ...base, eligibleViews: 999n });
    expect(result.eligible).toBe(false);
    expect(result.allocationMinor).toBe(0n);
    expect(result.netMinor).toBe(0n);
  });

  it("applies a per-submission cap to the cumulative reward", () => {
    const result = calculateCpmReward({ ...base, perSubmissionCapMinor: 50_000n });
    expect(result.cappedCumulativeMinor).toBe(50_000n);
    expect(result.allocationMinor).toBe(50_000n);
    expect(result.creatorFeeMinor).toBe(2_500n);
    expect(result.netMinor).toBe(47_500n);
  });

  it("only pays the delta on a later snapshot", () => {
    const result = calculateCpmReward({
      ...base,
      eligibleViews: 40_000n,
      previouslyAllocatedGrossMinor: 187_500n,
    });
    expect(result.cumulativeGrossMinor).toBe(300_000n);
    expect(result.newGrossMinor).toBe(112_500n);
    expect(result.allocationMinor).toBe(112_500n);
  });

  it("never pays more than the remaining campaign budget", () => {
    const result = calculateCpmReward({ ...base, campaignRemainingMinor: 100_000n });
    expect(result.allocationMinor).toBe(100_000n);
    expect(result.creatorFeeMinor).toBe(5_000n);
    expect(result.netMinor).toBe(95_000n);
  });

  it("never pays more than the remaining per-creator cap", () => {
    const result = calculateCpmReward({ ...base, creatorRemainingMinor: 20_000n });
    expect(result.allocationMinor).toBe(20_000n);
  });

  it("floors fractional paise instead of rounding up", () => {
    const result = calculateCpmReward({
      ...base,
      eligibleViews: 1_001n,
      ratePerThousandMinor: 1n,
      minimumEligibleViews: 0,
    });
    expect(result.cumulativeGrossMinor).toBe(1n);
    expect(result.creatorFeeMinor).toBe(0n);
    expect(result.netMinor).toBe(1n);
  });

  it("pays nothing when the cap was already reached", () => {
    const result = calculateCpmReward({
      ...base,
      perSubmissionCapMinor: 50_000n,
      previouslyAllocatedGrossMinor: 50_000n,
    });
    expect(result.newGrossMinor).toBe(0n);
    expect(result.allocationMinor).toBe(0n);
  });
});

describe("parseCpmRules", () => {
  it("accepts a frozen CPM rule object", () => {
    const rules = parseCpmRules({
      type: "CPM",
      ratePerThousandMinor: "7500",
      perSubmissionCapMinor: "500000",
      perCreatorCapMinor: null,
      minimumEligibleViews: 1000,
      trackingPeriodDays: 30,
      requiredHashtags: ["#CLIPXPartner"],
      requiredMentions: [],
    });
    expect(rules.ratePerThousandMinor).toBe("7500");
  });

  it("rejects a rule object with a negative rate", () => {
    expect(() =>
      parseCpmRules({
        type: "CPM",
        ratePerThousandMinor: "-1",
        perSubmissionCapMinor: null,
        perCreatorCapMinor: null,
        minimumEligibleViews: 0,
        trackingPeriodDays: 30,
        requiredHashtags: [],
        requiredMentions: [],
      }),
    ).toThrow();
  });
});
