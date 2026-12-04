import { describe, expect, it } from "vitest";
import { accrueEarnings, buildLeaderboard, buildViewSeries, type InsightSubmission } from "../../apps/api/src/campaign-insights";

const day = (n: number) => new Date(Date.UTC(2026, 10, n, 12));
const submission = (id: string, creatorId: string, platform: string, views: number, at: number, settled = 0): InsightSubmission => ({
  id,
  creatorId,
  platform,
  submittedAt: day(at),
  views: BigInt(views),
  settledMinor: BigInt(settled),
});
const rules = { ratePerThousandMinor: 10_000n, perSubmissionCapMinor: 500_000n, perCreatorCapMinor: null, minimumEligibleViews: 1_000 };

describe("approved earnings", () => {
  it("applies the rate, the minimum views and the per-post cap", () => {
    const { rows, accruedMinor } = accrueEarnings(
      [submission("a", "c1", "INSTAGRAM", 20_000, 1), submission("b", "c2", "YOUTUBE", 999, 2), submission("c", "c3", "YOUTUBE", 900_000, 3)],
      rules,
      { rewardBudgetMinor: 10_000_000n, allocatedMinor: 0n },
    );
    expect(rows.map((row) => row.earnedMinor)).toEqual([200_000n, 0n, 500_000n]);
    expect(accruedMinor).toBe(700_000n);
  });

  it("never lets total earnings exceed the budget, in settlement order", () => {
    const { rows, accruedMinor } = accrueEarnings(
      [submission("late", "c2", "YOUTUBE", 50_000, 9), submission("early", "c1", "INSTAGRAM", 50_000, 1)],
      rules,
      { rewardBudgetMinor: 600_000n, allocatedMinor: 0n },
    );
    expect(rows.map((row) => [row.id, row.earnedMinor])).toEqual([["early", 500_000n], ["late", 100_000n]]);
    expect(accruedMinor).toBe(600_000n);
  });

  it("counts what is already settled and only accrues the difference", () => {
    const { rows, settledMinor, accruedMinor } = accrueEarnings([submission("a", "c1", "INSTAGRAM", 30_000, 1, 200_000)], rules, { rewardBudgetMinor: 1_000_000n, allocatedMinor: 200_000n });
    expect(rows[0]!.accruedMinor).toBe(100_000n);
    expect(rows[0]!.earnedMinor).toBe(300_000n);
    expect(settledMinor + accruedMinor).toBe(300_000n);
  });

  it("respects a per-creator cap across posts", () => {
    const { rows } = accrueEarnings(
      [submission("a", "c1", "INSTAGRAM", 40_000, 1), submission("b", "c1", "YOUTUBE", 40_000, 2)],
      { ...rules, perCreatorCapMinor: 500_000n },
      { rewardBudgetMinor: 10_000_000n, allocatedMinor: 0n },
    );
    expect(rows.map((row) => row.earnedMinor)).toEqual([400_000n, 100_000n]);
  });

  it("accrues nothing once the budget is fully allocated", () => {
    const { accruedMinor } = accrueEarnings([submission("a", "c1", "INSTAGRAM", 40_000, 1)], rules, { rewardBudgetMinor: 500_000n, allocatedMinor: 500_000n });
    expect(accruedMinor).toBe(0n);
  });
});

describe("leaderboard", () => {
  const earned = (id: string, creatorId: string, views: number, earnedMinor: number) => ({ ...submission(id, creatorId, "INSTAGRAM", views, 1), accruedMinor: BigInt(earnedMinor), earnedMinor: BigInt(earnedMinor) });

  it("ranks by earnings, then views, and sums a creator's posts", () => {
    const board = buildLeaderboard([earned("1", "amy", 10_000, 100), earned("2", "bo", 90_000, 300), earned("3", "amy", 30_000, 250), earned("4", "cy", 95_000, 300)]);
    expect(board.map((row) => [row.rank, row.creatorId, row.earnedMinor, row.submissions])).toEqual([
      [1, "amy", 350n, 2],
      [2, "cy", 300n, 1],
      [3, "bo", 300n, 1],
    ]);
  });

  it("drops creators with no verified views and honours the limit", () => {
    const board = buildLeaderboard([earned("1", "zero", 0, 0), ...Array.from({ length: 14 }, (_, index) => earned(`p${index}`, `c${index}`, 1_000 + index, index))], 10);
    expect(board).toHaveLength(10);
    expect(board.some((row) => row.creatorId === "zero")).toBe(false);
  });
});

describe("view series", () => {
  it("is cumulative per day, split by platform, and never goes down", () => {
    const points = buildViewSeries(
      [
        { submissionId: "a", platform: "INSTAGRAM", observedAt: day(1), value: 1_000n },
        { submissionId: "a", platform: "INSTAGRAM", observedAt: day(3), value: 5_000n },
        { submissionId: "a", platform: "INSTAGRAM", observedAt: day(4), value: 4_000n },
        { submissionId: "b", platform: "YOUTUBE", observedAt: day(2), value: 700n },
      ],
      day(1),
      day(4),
    );
    expect(points.map((point) => point.total)).toEqual([1_000, 1_700, 5_700, 5_700]);
    expect(points[1]!.platforms).toEqual({ INSTAGRAM: 1_000, YOUTUBE: 700 });
    expect(points.map((point) => point.date)).toEqual(["2026-11-01", "2026-11-02", "2026-11-03", "2026-11-04"]);
  });

  it("returns zeros before the first reading", () => {
    const points = buildViewSeries([{ submissionId: "a", platform: "TIKTOK", observedAt: day(3), value: 10n }], day(1), day(3));
    expect(points.map((point) => point.total)).toEqual([0, 0, 10]);
  });
});
