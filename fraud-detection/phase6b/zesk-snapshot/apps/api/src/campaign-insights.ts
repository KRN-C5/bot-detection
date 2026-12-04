import { cpmRulesSchema } from "@clipx/contracts";
import { prisma } from "@clipx/database";
import { calculateCpmReward } from "@clipx/reward-engine";

/**
 * Campaign insights: budget use, earnings by platform, the creator leaderboard and the
 * views time series. Everything is derived from stored records:
 *
 *   views     the latest VERIFIED metric snapshot of an approved submission
 *   settled   reward allocations already posted to the ledger
 *   accrued   what the next settlement would allocate for approved, verified views,
 *             computed with the same CPM engine and the same order settlement uses
 *
 * Rejected, withdrawn and invalidated submissions and anything under an open fraud case
 * are excluded. Self-reported numbers are never read.
 */

const DAY = 86_400_000;
const MAX_SUBMISSIONS = 5_000;

export interface InsightSubmission {
  id: string;
  creatorId: string;
  platform: string;
  submittedAt: Date;
  views: bigint;
  settledMinor: bigint;
}

export interface EarnedSubmission extends InsightSubmission {
  accruedMinor: bigint;
  earnedMinor: bigint;
}

export interface InsightRules {
  ratePerThousandMinor: bigint;
  perSubmissionCapMinor: bigint | null;
  perCreatorCapMinor: bigint | null;
  minimumEligibleViews: number;
}

/**
 * Walks approved submissions in settlement order and works out what each has earned.
 * The remaining budget and the per-creator cap shrink as it goes, so the total can
 * never exceed the campaign budget.
 */
export function accrueEarnings(
  submissions: readonly InsightSubmission[],
  rules: InsightRules,
  budget: { rewardBudgetMinor: bigint; allocatedMinor: bigint },
): { rows: EarnedSubmission[]; settledMinor: bigint; accruedMinor: bigint } {
  let campaignRemaining = budget.rewardBudgetMinor - budget.allocatedMinor;
  if (campaignRemaining < 0n) campaignRemaining = 0n;
  const creatorTotals = new Map<string, bigint>();
  for (const submission of submissions) {
    creatorTotals.set(submission.creatorId, (creatorTotals.get(submission.creatorId) ?? 0n) + submission.settledMinor);
  }

  const ordered = [...submissions].sort((a, b) => a.submittedAt.getTime() - b.submittedAt.getTime() || a.id.localeCompare(b.id));
  let settledMinor = 0n;
  let accruedMinor = 0n;
  const rows = ordered.map((submission) => {
    const creatorSoFar = creatorTotals.get(submission.creatorId) ?? 0n;
    const creatorRemaining = rules.perCreatorCapMinor === null ? campaignRemaining : rules.perCreatorCapMinor - creatorSoFar;
    let accrued = 0n;
    if (campaignRemaining > 0n && creatorRemaining > 0n) {
      const result = calculateCpmReward({
        eligibleViews: submission.views,
        ratePerThousandMinor: rules.ratePerThousandMinor,
        perSubmissionCapMinor: rules.perSubmissionCapMinor,
        previouslyAllocatedGrossMinor: submission.settledMinor,
        creatorRemainingMinor: creatorRemaining,
        campaignRemainingMinor: campaignRemaining,
        minimumEligibleViews: rules.minimumEligibleViews,
      });
      if (result.eligible && result.allocationMinor > 0n) accrued = result.allocationMinor;
    }
    campaignRemaining -= accrued;
    creatorTotals.set(submission.creatorId, creatorSoFar + accrued);
    settledMinor += submission.settledMinor;
    accruedMinor += accrued;
    return { ...submission, accruedMinor: accrued, earnedMinor: submission.settledMinor + accrued };
  });
  return { rows, settledMinor, accruedMinor };
}

export interface LeaderboardRow {
  rank: number;
  creatorId: string;
  views: bigint;
  earnedMinor: bigint;
  submissions: number;
}

/** Ranked by approved earnings, then verified views, then fewer posts (efficiency), then id for stability. */
export function buildLeaderboard(rows: readonly EarnedSubmission[], limit = 10): LeaderboardRow[] {
  const byCreator = new Map<string, { views: bigint; earnedMinor: bigint; submissions: number }>();
  for (const row of rows) {
    const entry = byCreator.get(row.creatorId) ?? { views: 0n, earnedMinor: 0n, submissions: 0 };
    entry.views += row.views;
    entry.earnedMinor += row.earnedMinor;
    entry.submissions += 1;
    byCreator.set(row.creatorId, entry);
  }
  return [...byCreator.entries()]
    .map(([creatorId, entry]) => ({ creatorId, ...entry }))
    .filter((entry) => entry.views > 0n)
    .sort(
      (a, b) =>
        (b.earnedMinor > a.earnedMinor ? 1 : b.earnedMinor < a.earnedMinor ? -1 : 0) ||
        (b.views > a.views ? 1 : b.views < a.views ? -1 : 0) ||
        a.submissions - b.submissions ||
        a.creatorId.localeCompare(b.creatorId),
    )
    .slice(0, limit)
    .map((entry, index) => ({ rank: index + 1, ...entry }));
}

export interface SeriesPoint {
  date: string;
  total: number;
  platforms: Record<string, number>;
}

/**
 * Cumulative verified views per day. For each day, every submission contributes its
 * latest snapshot on or before the end of that day.
 */
export function buildViewSeries(
  snapshots: ReadonlyArray<{ submissionId: string; platform: string; observedAt: Date; value: bigint }>,
  from: Date,
  to: Date,
): SeriesPoint[] {
  const bySubmission = new Map<string, Array<{ at: number; value: number; platform: string }>>();
  for (const snapshot of snapshots) {
    const list = bySubmission.get(snapshot.submissionId) ?? [];
    list.push({ at: snapshot.observedAt.getTime(), value: Number(snapshot.value), platform: snapshot.platform });
    bySubmission.set(snapshot.submissionId, list);
  }
  for (const list of bySubmission.values()) list.sort((a, b) => a.at - b.at);

  const points: SeriesPoint[] = [];
  const start = Date.UTC(from.getUTCFullYear(), from.getUTCMonth(), from.getUTCDate());
  const end = Date.UTC(to.getUTCFullYear(), to.getUTCMonth(), to.getUTCDate());
  const cursors = new Map<string, number>();
  for (let day = start; day <= end; day += DAY) {
    const cutoff = Math.min(day + DAY - 1, to.getTime());
    const platforms: Record<string, number> = {};
    let total = 0;
    for (const [submissionId, list] of bySubmission) {
      let index = cursors.get(submissionId) ?? -1;
      while (index + 1 < list.length && list[index + 1]!.at <= cutoff) index += 1;
      cursors.set(submissionId, index);
      if (index < 0) continue;
      const point = list[index]!;
      // Views never go down in a cumulative chart, even if a later reading was lower.
      const value = Math.max(point.value, index > 0 ? list[index - 1]!.value : 0);
      platforms[point.platform] = (platforms[point.platform] ?? 0) + value;
      total += value;
    }
    points.push({ date: new Date(day).toISOString().slice(0, 10), total, platforms });
  }
  return points;
}

export interface CampaignForInsights {
  id: string;
  rewardBudgetMinor: bigint;
  allocatedMinor: bigint;
  reservedMinor: bigint;
  startsAt: Date | null;
  endsAt: Date | null;
  activeRuleVersion: { rules: unknown; platforms: string[] } | null;
}

const cache = new Map<string, { at: number; value: unknown }>();
const CACHE_MS = 60_000;

export async function campaignInsights(campaign: CampaignForInsights, options: { rangeDays: number; platform?: string | undefined }) {
  const cacheKey = `${campaign.id}:${options.rangeDays}:${options.platform ?? "ALL"}:${campaign.allocatedMinor}`;
  const hit = cache.get(cacheKey);
  if (hit && Date.now() - hit.at < CACHE_MS) return hit.value as Awaited<ReturnType<typeof compute>>;
  const value = await compute(campaign, options);
  cache.set(cacheKey, { at: Date.now(), value });
  if (cache.size > 500) for (const [key, entry] of cache) if (Date.now() - entry.at > CACHE_MS) cache.delete(key);
  return value;
}

/**
 * Approved, verified submissions of a campaign with what each has earned. The one place
 * that decides which posts count, shared by campaign insights and the submission workspace.
 */
export async function loadEarned(campaign: CampaignForInsights) {
  const parsed = campaign.activeRuleVersion ? cpmRulesSchema.safeParse(campaign.activeRuleVersion.rules) : null;
  const rules = parsed?.success ? parsed.data : null;

  const [approved, activeCreators, allocations] = await Promise.all([
    prisma.submission.findMany({
      where: {
        campaignId: campaign.id,
        reviewStatus: "APPROVED",
        verificationStatus: "VERIFIED",
        creator: { status: "ACTIVE" },
        fraudCases: { none: { status: { in: ["OPEN", "INVESTIGATING", "HOLD_PLACED", "RESOLVED_CONFIRMED"] } } },
      },
      select: {
        id: true,
        creatorId: true,
        platform: true,
        submittedAt: true,
        snapshots: {
          where: { metricName: "views", verificationSource: { in: ["API", "MANUAL"] } },
          orderBy: { observedAt: "asc" },
          select: { observedAt: true, metricValue: true },
        },
      },
      orderBy: [{ submittedAt: "asc" }, { id: "asc" }],
      take: MAX_SUBMISSIONS,
    }),
    prisma.campaignMember.count({ where: { campaignId: campaign.id, status: "ACTIVE" } }),
    prisma.rewardAllocation.groupBy({ by: ["submissionId"], where: { campaignId: campaign.id }, _sum: { amountMinor: true } }),
  ]);

  const settledBy = new Map(allocations.map((row) => [row.submissionId, row._sum.amountMinor ?? 0n]));
  const submissions: InsightSubmission[] = approved.map((submission) => ({
    id: submission.id,
    creatorId: submission.creatorId,
    platform: submission.platform,
    submittedAt: submission.submittedAt,
    views: submission.snapshots.at(-1)?.metricValue ?? 0n,
    settledMinor: settledBy.get(submission.id) ?? 0n,
  }));

  const earned = rules
    ? accrueEarnings(
        submissions,
        {
          ratePerThousandMinor: BigInt(rules.ratePerThousandMinor),
          perSubmissionCapMinor: rules.perSubmissionCapMinor === null ? null : BigInt(rules.perSubmissionCapMinor),
          perCreatorCapMinor: rules.perCreatorCapMinor === null ? null : BigInt(rules.perCreatorCapMinor),
          minimumEligibleViews: rules.minimumEligibleViews,
        },
        campaign,
      )
    : { rows: submissions.map((row) => ({ ...row, accruedMinor: 0n, earnedMinor: row.settledMinor })), settledMinor: 0n, accruedMinor: 0n };
  return { rules, approved, activeCreators, earned };
}

const earnedCache = new Map<string, { at: number; value: Map<string, EarnedSubmission> }>();

/** Settled and accrued earnings of one post, from the same walk settlement makes. null when the post does not count. */
export async function submissionEarnings(campaign: CampaignForInsights, submissionId: string): Promise<EarnedSubmission | null> {
  const key = `${campaign.id}:${campaign.allocatedMinor}`;
  let hit = earnedCache.get(key);
  if (!hit || Date.now() - hit.at > 15_000) {
    const { earned } = await loadEarned(campaign);
    hit = { at: Date.now(), value: new Map(earned.rows.map((row) => [row.id, row])) };
    earnedCache.set(key, hit);
    if (earnedCache.size > 300) for (const [entryKey, entry] of earnedCache) if (Date.now() - entry.at > 15_000) earnedCache.delete(entryKey);
  }
  return hit.value.get(submissionId) ?? null;
}

async function compute(campaign: CampaignForInsights, options: { rangeDays: number; platform?: string | undefined }) {
  const now = new Date();
  const { rules, approved, activeCreators, earned } = await loadEarned(campaign);

  const earnedTotal = earned.settledMinor + earned.accruedMinor;
  const platformOrder = campaign.activeRuleVersion?.platforms ?? [];
  const platformKeys = [...new Set([...platformOrder, ...earned.rows.map((row) => row.platform)])];
  const platforms = platformKeys.map((platform) => {
    const rows = earned.rows.filter((row) => row.platform === platform);
    const earnedMinor = rows.reduce((sum, row) => sum + row.earnedMinor, 0n);
    const views = rows.reduce((sum, row) => sum + row.views, 0n);
    return {
      platform,
      earnedMinor: earnedMinor.toString(),
      views: views.toString(),
      submissions: rows.length,
      // Basis points of approved earnings, so the client never does money math.
      shareBps: earnedTotal > 0n ? Number((earnedMinor * 10_000n) / earnedTotal) : 0,
    };
  });

  const leaderboardRows = buildLeaderboard(earned.rows, 10);
  const creators = await prisma.user.findMany({
    where: { id: { in: leaderboardRows.map((row) => row.creatorId) } },
    select: { id: true, profile: { select: { displayName: true, avatarUrl: true } }, creatorProfile: { select: { username: true, leaderboardOptIn: true } } },
  });
  const creatorBy = new Map(creators.map((creator) => [creator.id, creator]));
  const leaderboard = leaderboardRows.map((row) => {
    const creator = creatorBy.get(row.creatorId);
    // Only creators who opted in are named. Everyone else appears as an anonymous rank.
    const named = creator?.creatorProfile?.leaderboardOptIn === true;
    return {
      rank: row.rank,
      name: named ? (creator?.profile?.displayName ?? "Creator") : `Creator ${row.creatorId.slice(-3).toUpperCase()}`,
      handle: named ? (creator?.creatorProfile?.username ?? null) : null,
      avatarUrl: named ? (creator?.profile?.avatarUrl ?? null) : null,
      anonymous: !named,
      views: row.views.toString(),
      earnedMinor: row.earnedMinor.toString(),
      submissions: row.submissions,
    };
  });

  const rangeEnd = campaign.endsAt && campaign.endsAt < now ? campaign.endsAt : now;
  const earliest = campaign.startsAt ?? approved[0]?.submittedAt ?? now;
  const rangeStart = new Date(Math.max(rangeEnd.getTime() - (options.rangeDays - 1) * DAY, Math.min(earliest.getTime(), rangeEnd.getTime())));
  const filtered = options.platform ? approved.filter((submission) => submission.platform === options.platform) : approved;
  const series = buildViewSeries(
    filtered.flatMap((submission) =>
      submission.snapshots.map((snapshot) => ({
        submissionId: submission.id,
        platform: submission.platform,
        observedAt: snapshot.observedAt,
        value: snapshot.metricValue,
      })),
    ),
    rangeStart,
    rangeEnd,
  );
  const first = series[0]?.total ?? 0;
  const last = series.at(-1)?.total ?? 0;

  const spent = campaign.allocatedMinor + earned.accruedMinor;
  const remaining = campaign.rewardBudgetMinor - spent;
  return {
    generatedAt: now.toISOString(),
    verification: "MANUAL" as const,
    budget: {
      totalMinor: campaign.rewardBudgetMinor.toString(),
      settledMinor: campaign.allocatedMinor.toString(),
      accruedMinor: earned.accruedMinor.toString(),
      spentMinor: spent.toString(),
      remainingMinor: (remaining > 0n ? remaining : 0n).toString(),
      spentBps: campaign.rewardBudgetMinor > 0n ? Number((spent * 10_000n) / campaign.rewardBudgetMinor) : 0,
    },
    payout: rules
      ? {
          ratePerThousandMinor: rules.ratePerThousandMinor,
          // The smallest payout a qualifying post can earn: the rate applied to the minimum eligible views.
          minimumPayoutMinor: ((BigInt(rules.minimumEligibleViews) * BigInt(rules.ratePerThousandMinor)) / 1000n).toString(),
          minimumEligibleViews: rules.minimumEligibleViews,
          maximumPayoutMinor: rules.perSubmissionCapMinor,
          maximumPerCreatorMinor: rules.perCreatorCapMinor,
          limitScope: "SUBMISSION" as const,
        }
      : null,
    totals: {
      verifiedViews: earned.rows.reduce((sum, row) => sum + row.views, 0n).toString(),
      approvedSubmissions: earned.rows.length,
      activeCreators,
      approvedEarningsMinor: earnedTotal.toString(),
      viewsInRange: Math.max(0, last - first),
    },
    platforms,
    leaderboard,
    series: { from: rangeStart.toISOString(), to: rangeEnd.toISOString(), rangeDays: options.rangeDays, platform: options.platform ?? null, points: series },
  };
}
