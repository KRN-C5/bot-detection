import { describe, expect, it } from "vitest";
import { buildCreatorAnalytics, dayKey, startOfDay } from "../../apps/api/src/analytics.js";

// 10:00 IST on the given day.
const ist = (key: string, hour = 10) => new Date(startOfDay(key).getTime() + hour * 3_600_000);

const submissions = [
  { id: "s_yt", platform: "YOUTUBE", submittedAt: ist("2026-11-01"), reviewStatus: "APPROVED", verificationStatus: "VERIFIED" },
  { id: "s_ig", platform: "INSTAGRAM", submittedAt: ist("2026-11-02"), reviewStatus: "PENDING_REVIEW", verificationStatus: "VERIFIED" },
  { id: "s_unv", platform: "YOUTUBE", submittedAt: ist("2026-11-03"), reviewStatus: "VERIFICATION_REQUIRED", verificationStatus: "PENDING" },
];

const snapshots = [
  { submissionId: "s_yt", metricName: "views", metricValue: 1_000n, observedAt: ist("2026-10-30") },
  { submissionId: "s_yt", metricName: "views", metricValue: 4_000n, observedAt: ist("2026-11-02") },
  { submissionId: "s_yt", metricName: "views", metricValue: 4_000n, observedAt: ist("2026-11-03") },
  { submissionId: "s_ig", metricName: "views", metricValue: 500n, observedAt: ist("2026-11-03") },
  // Unverified evidence never counts.
  { submissionId: "s_unv", metricName: "views", metricValue: 99_999n, observedAt: ist("2026-11-03") },
];

const earnings = [
  { amountMinor: 30_000n, effectiveAt: ist("2026-11-04"), submissionId: "s_yt" },
  { amountMinor: 5_000n, effectiveAt: ist("2026-11-04"), submissionId: "s_ig" },
];

describe("creator analytics", () => {
  const result = buildCreatorAnalytics({ submissions, snapshots, earnings, from: "2026-11-01", to: "2026-11-05" });
  const day = (key: string) => result.days.find((entry) => entry.date === key)!;

  it("builds one row per day in the range", () => {
    expect(result.days.map((entry) => entry.date)).toEqual([
      "2026-11-01",
      "2026-11-02",
      "2026-11-03",
      "2026-11-04",
      "2026-11-05",
    ]);
  });

  it("turns cumulative readings into growth, using readings from before the range", () => {
    expect(day("2026-11-02").views).toBe(3_000);
    expect(result.totals.views).toBe(3_000 + 500);
  });

  it("separates a measured zero from a day with no reading", () => {
    expect(day("2026-11-01").views).toBeNull();
    expect(day("2026-11-03").views).toBe(500); // youtube grew 0, instagram first reading 500
    expect(day("2026-11-05").views).toBeNull();
  });

  it("marks metrics with no evidence as unavailable", () => {
    expect(result.available.views).toBe(true);
    expect(result.available.likes).toBe(false);
    expect(result.totals.likes).toBeNull();
  });

  it("counts earnings from ledger allocations and submissions by day", () => {
    expect(day("2026-11-04").earnedMinor).toBe("35000");
    expect(result.totals.earnedMinor).toBe("35000");
    expect(result.totals.submissions).toBe(3);
    expect(result.totals.approved).toBe(1);
  });

  it("filters every series by platform", () => {
    const youtube = buildCreatorAnalytics({
      submissions,
      snapshots,
      earnings,
      from: "2026-11-01",
      to: "2026-11-05",
      platform: "YOUTUBE",
    });
    expect(youtube.totals.views).toBe(3_000);
    expect(youtube.totals.earnedMinor).toBe("30000");
    expect(youtube.totals.submissions).toBe(2);
    expect(youtube.platforms).toEqual(["INSTAGRAM", "YOUTUBE"]);
  });

  it("buckets days in India Standard Time", () => {
    // 20:00 UTC on 1 Nov is 01:30 IST on 2 Nov.
    expect(dayKey(new Date("2026-11-01T20:00:00Z"))).toBe("2026-11-02");
  });
});
