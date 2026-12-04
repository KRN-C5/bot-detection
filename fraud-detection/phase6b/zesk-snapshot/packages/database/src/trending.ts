import { randomUUID } from "node:crypto";
import { prisma } from "./index";

/**
 * Trending this week.
 *
 * A campaign's score is a weighted blend of five signals from the last seven days, each
 * compressed with log1p and scaled against the busiest eligible campaign, so one runaway
 * number cannot carry a campaign on its own.
 *
 *   30%  growth in verified views      (latest verified snapshot minus the last one before the window)
 *   25%  distinct creators submitting  (one creator counts once, however many posts)
 *   20%  approved submissions          (capped at three per creator)
 *   15%  new creator joins             (distinct creators)
 *   10%  momentum                      (joins in the last 3 days against the 4 before)
 *
 * What never counts: rejected, withdrawn or invalidated submissions, submissions with an
 * open fraud case, self-reported views, and activity from suspended accounts. Only live,
 * listed campaigns that have not ended are eligible.
 */
export const TRENDING_WINDOW_DAYS = 7;
export const TRENDING_LIMIT = 15;
export const TRENDING_WEIGHTS = { viewGrowth: 0.3, creators: 0.25, approved: 0.2, joins: 0.15, momentum: 0.1 } as const;
/** A stored ranking older than this is recomputed on read. */
export const TRENDING_MAX_AGE_MS = 60 * 60_000;

export interface TrendingSignals {
  viewGrowth: number;
  creators: number;
  approved: number;
  joins: number;
  recentJoins: number;
}

export interface TrendingRow {
  campaignId: string;
  rank: number;
  score: number;
  signals: TrendingSignals;
}

/** Pure ranking step, separated so it can be tested without a database. */
export function rankTrending(input: ReadonlyArray<{ campaignId: string; signals: TrendingSignals }>, limit = TRENDING_LIMIT): TrendingRow[] {
  const scale = (pick: (signals: TrendingSignals) => number) => {
    const max = Math.max(0, ...input.map((row) => Math.log1p(Math.max(0, pick(row.signals)))));
    return (signals: TrendingSignals) => (max > 0 ? Math.log1p(Math.max(0, pick(signals))) / max : 0);
  };
  const views = scale((signals) => signals.viewGrowth);
  const creators = scale((signals) => signals.creators);
  const approved = scale((signals) => signals.approved);
  const joins = scale((signals) => signals.joins);
  // Share of the week's joins that arrived in the last three days: 3/7 is flat, above it is accelerating.
  const momentum = (signals: TrendingSignals) =>
    signals.joins >= 3 ? Math.min(1, Math.max(0, (signals.recentJoins / signals.joins - 3 / 7) / (4 / 7))) : 0;

  return input
    .map((row) => ({
      campaignId: row.campaignId,
      signals: row.signals,
      score:
        TRENDING_WEIGHTS.viewGrowth * views(row.signals) +
        TRENDING_WEIGHTS.creators * creators(row.signals) +
        TRENDING_WEIGHTS.approved * approved(row.signals) +
        TRENDING_WEIGHTS.joins * joins(row.signals) +
        TRENDING_WEIGHTS.momentum * momentum(row.signals),
    }))
    .filter((row) => row.score > 0 && row.signals.creators + row.signals.joins >= 2)
    .sort((a, b) => b.score - a.score || a.campaignId.localeCompare(b.campaignId))
    .slice(0, limit)
    .map((row, index) => ({ ...row, rank: index + 1, score: Math.round(row.score * 10_000) / 10_000 }));
}

interface SignalRow {
  campaignId: string;
  viewGrowth: bigint | null;
  creators: bigint | null;
  approved: bigint | null;
  joins: bigint | null;
  recentJoins: bigint | null;
}

export async function computeTrending(now = new Date()): Promise<{ rows: TrendingRow[]; windowStart: Date }> {
  const windowStart = new Date(now.getTime() - TRENDING_WINDOW_DAYS * 86_400_000);
  const recentStart = new Date(now.getTime() - 3 * 86_400_000);

  const rows = await prisma.$queryRaw<SignalRow[]>`
    WITH eligible AS (
      SELECT c.id
      FROM campaigns c
      JOIN organizations o ON o.id = c."organizationId"
      WHERE c.status = 'ACTIVE'
        AND c.visibility IN ('PUBLIC', 'APPLICATION')
        AND (c."endsAt" IS NULL OR c."endsAt" > ${now})
        AND o.status = 'ACTIVE'
    ),
    clean AS (
      SELECT s.id, s."campaignId", s."creatorId", s."reviewStatus", s."submittedAt"
      FROM submissions s
      JOIN eligible e ON e.id = s."campaignId"
      JOIN users u ON u.id = s."creatorId" AND u.status = 'ACTIVE'
      WHERE s."reviewStatus" NOT IN ('REJECTED', 'WITHDRAWN', 'INVALIDATED')
        AND s."verificationStatus" = 'VERIFIED'
        AND NOT EXISTS (
          SELECT 1 FROM fraud_cases f
          WHERE f."submissionId" = s.id AND f.status IN ('OPEN', 'INVESTIGATING', 'HOLD_PLACED', 'RESOLVED_CONFIRMED')
        )
    ),
    growth AS (
      SELECT cl."campaignId",
             SUM(GREATEST(0, latest.value - COALESCE(before.value, 0))) AS "viewGrowth"
      FROM clean cl
      JOIN LATERAL (
        SELECT m."metricValue" AS value FROM submission_metric_snapshots m
        WHERE m."submissionId" = cl.id AND m."metricName" = 'views' AND m."observedAt" <= ${now}
        ORDER BY m."observedAt" DESC LIMIT 1
      ) latest ON true
      LEFT JOIN LATERAL (
        SELECT m."metricValue" AS value FROM submission_metric_snapshots m
        WHERE m."submissionId" = cl.id AND m."metricName" = 'views' AND m."observedAt" < ${windowStart}
        ORDER BY m."observedAt" DESC LIMIT 1
      ) before ON true
      GROUP BY cl."campaignId"
    ),
    activity AS (
      SELECT "campaignId",
             COUNT(DISTINCT "creatorId") AS creators,
             SUM(LEAST(3, approved_per_creator)) AS approved
      FROM (
        SELECT "campaignId", "creatorId",
               COUNT(*) FILTER (WHERE "reviewStatus" = 'APPROVED') AS approved_per_creator
        FROM clean
        WHERE "submittedAt" >= ${windowStart}
        GROUP BY "campaignId", "creatorId"
      ) per_creator
      GROUP BY "campaignId"
    ),
    joined AS (
      SELECT m."campaignId",
             COUNT(DISTINCT m."creatorId") AS joins,
             COUNT(DISTINCT m."creatorId") FILTER (WHERE m."joinedAt" >= ${recentStart}) AS "recentJoins"
      FROM campaign_members m
      JOIN eligible e ON e.id = m."campaignId"
      JOIN users u ON u.id = m."creatorId" AND u.status = 'ACTIVE'
      WHERE m."joinedAt" >= ${windowStart} AND m.status = 'ACTIVE'
      GROUP BY m."campaignId"
    )
    SELECT e.id AS "campaignId", g."viewGrowth", a.creators, a.approved, j.joins, j."recentJoins"
    FROM eligible e
    LEFT JOIN growth g ON g."campaignId" = e.id
    LEFT JOIN activity a ON a."campaignId" = e.id
    LEFT JOIN joined j ON j."campaignId" = e.id
    WHERE COALESCE(g."viewGrowth", 0) > 0 OR COALESCE(a.creators, 0) > 0 OR COALESCE(j.joins, 0) > 0
  `;

  const ranked = rankTrending(
    rows.map((row) => ({
      campaignId: row.campaignId,
      signals: {
        viewGrowth: Number(row.viewGrowth ?? 0n),
        creators: Number(row.creators ?? 0n),
        approved: Number(row.approved ?? 0n),
        joins: Number(row.joins ?? 0n),
        recentJoins: Number(row.recentJoins ?? 0n),
      },
    })),
  );
  return { rows: ranked, windowStart };
}

/** Computes and stores a new ranking batch, then prunes batches older than a day. */
export async function refreshTrending(now = new Date()): Promise<{ batchId: string; count: number }> {
  const { rows, windowStart } = await computeTrending(now);
  const batchId = randomUUID();
  await prisma.$transaction([
    prisma.campaignTrendingSnapshot.createMany({
      data: rows.map((row) => ({
        id: `trd_${randomUUID().replaceAll("-", "")}`,
        batchId,
        campaignId: row.campaignId,
        rank: row.rank,
        score: row.score,
        signals: { ...row.signals },
        windowStart,
        computedAt: now,
      })),
    }),
    prisma.campaignTrendingSnapshot.deleteMany({ where: { computedAt: { lt: new Date(now.getTime() - 86_400_000) } } }),
  ]);
  return { batchId, count: rows.length };
}

let refreshing: Promise<unknown> | null = null;

/**
 * Newest stored ranking. The worker refreshes it on a schedule; if the newest batch is
 * stale or missing (worker down, fresh database) the first reader recomputes it once.
 */
export async function readTrending(now = new Date()): Promise<{ computedAt: Date | null; rows: Array<{ campaignId: string; rank: number; score: number }> }> {
  let newest = await prisma.campaignTrendingSnapshot.findFirst({ orderBy: { computedAt: "desc" }, select: { batchId: true, computedAt: true } });
  if (!newest || now.getTime() - newest.computedAt.getTime() > TRENDING_MAX_AGE_MS) {
    refreshing ??= refreshTrending(now).finally(() => {
      refreshing = null;
    });
    await refreshing;
    newest = await prisma.campaignTrendingSnapshot.findFirst({ orderBy: { computedAt: "desc" }, select: { batchId: true, computedAt: true } });
  }
  if (!newest) return { computedAt: null, rows: [] };
  const rows = await prisma.campaignTrendingSnapshot.findMany({
    where: { batchId: newest.batchId },
    orderBy: { rank: "asc" },
    select: { campaignId: true, rank: true, score: true },
  });
  return { computedAt: newest.computedAt, rows };
}
