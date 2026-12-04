import { describe, expect, it } from "vitest";
import {
  buildPayoutTimeline,
  reconcilePayoutTimeline,
  type TimelineEarningInput,
  type TimelineRoundInput,
  type TimelineWithdrawalInput,
} from "../../packages/financial-engine/src/payout-timeline.js";

const day = 86_400_000;
const t0 = new Date("2026-11-01T06:00:00Z");
const at = (days: number) => new Date(t0.getTime() + days * day);

function earning(id: string, status: string, netMinor: bigint, campaignId = "cmp_a", createdDays = 0): TimelineEarningInput {
  return { id, status, netMinor, campaignId, campaignTitle: `Campaign ${campaignId}`, createdAt: at(createdDays) };
}

function withdrawal(id: string, status: string, amountMinor: bigint, requestedDays = 10, completedDays: number | null = null): TimelineWithdrawalInput {
  return {
    id,
    status,
    amountMinor,
    requestedAt: at(requestedDays),
    completedAt: completedDays === null ? null : at(completedDays),
    providerReference: status === "SUCCEEDED" ? `sandbox_payout_${id}` : null,
    accountMask: "XXXX1234",
  };
}

const rounds: TimelineRoundInput[] = [
  { id: "rnd_a1", campaignId: "cmp_a", roundNumber: 1, status: "CLOSED", closedAt: at(2), createdAt: at(1) },
  { id: "rnd_b1", campaignId: "cmp_b", roundNumber: 1, status: "POSTED", closedAt: at(5), createdAt: at(4) },
];

/** Every source id across all stages and the returned list, for the no-double-count checks. */
function allSourceIds(timeline: ReturnType<typeof buildPayoutTimeline>): string[] {
  return [
    ...timeline.stages.queued.items,
    ...timeline.stages.arriving.items,
    ...timeline.stages.received.items,
    ...timeline.returned,
  ].flatMap((item) => item.sourceIds);
}

describe("payout timeline stage mapping", () => {
  const earnings = [
    earning("ern_avail", "AVAILABLE", 900_000n, "cmp_a"),
    earning("ern_sched_1", "PENDING_SETTLEMENT", 400_000n, "cmp_b", 4),
    earning("ern_sched_2", "PENDING_SETTLEMENT", 100_000n, "cmp_b", 4),
    earning("ern_track", "TRACKING", 50_000n, "cmp_c", 6),
    earning("ern_hold", "ON_HOLD", 70_000n, "cmp_d"),
    earning("ern_rev", "REVERSED", 30_000n, "cmp_d"),
    earning("ern_none", "NOT_ELIGIBLE", 10_000n, "cmp_d"),
  ];
  const withdrawals = [
    withdrawal("wd_done", "SUCCEEDED", 300_000n, 8, 8),
    withdrawal("wd_flight", "PROCESSING", 200_000n, 12),
    withdrawal("wd_req", "REQUESTED", 50_000n, 13),
    withdrawal("wd_failed", "FAILED", 120_000n, 9),
  ];
  const timeline = buildPayoutTimeline({ earnings, rounds, withdrawals });

  it("puts each record in exactly one place", () => {
    const ids = allSourceIds(timeline);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("never counts wallet-available earnings as a stage (they reappear as withdrawals)", () => {
    expect(allSourceIds(timeline)).not.toContain("ern_avail");
  });

  it("excludes held, reversed, and ineligible earnings", () => {
    const ids = allSourceIds(timeline);
    expect(ids).not.toContain("ern_hold");
    expect(ids).not.toContain("ern_rev");
    expect(ids).not.toContain("ern_none");
  });

  it("groups pending-settlement earnings under their posted round and keeps accruing separate", () => {
    const queued = timeline.stages.queued;
    const scheduled = queued.items.find((item) => item.id === "round:rnd_b1");
    expect(scheduled?.state).toBe("scheduled");
    expect(scheduled?.amountMinor).toBe(500_000n);
    expect(scheduled?.sourceIds.sort()).toEqual(["ern_sched_1", "ern_sched_2"]);
    const accruing = queued.items.find((item) => item.state === "accumulating");
    expect(accruing?.amountMinor).toBe(50_000n);
    expect(queued.totalMinor).toBe(550_000n);
  });

  it("puts a completed withdrawal only in Received, an in-flight one only in Arriving", () => {
    expect(timeline.stages.received.items.map((item) => item.id)).toEqual(["wd_done"]);
    expect(timeline.stages.received.totalMinor).toBe(300_000n);
    expect(timeline.stages.arriving.items.map((item) => item.id).sort()).toEqual(["wd_flight", "wd_req"]);
    expect(timeline.stages.arriving.items.find((item) => item.id === "wd_req")?.state).toBe("initiated");
    expect(timeline.stages.arriving.items.find((item) => item.id === "wd_flight")?.state).toBe("in_transit");
    expect(timeline.stages.arriving.totalMinor).toBe(250_000n);
  });

  it("lists failed withdrawals as returned without adding them to any stage total", () => {
    expect(timeline.returned.map((item) => item.id)).toEqual(["wd_failed"]);
    const stageTotal =
      timeline.stages.queued.totalMinor + timeline.stages.arriving.totalMinor + timeline.stages.received.totalMinor;
    expect(stageTotal).toBe(550_000n + 250_000n + 300_000n);
  });

  it("stage totals equal the sum of their items", () => {
    for (const stage of Object.values(timeline.stages)) {
      expect(stage.totalMinor).toBe(stage.items.reduce((total, item) => total + item.amountMinor, 0n));
    }
  });

  it("ignores duplicate input rows instead of counting them twice", () => {
    const doubled = buildPayoutTimeline({
      earnings: [...earnings, earnings[1]!],
      rounds,
      withdrawals: [...withdrawals, withdrawals[0]!],
    });
    expect(doubled.stages.queued.totalMinor).toBe(timeline.stages.queued.totalMinor);
    expect(doubled.stages.received.totalMinor).toBe(timeline.stages.received.totalMinor);
  });

  it("a withdrawal moving from Arriving to Received is counted once at every point", () => {
    const before = buildPayoutTimeline({ earnings: [], rounds, withdrawals: [withdrawal("wd_x", "PROCESSING", 80_000n)] });
    const after = buildPayoutTimeline({ earnings: [], rounds, withdrawals: [withdrawal("wd_x", "SUCCEEDED", 80_000n, 10, 11)] });
    expect(before.stages.arriving.totalMinor + before.stages.received.totalMinor).toBe(80_000n);
    expect(after.stages.arriving.totalMinor + after.stages.received.totalMinor).toBe(80_000n);
    expect(after.stages.arriving.items).toHaveLength(0);
  });

  it("an earning leaves Queued once its round is released", () => {
    const released = buildPayoutTimeline({
      earnings: [earning("ern_sched_1", "AVAILABLE", 400_000n, "cmp_b", 4)],
      rounds: [{ ...rounds[1]!, status: "CLOSED" }],
      withdrawals: [],
    });
    expect(released.stages.queued.totalMinor).toBe(0n);
  });
});

describe("payout timeline date filter", () => {
  const withdrawals = [
    withdrawal("wd_early", "SUCCEEDED", 100_000n, 1, 1),
    withdrawal("wd_late", "SUCCEEDED", 200_000n, 20, 21),
  ];

  it("filters by the stage date and recomputes totals", () => {
    const timeline = buildPayoutTimeline({ earnings: [], rounds, withdrawals, range: { from: at(10), to: at(30) } });
    expect(timeline.stages.received.items.map((item) => item.id)).toEqual(["wd_late"]);
    expect(timeline.stages.received.totalMinor).toBe(200_000n);
  });

  it("places a received withdrawal on its completion date, not its request date", () => {
    const timeline = buildPayoutTimeline({
      earnings: [],
      rounds,
      withdrawals: [withdrawal("wd_edge", "SUCCEEDED", 5_000n, 9, 11)],
      range: { from: at(10), to: at(12) },
    });
    expect(timeline.stages.received.totalMinor).toBe(5_000n);
  });
});

describe("payout timeline reconciliation", () => {
  it("matches the ledger when scheduled earnings equal pending + held and arriving equals payable", () => {
    const timeline = buildPayoutTimeline({
      earnings: [earning("e1", "PENDING_SETTLEMENT", 500_000n, "cmp_b"), earning("e2", "TRACKING", 9_000n, "cmp_c")],
      rounds,
      withdrawals: [withdrawal("w1", "PROCESSING", 40_000n)],
    });
    const result = reconcilePayoutTimeline(timeline, { pendingMinor: 500_000n, heldMinor: 0n, processingMinor: 40_000n });
    expect(result.matches).toBe(true);
    expect(result.scheduledMinor).toBe(500_000n);
  });

  it("flags a stage that disagrees with the ledger", () => {
    const timeline = buildPayoutTimeline({
      earnings: [earning("e1", "PENDING_SETTLEMENT", 500_000n, "cmp_b")],
      rounds,
      withdrawals: [],
    });
    const result = reconcilePayoutTimeline(timeline, { pendingMinor: 400_000n, heldMinor: 0n, processingMinor: 0n });
    expect(result.matches).toBe(false);
    expect(result.differences).toEqual(["queued"]);
  });
});
