import { YOUTUBE_ANALYTICS_SCOPE, YouTubeError, fetchAnalyticsReport, type AnalyticsReport } from "@clipx/integrations";
import { newId } from "@clipx/utilities";
import { Prisma } from "@prisma/client";
import { prisma } from "./index";
import { withChannelAccess, type YouTubeRuntime } from "./youtube-access";

/**
 * Background sync of authorized YouTube Analytics.
 *
 * A job belongs to one connected channel and stores YouTube's reports for the channel and for
 * each of that creator's submitted videos on it. What is stored is display data: no code that
 * verifies a post, accrues an earning or settles a campaign reads `youtube_analytics_reports`.
 */

export const ANALYTICS_WINDOW_DAYS = 90;
export const ANALYTICS_STALE_MS = 6 * 3_600_000;
export const ANALYTICS_MAX_ATTEMPTS = 5;
export const ANALYTICS_STUCK_MS = 10 * 60_000;
export const ANALYTICS_QUOTA_WAIT_MS = 6 * 3_600_000;
/** YouTube's policy: authorized data not refreshed within 30 days must go. */
export const ANALYTICS_RETENTION_MS = 30 * 86_400_000;
const MAX_VIDEOS_PER_JOB = 50;

const isUniqueViolation = (error: unknown): boolean => typeof error === "object" && error !== null && "code" in error && String(error.code) === "P2002";
const day = (date: Date): string => date.toISOString().slice(0, 10);

/** Queues a sync unless one is already waiting or running for this channel. */
export async function enqueueAnalyticsSync(socialAccountId: string, trigger: "SCHEDULED" | "MANUAL" | "AUTHORIZED", now = new Date()): Promise<{ jobId: string; created: boolean }> {
  const open = await prisma.analyticsSyncJob.findFirst({ where: { socialAccountId, status: { in: ["QUEUED", "RUNNING"] } }, select: { id: true } });
  if (open) return { jobId: open.id, created: false };
  try {
    const job = await prisma.analyticsSyncJob.create({ data: { id: newId("analyticsJob"), socialAccountId, trigger, runAfter: now } });
    return { jobId: job.id, created: true };
  } catch (error) {
    if (!isUniqueViolation(error)) throw error;
    // Someone queued it between the check and the insert; the index kept one.
    const winner = await prisma.analyticsSyncJob.findFirst({ where: { socialAccountId, status: { in: ["QUEUED", "RUNNING"] } }, select: { id: true } });
    return { jobId: winner?.id ?? "", created: false };
  }
}

/** Queues channels whose analytics are older than the freshness window. Also drops reports past retention. */
/** `accountPrefix` narrows every queue function to matching channel ids; tests use it to stay off real channels. */
export async function scheduleAnalyticsSync(now = new Date(), accountPrefix = ""): Promise<number> {
  await prisma.youTubeAnalyticsReport.deleteMany({ where: { fetchedAt: { lt: new Date(now.getTime() - ANALYTICS_RETENTION_MS) } } });
  const due = await prisma.socialAccount.findMany({
    where: {
      id: { startsWith: accountPrefix },
      platform: "YOUTUBE",
      status: "CONNECTED",
      credentials: { scopes: { has: YOUTUBE_ANALYTICS_SCOPE } },
      OR: [{ analyticsSyncedAt: null }, { analyticsSyncedAt: { lt: new Date(now.getTime() - ANALYTICS_STALE_MS) } }],
      // A channel that just failed is not asked again straight away.
      analyticsJobs: { none: { OR: [{ status: { in: ["QUEUED", "RUNNING"] } }, { createdAt: { gt: new Date(now.getTime() - 3_600_000) } }] } },
    },
    select: { id: true },
    orderBy: { analyticsSyncedAt: { sort: "asc", nulls: "first" } },
    take: 25,
  });
  let created = 0;
  for (const account of due) if ((await enqueueAnalyticsSync(account.id, "SCHEDULED", now)).created) created += 1;
  return created;
}

/** A worker that died mid-job leaves it RUNNING. After ten minutes it goes back in the queue. */
export async function recoverStuckAnalyticsJobs(now = new Date(), accountPrefix = ""): Promise<number> {
  const stuck = await prisma.analyticsSyncJob.updateMany({
    where: { status: "RUNNING", startedAt: { lt: new Date(now.getTime() - ANALYTICS_STUCK_MS) }, socialAccountId: { startsWith: accountPrefix } },
    data: { status: "QUEUED", runAfter: now, error: "RECOVERED" },
  });
  return stuck.count;
}

interface ClaimedJob {
  id: string;
  socialAccountId: string;
  attempts: number;
}

/** Takes due jobs for this worker. SKIP LOCKED: two workers never take the same one. */
export async function claimAnalyticsJobs(limit: number, now = new Date(), accountPrefix = ""): Promise<ClaimedJob[]> {
  return prisma.$queryRaw<ClaimedJob[]>`
    UPDATE analytics_sync_jobs
    SET status = 'RUNNING', "startedAt" = ${now}, attempts = attempts + 1
    WHERE id IN (
      SELECT id FROM analytics_sync_jobs
      WHERE status = 'QUEUED' AND "runAfter" <= ${now} AND starts_with("socialAccountId", ${accountPrefix})
      ORDER BY "runAfter" ASC
      LIMIT ${limit}
      FOR UPDATE SKIP LOCKED
    )
    RETURNING id, "socialAccountId", attempts
  `;
}

export type AnalyticsJobOutcome = "DONE" | "RETRY" | "FAILED" | "SKIPPED";

async function storeReport(socialAccountId: string, videoId: string, report: AnalyticsReport, fetchedAt: Date): Promise<void> {
  const data = {
    startDate: new Date(`${report.startDate}T00:00:00Z`),
    endDate: new Date(`${report.endDate}T00:00:00Z`),
    metrics: report.metrics,
    // A period YouTube has no totals for must not keep older ones.
    totals: report.totals ? ({ ...report.totals } as Prisma.InputJsonObject) : Prisma.DbNull,
    daily: report.daily.map((row) => ({ ...row })) as Prisma.InputJsonArray,
    fetchedAt,
  };
  await prisma.youTubeAnalyticsReport.upsert({
    where: { socialAccountId_videoId: { socialAccountId, videoId } },
    create: { id: newId("analyticsReport"), socialAccountId, videoId, ...data },
    update: data,
  });
}

export async function runAnalyticsJob(job: ClaimedJob, runtime: YouTubeRuntime, now = new Date()): Promise<AnalyticsJobOutcome> {
  const finish = (status: "DONE" | "FAILED" | "SKIPPED", error: string | null, result?: Record<string, unknown>) =>
    prisma.analyticsSyncJob.update({ where: { id: job.id }, data: { status, finishedAt: now, error, ...(result ? { result: result as object } : {}) } });

  const account = await prisma.socialAccount.findUnique({ where: { id: job.socialAccountId }, include: { credentials: { select: { scopes: true } } } });
  if (!account || account.platform !== "YOUTUBE" || account.status !== "CONNECTED" || !account.credentials?.scopes.includes(YOUTUBE_ANALYTICS_SCOPE)) {
    await finish("SKIPPED", "NOT_AUTHORIZED");
    return "SKIPPED";
  }

  // Only videos this creator submitted and YouTube placed on this channel.
  const submitted = await prisma.submission.findMany({
    where: { socialAccountId: account.id, platform: "YOUTUBE" },
    select: { externalContentId: true },
    orderBy: { submittedAt: "desc" },
    take: MAX_VIDEOS_PER_JOB,
  });
  const targets = ["", ...new Set(submitted.map((row) => row.externalContentId))];
  const endDate = day(now);
  const startDate = day(new Date(now.getTime() - (ANALYTICS_WINDOW_DAYS - 1) * 86_400_000));

  let stored = 0;
  let dataThrough: string | null = null;
  try {
    for (const videoId of targets) {
      const report = await withChannelAccess(runtime, account.id, (token) =>
        fetchAnalyticsReport(token, { videoId: videoId || undefined, startDate, endDate }, runtime.fetch),
      );
      await storeReport(account.id, videoId, report, now);
      stored += 1;
      if (videoId === "") dataThrough = report.daily.at(-1)?.day ?? null;
    }
    await prisma.$transaction([
      prisma.socialAccount.update({ where: { id: account.id }, data: { analyticsSyncedAt: now, analyticsStatus: "OK" } }),
      prisma.analyticsSyncJob.update({ where: { id: job.id }, data: { status: "DONE", finishedAt: now, error: null, result: { reports: stored, dataThrough } } }),
    ]);
    return "DONE";
  } catch (error) {
    // The reason is ours to record. Google's reply and the tokens are not.
    const reason = error instanceof YouTubeError ? error.reason : "INTERNAL";
    const result = { reports: stored };
    if (reason === "INVALID_GRANT" || reason === "UNAUTHORIZED") {
      // withChannelAccess has already marked the channel for reconnection when the grant is gone.
      await finish("FAILED", reason, result);
      return "FAILED";
    }
    if (reason === "FORBIDDEN" || reason === "UNSUPPORTED") {
      await prisma.socialAccount.update({ where: { id: account.id }, data: { analyticsStatus: "FORBIDDEN" } });
      await finish("FAILED", reason, result);
      return "FAILED";
    }
    const status = reason === "QUOTA" ? "QUOTA" : "UNAVAILABLE";
    await prisma.socialAccount.update({ where: { id: account.id }, data: { analyticsStatus: status } });
    if (job.attempts >= ANALYTICS_MAX_ATTEMPTS) {
      await finish("FAILED", reason, result);
      return "FAILED";
    }
    // Quota resets on Google's clock, so wait hours. Anything else: 1, 2, 4, 8 minutes.
    const wait = reason === "QUOTA" ? ANALYTICS_QUOTA_WAIT_MS : 2 ** (job.attempts - 1) * 60_000;
    await prisma.analyticsSyncJob.update({ where: { id: job.id }, data: { status: "QUEUED", runAfter: new Date(now.getTime() + wait), error: reason, result } });
    return "RETRY";
  }
}

export interface AnalyticsQueueResult {
  recovered: number;
  claimed: number;
  done: number;
  retried: number;
  failed: number;
  skipped: number;
}

export async function processAnalyticsQueue(runtime: YouTubeRuntime, limit = 5, now = new Date(), accountPrefix = ""): Promise<AnalyticsQueueResult> {
  const result: AnalyticsQueueResult = { recovered: await recoverStuckAnalyticsJobs(now, accountPrefix), claimed: 0, done: 0, retried: 0, failed: 0, skipped: 0 };
  const jobs = await claimAnalyticsJobs(limit, now, accountPrefix);
  result.claimed = jobs.length;
  for (const job of jobs) {
    let outcome: AnalyticsJobOutcome;
    try {
      outcome = await runAnalyticsJob(job, runtime, now);
    } catch {
      // The database failed mid-job. It stays RUNNING and is recovered later.
      outcome = "RETRY";
    }
    if (outcome === "DONE") result.done += 1;
    else if (outcome === "RETRY") result.retried += 1;
    else if (outcome === "FAILED") result.failed += 1;
    else result.skipped += 1;
  }
  return result;
}
