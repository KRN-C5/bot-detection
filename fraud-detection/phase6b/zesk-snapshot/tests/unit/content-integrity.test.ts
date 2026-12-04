import { describe, expect, it } from "vitest";
import { analyseGrowth, creatorStatus, engagementRate, runIntegrity, type IntegrityInput, type Reading } from "../../packages/integrations/src/integrity";
import { syncIntervalMs } from "../../packages/database/src/content";

const HOUR = 3_600_000;
const start = new Date("2026-11-01T00:00:00.000Z");
const at = (hours: number) => new Date(start.getTime() + hours * HOUR);
const readings = (pairs: Array<[number, number]>): Reading[] => pairs.map(([hours, value]) => ({ at: at(hours), value }));

function input(partial: Partial<IntegrityInput> = {}): IntegrityInput {
  return {
    now: at(24 * 20),
    submission: { platform: "YOUTUBE", canonicalUrl: "https://www.youtube.com/watch?v=abcdefghijk", externalContentId: "abcdefghijk", submittedAt: at(2), publishedAt: at(1), reviewStatus: "PENDING_REVIEW", verificationStatus: "VERIFIED", caption: "My clip #zesk @brand", held: false, escalated: false, lastDecision: null },
    campaign: { startsAt: at(-24), endsAt: at(24 * 30), platforms: ["YOUTUBE"], requiredHashtags: ["#zesk"], requiredMentions: ["@brand"], minimumEligibleViews: 1000, remainingBudgetMinor: 5_000_00n, memberActive: true },
    creator: { accountActive: true },
    video: { availability: "AVAILABLE", embeddable: true, title: "My clip", authorName: "priya", authorUrl: "https://www.youtube.com/@priya", durationSeconds: 30 },
    social: { handle: "@Priya", ownershipVerifiedAt: at(-100) },
    series: { views: readings([[10, 2_000], [40, 6_000], [80, 9_000], [130, 12_000]]), likes: [], comments: [], shares: [], saves: [] },
    baselines: { creatorMedianViews: 9_000, creatorPosts: 5, campaignMedianEngagement: null, campaignPosts: 0 },
    openFraudCase: false,
    canFetchMetadata: true,
    ...partial,
  };
}
const stateOf = (result: ReturnType<typeof runIntegrity>, key: string) => result.checks.find((check) => check.key === key)!.state;

describe("engagement rate", () => {
  it("counts only what was measured and names its basis", () => {
    const summary = engagementRate({ views: 10_000, likes: 400, comments: 100, shares: null, saves: null });
    expect(summary).toMatchObject({ ratePercent: 5, interactions: 500, basis: ["likes", "comments"], reason: "OK" });
  });
  it("never divides by zero views", () => {
    expect(engagementRate({ views: 0, likes: 5, comments: null, shares: null, saves: null })).toMatchObject({ ratePercent: null, reason: "ZERO_VIEWS" });
  });
  it("treats missing interactions as unavailable, not zero", () => {
    expect(engagementRate({ views: 5_000, likes: null, comments: null, shares: null, saves: null })).toMatchObject({ ratePercent: null, interactions: null, reason: "NO_INTERACTIONS" });
    expect(engagementRate({ views: null, likes: 10, comments: null, shares: null, saves: null }).reason).toBe("NO_VIEWS");
  });
  it("a measured zero is a real zero", () => {
    expect(engagementRate({ views: 1_000, likes: 0, comments: null, shares: null, saves: null })).toMatchObject({ ratePercent: 0, reason: "OK" });
  });
});

describe("view growth", () => {
  it("needs three readings", () => {
    expect(analyseGrowth(readings([[1, 10], [5, 20]]), start, 1000).state).toBe("TOO_FEW");
  });
  it("accepts steady growth", () => {
    expect(analyseGrowth(readings([[10, 2_000], [40, 6_000], [80, 9_000], [130, 12_000]]), start, 1000).state).toBe("OK");
  });
  it("does not flag a post that takes off in its first two days", () => {
    // Legitimately viral: slow start, then 400K views inside 40 hours of publication.
    expect(analyseGrowth(readings([[4, 500], [12, 1_500], [24, 4_000], [40, 400_000]]), start, 1000).state).toBe("OK");
  });
  it("flags a sharp jump long after publication", () => {
    const result = analyseGrowth(readings([[24, 5_000], [72, 8_000], [120, 10_000], [168, 11_000], [172, 300_000]]), start, 1000);
    expect(result.state).toBe("SPIKE");
    expect(result.evidence.some(([label]) => label === "Multiple")).toBe(true);
  });
  it("flags a reading that went down", () => {
    expect(analyseGrowth(readings([[10, 5_000], [40, 9_000], [80, 7_000]]), start, 1000).state).toBe("DROP");
  });
});

describe("integrity rules", () => {
  it("clean post: low risk, nothing needing attention, no probability anywhere", () => {
    const result = runIntegrity(input());
    expect(result.classification).toBe("LOW");
    expect(result.signals).toEqual([]);
    expect(result.attentionCount).toBe(0);
    expect(stateOf(result, "ownership")).toBe("PASSED");
    expect(stateOf(result, "hashtags")).toBe("PASSED");
    expect(JSON.stringify(result)).not.toMatch(/probab|%\s*likely|bot/i);
  });

  it("reports insufficient data instead of low risk when there are too few readings", () => {
    const result = runIntegrity(input({ series: { views: readings([[10, 2_000]]), likes: [], comments: [], shares: [], saves: [] } }));
    expect(result.classification).toBe("INSUFFICIENT_DATA");
    expect(stateOf(result, "growth")).toBe("UNAVAILABLE");
  });

  it("never marks an unanswerable check as passed", () => {
    const result = runIntegrity(input({ video: null, social: null, canFetchMetadata: false, submission: { ...input().submission, caption: null } }));
    expect(stateOf(result, "availability")).toBe("UNAVAILABLE");
    expect(stateOf(result, "ownership")).toBe("UNAVAILABLE");
    expect(stateOf(result, "hashtags")).toBe("UNAVAILABLE");
    expect(stateOf(result, "engagement")).toBe("UNAVAILABLE");
    expect(result.missing).toEqual(expect.arrayContaining(["Platform metadata", "Creator account ownership", "Engagement readings", "Post caption"]));
  });

  it("one signal is moderate; two are high", () => {
    const mismatch = runIntegrity(input({ social: { handle: "someone_else", ownershipVerifiedAt: null } }));
    expect(mismatch.classification).toBe("MODERATE");
    expect(stateOf(mismatch, "ownership")).toBe("WARNING");
    const two = runIntegrity(input({ social: { handle: "someone_else", ownershipVerifiedAt: null }, series: { ...input().series, views: readings([[10, 5_000], [40, 9_000], [80, 7_000]]) } }));
    expect(two.classification).toBe("HIGH");
    expect(two.signals.map((signal) => signal.key).sort()).toEqual(["growth_drop", "ownership"]);
  });

  it("a removed post fails availability and is high risk", () => {
    const result = runIntegrity(input({ video: { ...input().video!, availability: "UNAVAILABLE" } }));
    expect(stateOf(result, "availability")).toBe("FAILED");
    expect(result.classification).toBe("HIGH");
  });

  it("a demo post with no real video is not a finding", () => {
    const result = runIntegrity(input({ demo: true, video: null }));
    expect(stateOf(result, "availability")).toBe("NOT_APPLICABLE");
    expect(result.signals).toEqual([]);
  });

  it("holds and open cases ask for manual review", () => {
    expect(runIntegrity(input({ submission: { ...input().submission, held: true } })).classification).toBe("MANUAL_REVIEW");
    const open = runIntegrity(input({ openFraudCase: true }));
    expect(open.classification).toBe("MANUAL_REVIEW");
    expect(stateOf(open, "payout")).toBe("FAILED");
  });

  it("payout eligibility follows approval, the minimum and the budget", () => {
    expect(stateOf(runIntegrity(input()), "payout")).toBe("PENDING");
    const approved = { ...input().submission, reviewStatus: "APPROVED" };
    expect(stateOf(runIntegrity(input({ submission: approved })), "payout")).toBe("PASSED");
    expect(stateOf(runIntegrity(input({ submission: approved, campaign: { ...input().campaign, minimumEligibleViews: 50_000 } })), "payout")).toBe("WARNING");
    expect(stateOf(runIntegrity(input({ submission: approved, campaign: { ...input().campaign, remainingBudgetMinor: 0n } })), "payout")).toBe("WARNING");
    expect(stateOf(runIntegrity(input({ submission: { ...approved, reviewStatus: "REJECTED" } })), "payout")).toBe("FAILED");
  });

  it("compares engagement with the campaign only when there is a baseline", () => {
    const series = { ...input().series, likes: readings([[130, 12]]) };
    expect(stateOf(runIntegrity(input({ series })), "engagement")).toBe("PASSED");
    const flagged = runIntegrity(input({ series, baselines: { ...input().baselines, campaignMedianEngagement: 0.05, campaignPosts: 12 } }));
    expect(stateOf(flagged, "engagement")).toBe("WARNING");
  });

  it("far above the creator's own history is a prompt to look, not a failure", () => {
    const result = runIntegrity(input({ baselines: { ...input().baselines, creatorMedianViews: 300 } }));
    expect(stateOf(result, "activity")).toBe("WARNING");
    expect(result.classification).toBe("MODERATE");
  });
});

describe("creator-facing status", () => {
  it("maps internal states to plain ones", () => {
    expect(creatorStatus({ reviewStatus: "VERIFICATION_REQUIRED", verificationStatus: "PENDING", clarificationOpen: false })).toBe("UNDER_REVIEW");
    expect(creatorStatus({ reviewStatus: "PENDING_REVIEW", verificationStatus: "VERIFIED", clarificationOpen: false })).toBe("VERIFIED");
    expect(creatorStatus({ reviewStatus: "PENDING_REVIEW", verificationStatus: "VERIFIED", clarificationOpen: true })).toBe("NEEDS_ATTENTION");
    expect(creatorStatus({ reviewStatus: "APPROVED", verificationStatus: "VERIFIED", clarificationOpen: true })).toBe("APPROVED");
    expect(creatorStatus({ reviewStatus: "INVALIDATED", verificationStatus: "VERIFIED", clarificationOpen: false })).toBe("REJECTED");
  });
});

describe("sync cadence", () => {
  const now = at(0);
  it("is fastest for an approved post inside its tracking window with a statistics source", () => {
    expect(syncIntervalMs({ reviewStatus: "APPROVED", trackingEndsAt: at(48), hasStats: true, now })).toBe(HOUR);
    expect(syncIntervalMs({ reviewStatus: "APPROVED", trackingEndsAt: at(48), hasStats: false, now })).toBe(12 * HOUR);
    expect(syncIntervalMs({ reviewStatus: "APPROVED", trackingEndsAt: at(-48), hasStats: true, now })).toBe(7 * 24 * HOUR);
  });
  it("never syncs closed posts", () => {
    expect(syncIntervalMs({ reviewStatus: "REJECTED", trackingEndsAt: null, hasStats: true, now })).toBeNull();
  });
});
