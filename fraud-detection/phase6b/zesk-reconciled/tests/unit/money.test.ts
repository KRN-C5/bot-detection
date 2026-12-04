import { describe, expect, it } from "vitest";
import {
  allocateCpm,
  applyBps,
  applyCap,
  cpmGrossMinor,
  formatINR,
  largestRemainder,
  minorToRupeeString,
  parseRupeesToMinor,
  sumMinor,
} from "../../packages/utilities/src/money.js";

describe("parseRupeesToMinor", () => {
  it("parses whole rupees", () => {
    expect(parseRupeesToMinor("5000")).toBe(500_000n);
  });

  it("parses one decimal place", () => {
    expect(parseRupeesToMinor("12500.5")).toBe(1_250_050n);
  });

  it("parses two decimal places", () => {
    expect(parseRupeesToMinor("0.99")).toBe(99n);
  });

  it("rejects three decimal places", () => {
    expect(() => parseRupeesToMinor("1.234")).toThrow();
  });

  it("rejects negative input", () => {
    expect(() => parseRupeesToMinor("-5")).toThrow();
  });

  it("rejects leading zeroes and junk", () => {
    expect(() => parseRupeesToMinor("01")).toThrow();
    expect(() => parseRupeesToMinor("1,2,3.4.5")).toThrow();
  });
});

describe("formatINR", () => {
  it("formats with Indian digit grouping", () => {
    expect(formatINR(1_250_000n)).toBe("₹12,500.00");
    expect(formatINR(123_456_789n)).toBe("₹12,34,567.89");
    expect(formatINR(0n)).toBe("₹0.00");
  });

  it("formats negatives", () => {
    expect(formatINR(-500_000n)).toBe("-₹5,000.00");
  });

  it("round-trips through the plain string", () => {
    expect(minorToRupeeString(123_456_789n)).toBe("1234567.89");
  });
});

describe("cpmGrossMinor", () => {
  it("matches the brief example: 125000 views at ₹100 per 1000", () => {
    const rate = parseRupeesToMinor("100");
    expect(cpmGrossMinor(125_000n, rate)).toBe(1_250_000n);
  });

  it("floors fractional paise", () => {
    const rate = parseRupeesToMinor("0.70");
    expect(cpmGrossMinor(1n, rate)).toBe(0n);
    expect(cpmGrossMinor(1_429n, rate)).toBe(100n);
  });

  it("rejects negative views", () => {
    expect(() => cpmGrossMinor(-1n, 10_000n)).toThrow();
  });
});

describe("applyCap and applyBps", () => {
  it("caps at the per-submission maximum", () => {
    expect(applyCap(1_250_000n, 1_000_000n)).toBe(1_000_000n);
    expect(applyCap(500_000n, 1_000_000n)).toBe(500_000n);
    expect(applyCap(500_000n, null)).toBe(500_000n);
  });

  it("computes 5% and 10% exactly", () => {
    expect(applyBps(1_000_000n, 500)).toBe(50_000n);
    expect(applyBps(5_000_000n, 1_000)).toBe(500_000n);
  });

  it("rejects out-of-range basis points", () => {
    expect(() => applyBps(100n, 10_001)).toThrow();
    expect(() => applyBps(100n, -1)).toThrow();
  });
});

describe("allocateCpm", () => {
  it("produces the brief result: ₹10,000 capped gross, ₹500 fee, ₹9,500 net", () => {
    const rate = parseRupeesToMinor("100");
    const result = allocateCpm({
      eligibleViews: 125_000n,
      ratePerThousandMinor: rate,
      capMinor: 1_000_000n,
      previouslyAllocatedGrossMinor: 0n,
      creatorRemainingMinor: 10_000_000n,
      campaignRemainingMinor: 5_000_000n,
    });

    expect(result.cappedMinor).toBe(1_000_000n);
    expect(result.grossMinor).toBe(1_000_000n);
    expect(result.allocationMinor).toBe(1_000_000n);

    const fee = applyBps(result.allocationMinor, 500);
    expect(fee).toBe(50_000n);
    expect(result.allocationMinor - fee).toBe(950_000n);
  });

  it("does not double allocate across rounds", () => {
    const rate = parseRupeesToMinor("100");
    const first = allocateCpm({
      eligibleViews: 50_000n,
      ratePerThousandMinor: rate,
      capMinor: 1_000_000n,
      previouslyAllocatedGrossMinor: 0n,
      creatorRemainingMinor: 10_000_000n,
      campaignRemainingMinor: 5_000_000n,
    });

    const second = allocateCpm({
      eligibleViews: 80_000n,
      ratePerThousandMinor: rate,
      capMinor: 1_000_000n,
      previouslyAllocatedGrossMinor: first.grossMinor,
      creatorRemainingMinor: 10_000_000n,
      campaignRemainingMinor: 5_000_000n,
    });

    expect(first.grossMinor).toBe(500_000n);
    expect(second.grossMinor).toBe(300_000n);
    expect(first.grossMinor + second.grossMinor).toBe(800_000n);
  });

  it("never allocates past the campaign budget", () => {
    const result = allocateCpm({
      eligibleViews: 125_000n,
      ratePerThousandMinor: parseRupeesToMinor("100"),
      capMinor: 1_000_000n,
      previouslyAllocatedGrossMinor: 0n,
      creatorRemainingMinor: 10_000_000n,
      campaignRemainingMinor: 250_000n,
    });

    expect(result.grossMinor).toBe(1_000_000n);
    expect(result.allocationMinor).toBe(250_000n);
  });

  it("returns zero when views fall", () => {
    const result = allocateCpm({
      eligibleViews: 10_000n,
      ratePerThousandMinor: parseRupeesToMinor("100"),
      capMinor: null,
      previouslyAllocatedGrossMinor: 500_000n,
      creatorRemainingMinor: 10_000_000n,
      campaignRemainingMinor: 5_000_000n,
    });

    expect(result.grossMinor).toBe(0n);
    expect(result.allocationMinor).toBe(0n);
  });
});

describe("largestRemainder", () => {
  it("splits a pool by weight and conserves every paise", () => {
    const parts = largestRemainder(5_000_000n, [50n, 30n, 20n]);
    expect(parts).toEqual([2_500_000n, 1_500_000n, 1_000_000n]);
    expect(sumMinor(parts)).toBe(5_000_000n);
  });

  it("distributes indivisible paise deterministically", () => {
    const parts = largestRemainder(100n, [1n, 1n, 1n]);
    expect(sumMinor(parts)).toBe(100n);
    expect(parts).toEqual([34n, 33n, 33n]);
  });

  it("returns zeroes when every weight is zero", () => {
    expect(largestRemainder(100n, [0n, 0n])).toEqual([0n, 0n]);
  });

  it("conserves money across many random splits", () => {
    for (let trial = 0; trial < 500; trial += 1) {
      const pool = BigInt(Math.floor(Math.random() * 10_000_000));
      const weights = Array.from({ length: 1 + Math.floor(Math.random() * 8) }, () =>
        BigInt(Math.floor(Math.random() * 1_000)),
      );
      // All-zero weights share nothing by definition (the case above), so there is nothing to conserve.
      if (weights.every((weight) => weight === 0n)) continue;
      const parts = largestRemainder(pool, weights);
      expect(sumMinor(parts)).toBe(pool);
    }
  });
});
