/**
 * Creator payout timeline.
 *
 * Maps the creator's real records onto three plain-language stages:
 *
 *   Queued    earnings that exist but have not reached the wallet yet.
 *             "accumulating" = TRACKING / ACCRUED earnings (still being measured);
 *             "scheduled"    = PENDING_SETTLEMENT earnings allocated in a payout round
 *                              that is posted and waiting for release.
 *   Arriving  withdrawals the creator started that have not completed
 *             (REQUESTED / UNDER_REVIEW = "initiated", PROCESSING = "in transit").
 *   Received  withdrawals that completed (SUCCEEDED) — the money reached the bank.
 *
 * What is deliberately NOT a stage, so no rupee is counted twice:
 *   - AVAILABLE earnings: they are already in the wallet (ledger 2120). Once withdrawn,
 *     that same money shows up as a withdrawal; counting both would double count it.
 *   - ON_HOLD earnings: held under review (ledger 2110), reported as a balance.
 *   - NOT_ELIGIBLE / REVERSED earnings: never payable.
 *   - FAILED / REVERSED / CANCELLED withdrawals: the reservation was returned to the
 *     available balance; they are listed as "returned" with no stage total.
 *
 * Every source record lands in at most one place. The function is pure so it can be
 * tested without a database; the API feeds it rows from Prisma.
 */

export type TimelineStageKey = "queued" | "arriving" | "received";
export type TimelineItemState = "accumulating" | "scheduled" | "initiated" | "in_transit" | "arrived";

export interface TimelineEarningInput {
  id: string;
  status: string;
  netMinor: bigint;
  campaignId: string;
  campaignTitle: string | null;
  createdAt: Date;
}

export interface TimelineRoundInput {
  id: string;
  campaignId: string;
  roundNumber: number;
  status: string;
  closedAt: Date | null;
  createdAt: Date;
}

export interface TimelineWithdrawalInput {
  id: string;
  status: string;
  amountMinor: bigint;
  requestedAt: Date;
  completedAt: Date | null;
  providerReference: string | null;
  accountMask: string | null;
}

export interface TimelineItem {
  /** Stable id for the row: the withdrawal id, or `round:<id>` / `accruing:<campaignId>` for earnings groups. */
  id: string;
  stage: TimelineStageKey;
  state: TimelineItemState;
  amountMinor: bigint;
  /** The date that places the item on the timeline (posted, requested, or completed). */
  date: Date;
  title: string;
  detail: string;
  sourceType: "EARNING" | "WITHDRAWAL";
  sourceIds: string[];
}

export interface TimelineStage {
  key: TimelineStageKey;
  totalMinor: bigint;
  items: TimelineItem[];
}

export interface PayoutTimeline {
  stages: Record<TimelineStageKey, TimelineStage>;
  returned: TimelineItem[];
}

export interface TimelineRange {
  from?: Date | null;
  to?: Date | null;
}

const QUEUED_ACCUMULATING = new Set(["TRACKING", "ACCRUED"]);
const QUEUED_SCHEDULED = new Set(["PENDING_SETTLEMENT"]);
const ARRIVING_INITIATED = new Set(["REQUESTED", "UNDER_REVIEW"]);
const ARRIVING_TRANSIT = new Set(["PROCESSING"]);
const RECEIVED = new Set(["SUCCEEDED"]);
const RETURNED = new Set(["FAILED", "REVERSED", "CANCELLED"]);

function inRange(date: Date, range: TimelineRange): boolean {
  if (range.from && date < range.from) return false;
  if (range.to && date > range.to) return false;
  return true;
}

function sum(items: TimelineItem[]): bigint {
  return items.reduce((total, item) => total + item.amountMinor, 0n);
}

export function buildPayoutTimeline(input: {
  earnings: TimelineEarningInput[];
  rounds: TimelineRoundInput[];
  withdrawals: TimelineWithdrawalInput[];
  range?: TimelineRange;
}): PayoutTimeline {
  const range = input.range ?? {};
  const queued: TimelineItem[] = [];
  const arriving: TimelineItem[] = [];
  const received: TimelineItem[] = [];
  const returned: TimelineItem[] = [];

  // A PENDING_SETTLEMENT earning belongs to the campaign's latest posted round, because
  // releasing a round moves every pending earning of that creator and campaign at once.
  const postedRoundByCampaign = new Map<string, TimelineRoundInput>();
  for (const round of input.rounds) {
    if (round.status !== "POSTED") continue;
    const current = postedRoundByCampaign.get(round.campaignId);
    if (!current || round.roundNumber > current.roundNumber) postedRoundByCampaign.set(round.campaignId, round);
  }

  const groups = new Map<string, { item: TimelineItem; earliest: Date }>();
  const seenEarnings = new Set<string>();
  for (const earning of input.earnings) {
    if (seenEarnings.has(earning.id)) continue;
    seenEarnings.add(earning.id);
    if (earning.netMinor <= 0n) continue;

    const scheduled = QUEUED_SCHEDULED.has(earning.status);
    const accumulating = QUEUED_ACCUMULATING.has(earning.status);
    if (!scheduled && !accumulating) continue;

    const round = scheduled ? postedRoundByCampaign.get(earning.campaignId) : undefined;
    const date = round?.closedAt ?? round?.createdAt ?? earning.createdAt;
    if (!inRange(date, range)) continue;

    const key = scheduled
      ? round
        ? `round:${round.id}`
        : `settling:${earning.campaignId}`
      : `accruing:${earning.campaignId}`;
    const campaign = earning.campaignTitle ?? "Campaign";
    const existing = groups.get(key);
    if (existing) {
      existing.item.amountMinor += earning.netMinor;
      existing.item.sourceIds.push(earning.id);
      if (earning.createdAt < existing.earliest) existing.earliest = earning.createdAt;
      continue;
    }
    const item: TimelineItem = {
      id: key,
      stage: "queued",
      state: scheduled ? "scheduled" : "accumulating",
      amountMinor: earning.netMinor,
      date,
      title: campaign,
      detail: scheduled
        ? round
          ? `Payout round ${round.roundNumber} is posted and waiting for release to your wallet.`
          : "Calculated and waiting for the payout round to be released."
        : "Still being measured. The amount can change until the campaign settles.",
      sourceType: "EARNING",
      sourceIds: [earning.id],
    };
    groups.set(key, { item, earliest: earning.createdAt });
    queued.push(item);
  }

  const seenWithdrawals = new Set<string>();
  for (const withdrawal of input.withdrawals) {
    if (seenWithdrawals.has(withdrawal.id)) continue;
    seenWithdrawals.add(withdrawal.id);
    const to = withdrawal.accountMask ? ` to ${withdrawal.accountMask}` : "";
    const base = {
      id: withdrawal.id,
      amountMinor: withdrawal.amountMinor,
      sourceType: "WITHDRAWAL" as const,
      sourceIds: [withdrawal.id],
    };

    if (RECEIVED.has(withdrawal.status)) {
      const date = withdrawal.completedAt ?? withdrawal.requestedAt;
      if (!inRange(date, range)) continue;
      received.push({
        ...base,
        stage: "received",
        state: "arrived",
        date,
        title: `Withdrawal${to}`,
        detail: withdrawal.providerReference
          ? `Completed. Reference ${withdrawal.providerReference}.`
          : "Completed.",
      });
    } else if (ARRIVING_INITIATED.has(withdrawal.status) || ARRIVING_TRANSIT.has(withdrawal.status)) {
      if (!inRange(withdrawal.requestedAt, range)) continue;
      const transit = ARRIVING_TRANSIT.has(withdrawal.status);
      arriving.push({
        ...base,
        stage: "arriving",
        state: transit ? "in_transit" : "initiated",
        date: withdrawal.requestedAt,
        title: `Withdrawal${to}`,
        detail: transit
          ? "Sent to the payout provider. It leaves your balance now and lands in your bank next."
          : "Requested and waiting for review before it is sent.",
      });
    } else if (RETURNED.has(withdrawal.status)) {
      if (!inRange(withdrawal.requestedAt, range)) continue;
      returned.push({
        ...base,
        stage: "arriving",
        state: "initiated",
        date: withdrawal.requestedAt,
        title: `Withdrawal${to}`,
        detail: "Did not complete. The amount went back to your available balance.",
      });
    }
  }

  const byDateDesc = (a: TimelineItem, b: TimelineItem) => b.date.getTime() - a.date.getTime();
  queued.sort(byDateDesc);
  arriving.sort(byDateDesc);
  received.sort(byDateDesc);
  returned.sort(byDateDesc);

  return {
    stages: {
      queued: { key: "queued", totalMinor: sum(queued), items: queued },
      arriving: { key: "arriving", totalMinor: sum(arriving), items: arriving },
      received: { key: "received", totalMinor: sum(received), items: received },
    },
    returned,
  };
}

/**
 * Cross-checks the unfiltered timeline against ledger balances. The scheduled part of
 * Queued must equal pending + held (2100 + 2110) and Arriving must equal withdrawals
 * payable (2130). A mismatch means a record and the ledger disagree; the UI says so
 * instead of showing numbers that do not add up.
 */
export function reconcilePayoutTimeline(
  timeline: PayoutTimeline,
  ledger: { pendingMinor: bigint; heldMinor: bigint; processingMinor: bigint },
): { matches: boolean; scheduledMinor: bigint; differences: string[] } {
  const scheduledMinor = timeline.stages.queued.items
    .filter((item) => item.state === "scheduled")
    .reduce((total, item) => total + item.amountMinor, 0n);
  const differences: string[] = [];
  if (scheduledMinor !== ledger.pendingMinor + ledger.heldMinor) differences.push("queued");
  if (timeline.stages.arriving.totalMinor !== ledger.processingMinor) differences.push("arriving");
  return { matches: differences.length === 0, scheduledMinor, differences };
}
