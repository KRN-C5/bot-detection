import { Prisma } from "@prisma/client";
import {
  RateLimitedError,
  engagementRate,
  median,
  runIntegrity,
  type CheckResult,
  type IntegrityResult,
  type PlatformAdapter,
  type Reading,
  type RiskSignal,
  type SupportedPlatform,
} from "@clipx/integrations";
import { cpmRulesSchema } from "@clipx/contracts";
import { newId } from "@clipx/utilities";
import { prisma } from "./index";

/**
 * Content intelligence: reading posts back from their platforms, storing what was read,
 * and re-running the integrity rules. Shared by the API (manual recheck) and the worker
 * (scheduled sync) so both follow exactly the same path.
 *
 * Money is never touched here. A sync can add a verified reading; settlement, which is
 * the only thing that allocates budget, runs separately under its own lock.
 */

export type Adapters = Record<SupportedPlatform, PlatformAdapter>;
export type AssessmentTrigger = "SUBMITTED" | "VERIFIED" | "METRICS" | "SYNC" | "RECHECK" | "DECISION";

const OPEN_CASE = ["OPEN", "INVESTIGATING", "HOLD_PLACED", "RESOLVED_CONFIRMED"] as const;
const METRICS = ["views", "likes", "comments", "shares", "saves"] as const;
type MetricName = (typeof METRICS)[number];

const toNumber = (value: bigint) => (value > BigInt(Number.MAX_SAFE_INTEGER) ? Number.MAX_SAFE_INTEGER : Number(value));

/** Every stored reading of a submission, by metric, oldest first. */
export async function loadSeries(submissionId: string): Promise<Record<MetricName, Reading[]>> {
  const rows = await prisma.submissionMetricSnapshot.findMany({
    where: { submissionId, metricName: { in: [...METRICS] }, retrievalStatus: "OK", verificationSource: { in: ["API", "MANUAL"] } },
    orderBy: { observedAt: "asc" },
    select: { metricName: true, metricValue: true, observedAt: true },
    take: 2000,
  });
  const series: Record<MetricName, Reading[]> = { views: [], likes: [], comments: [], shares: [], saves: [] };
  for (const row of rows) series[row.metricName as MetricName]?.push({ at: row.observedAt, value: toNumber(row.metricValue) });
  return series;
}

async function creatorBaseline(creatorId: string, exceptSubmissionId: string) {
  const rows = await prisma.$queryRaw<Array<{ value: bigint }>>`
    SELECT DISTINCT ON (s.id) m."metricValue" AS value
    FROM submissions s
    JOIN submission_metric_snapshots m ON m."submissionId" = s.id AND m."metricName" = 'views'
    WHERE s."creatorId" = ${creatorId} AND s.id <> ${exceptSubmissionId} AND s."verificationStatus" = 'VERIFIED'
      AND s."reviewStatus" NOT IN ('REJECTED', 'WITHDRAWN', 'INVALIDATED')
    ORDER BY s.id, m."observedAt" DESC
    LIMIT 200`;
  return { creatorMedianViews: median(rows.map((row) => toNumber(row.value))), creatorPosts: rows.length };
}

async function campaignEngagementBaseline(campaignId: string, exceptSubmissionId: string) {
  const rows = await prisma.$queryRaw<Array<{ submissionId: string; metricName: string; value: bigint }>>`
    SELECT DISTINCT ON (m."submissionId", m."metricName") m."submissionId", m."metricName", m."metricValue" AS value
    FROM submission_metric_snapshots m
    JOIN submissions s ON s.id = m."submissionId"
    WHERE s."campaignId" = ${campaignId} AND s.id <> ${exceptSubmissionId} AND s."verificationStatus" = 'VERIFIED'
      AND m."metricName" IN ('views', 'likes', 'comments', 'shares', 'saves')
      AND s.id IN (
        SELECT DISTINCT e."submissionId" FROM submission_metric_snapshots e
        JOIN submissions es ON es.id = e."submissionId"
        WHERE es."campaignId" = ${campaignId} AND e."metricName" IN ('likes', 'comments', 'shares', 'saves')
        LIMIT 500
      )
    ORDER BY m."submissionId", m."metricName", m."observedAt" DESC`;
  const bySubmission = new Map<string, Partial<Record<MetricName, number>>>();
  for (const row of rows) {
    const entry = bySubmission.get(row.submissionId) ?? {};
    entry[row.metricName as MetricName] = toNumber(row.value);
    bySubmission.set(row.submissionId, entry);
  }
  const rates: number[] = [];
  for (const entry of bySubmission.values()) {
    const summary = engagementRate({ views: entry.views ?? null, likes: entry.likes ?? null, comments: entry.comments ?? null, shares: entry.shares ?? null, saves: entry.saves ?? null });
    if (summary.ratePercent !== null) rates.push(summary.ratePercent / 100);
  }
  return { campaignMedianEngagement: median(rates), campaignPosts: rates.length };
}

/** Runs the integrity rules on what is stored right now. Does not write. */
export async function evaluateSubmission(submissionId: string, options: { canFetchMetadata: (platform: string) => boolean }): Promise<IntegrityResult | null> {
  const submission = await prisma.submission.findUnique({
    where: { id: submissionId },
    include: {
      campaign: { select: { id: true, isDemo: true, startsAt: true, endsAt: true, rewardBudgetMinor: true, allocatedMinor: true, reservedMinor: true } },
      ruleVersion: { select: { rules: true, platforms: true } },
      creator: { select: { status: true } },
      socialAccount: { select: { handle: true, ownershipVerifiedAt: true } },
      video: true,
      reviews: { orderBy: { createdAt: "desc" }, take: 1, select: { decision: true, reasonCode: true } },
      fraudCases: { where: { status: { in: [...OPEN_CASE] } }, select: { id: true }, take: 1 },
    },
  });
  if (!submission) return null;
  const [series, member, creator, campaign] = await Promise.all([
    loadSeries(submissionId),
    prisma.campaignMember.findUnique({ where: { campaignId_creatorId: { campaignId: submission.campaignId, creatorId: submission.creatorId } }, select: { status: true } }),
    creatorBaseline(submission.creatorId, submissionId),
    campaignEngagementBaseline(submission.campaignId, submissionId),
  ]);
  const parsed = cpmRulesSchema.safeParse(submission.ruleVersion.rules);
  const rules = parsed.success ? parsed.data : null;
  const remaining = submission.campaign.rewardBudgetMinor - submission.campaign.allocatedMinor - submission.campaign.reservedMinor;

  return runIntegrity({
    now: new Date(),
    submission: {
      platform: submission.platform,
      canonicalUrl: submission.canonicalUrl,
      externalContentId: submission.externalContentId,
      submittedAt: submission.submittedAt,
      publishedAt: submission.publishedAt ?? submission.video?.publishedAt ?? null,
      reviewStatus: submission.reviewStatus,
      verificationStatus: submission.verificationStatus,
      caption: submission.caption,
      held: submission.holdAt !== null,
      escalated: submission.escalatedAt !== null,
      lastDecision: submission.reviews[0] ?? null,
    },
    campaign: {
      startsAt: submission.campaign.startsAt,
      endsAt: submission.campaign.endsAt,
      platforms: submission.ruleVersion.platforms,
      requiredHashtags: rules?.requiredHashtags ?? [],
      requiredMentions: rules?.requiredMentions ?? [],
      minimumEligibleViews: rules?.minimumEligibleViews ?? 0,
      remainingBudgetMinor: remaining,
      memberActive: member?.status === "ACTIVE",
    },
    creator: { accountActive: submission.creator.status === "ACTIVE" },
    video: submission.video,
    social: submission.socialAccount,
    series,
    baselines: { ...creator, ...campaign },
    openFraudCase: submission.fraudCases.length > 0,
    canFetchMetadata: options.canFetchMetadata(submission.platform),
    demo: submission.campaign.isDemo,
  });
}

const fingerprint = (result: { classification: string; checks: CheckResult[]; signals: RiskSignal[] }) =>
  JSON.stringify([result.classification, result.checks.map((check) => [check.key, check.state]), result.signals.map((signal) => signal.key)]);

/**
 * Evaluates and records. History is append-only: a new row is written when the outcome
 * changed or a person asked for a recheck; an unchanged automatic run adds nothing.
 */
export async function assessSubmission(
  submissionId: string,
  trigger: AssessmentTrigger,
  options: { canFetchMetadata: (platform: string) => boolean; createdBy?: string | null },
) {
  const result = await evaluateSubmission(submissionId, options);
  if (!result) return null;
  const previous = await prisma.riskAssessment.findFirst({ where: { submissionId }, orderBy: { createdAt: "desc" } });
  if (previous && trigger !== "RECHECK" && previous.ruleVersion === result.ruleVersion) {
    const same = fingerprint({ classification: previous.classification, checks: previous.checks as unknown as CheckResult[], signals: previous.signals as unknown as RiskSignal[] }) === fingerprint(result);
    if (same) return previous;
  }
  const id = newId("riskAssessment");
  const [created] = await prisma.$transaction([
    prisma.riskAssessment.create({
      data: {
        id,
        submissionId,
        classification: result.classification,
        signals: result.signals as unknown as Prisma.InputJsonValue,
        checks: result.checks as unknown as Prisma.InputJsonValue,
        missing: result.missing,
        recommendation: result.recommendation,
        passedCount: result.passedCount,
        attentionCount: result.attentionCount,
        ruleVersion: result.ruleVersion,
        trigger,
        createdBy: options.createdBy ?? null,
      },
    }),
    prisma.submission.update({ where: { id: submissionId }, data: { riskAssessmentId: id } }),
  ]);
  return created;
}

/* ------------------------------------------------------------------ */
/* Sync jobs                                                           */
/* ------------------------------------------------------------------ */

/** Queues a sync. If one is already open for this post, that one is returned instead. */
export async function enqueueSync(submissionId: string, platform: SupportedPlatform, trigger: "SCHEDULED" | "MANUAL", requestedBy: string | null = null) {
  try {
    const job = await prisma.metricSyncJob.create({ data: { id: newId("syncJob"), submissionId, platform, trigger, requestedBy } });
    return { job, created: true };
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      const job = await prisma.metricSyncJob.findFirst({ where: { submissionId, status: { in: ["QUEUED", "RUNNING"] } }, orderBy: { createdAt: "desc" } });
      if (job) return { job, created: false };
    }
    throw error;
  }
}

async function recordHealth(key: string, ok: boolean, error?: string) {
  const now = new Date();
  await prisma.integrationHealth.upsert({
    where: { key },
    create: { key, ...(ok ? { lastSuccessAt: now } : { lastFailureAt: now, lastError: error ?? null, consecutiveFailures: 1 }) },
    update: ok ? { lastSuccessAt: now, consecutiveFailures: 0, lastError: null } : { lastFailureAt: now, lastError: error ?? null, consecutiveFailures: { increment: 1 } },
  });
}

export interface SyncOutcome {
  status: "DONE" | "FAILED" | "SKIPPED" | "QUEUED";
  metadata: "UPDATED" | "UNAVAILABLE" | "NOT_SUPPORTED";
  stats: "RECORDED" | "NONE" | "NOT_SUPPORTED";
  error?: string;
}

const MAX_ATTEMPTS = 4;

/**
 * Runs one claimed job: refresh metadata, record platform-reported statistics where an
 * official source is configured, then re-run the integrity rules.
 */
/**
 * What a platform reading is allowed to decide on its own. Off by default: a reading is stored,
 * and a person still verifies the post.
 */
export interface SyncPolicy {
  autoVerify: boolean;
}

export async function runSyncJob(jobId: string, adapters: Adapters, policy: SyncPolicy = { autoVerify: false }): Promise<SyncOutcome> {
  const job = await prisma.metricSyncJob.findUnique({
    where: { id: jobId },
    include: { submission: { include: { campaign: { select: { isDemo: true } }, socialAccount: { select: { externalAccountId: true, ownershipVerifiedAt: true, status: true } } } } },
  });
  if (!job) return { status: "SKIPPED", metadata: "NOT_SUPPORTED", stats: "NOT_SUPPORTED" };
  const { submission } = job;
  const adapter = adapters[submission.platform as SupportedPlatform];
  const ref = { platform: submission.platform as SupportedPlatform, externalId: submission.externalContentId, canonicalUrl: submission.canonicalUrl };
  const canFetchMetadata = (platform: string) => Boolean(adapters[platform as SupportedPlatform]?.fetchMetadata);
  const outcome: SyncOutcome = { status: "DONE", metadata: "NOT_SUPPORTED", stats: "NOT_SUPPORTED" };
  const now = new Date();

  try {
    if (adapter.fetchMetadata) {
      const metadata = await adapter.fetchMetadata(ref);
      await recordHealth(`${submission.platform}:metadata`, true);
      // Demo posts are fictional. "Not found" is expected for them and is not recorded as a finding.
      const demoMiss = submission.campaign.isDemo && metadata.availability === "UNAVAILABLE";
      const data = {
        platform: submission.platform,
        externalId: submission.externalContentId,
        availability: demoMiss ? "UNKNOWN" : metadata.availability,
        embeddable: metadata.embeddable,
        metadataSource: demoMiss ? "demo" : metadata.source,
        lastCheckedAt: now,
        lastError: null,
        // A post that went away keeps the title and thumbnail we already had.
        ...(metadata.availability === "AVAILABLE" && metadata.title !== null
          ? { title: metadata.title, authorName: metadata.authorName, authorUrl: metadata.authorUrl, thumbnailUrl: metadata.thumbnailUrl, width: metadata.width, height: metadata.height }
          : {}),
      };
      await prisma.externalVideo.upsert({ where: { submissionId: submission.id }, create: { submissionId: submission.id, ...data }, update: data });
      outcome.metadata = metadata.availability === "AVAILABLE" ? "UPDATED" : "UNAVAILABLE";
    }

    if (adapter.fetchStats) {
      const stats = await adapter.fetchStats(ref);
      await recordHealth(`${submission.platform}:stats`, true);
      if (stats) {
        const readings: Array<[MetricName, bigint | null]> = [["views", stats.views], ["likes", stats.likes], ["comments", stats.comments]];
        const rows = readings
          .filter((entry): entry is [MetricName, bigint] => entry[1] !== null)
          .map(([metricName, metricValue]) => ({
            id: newId("snapshot"),
            submissionId: submission.id,
            metricName,
            metricValue,
            metricDefinitionVersion: `${metricName}-v1`,
            observedAt: now,
            providerSource: stats.source,
            retrievalStatus: "OK",
            verificationSource: "API" as const,
            rawEvidenceRef: `api://${stats.source}/${submission.externalContentId}`,
          }));
        if (rows.length > 0) await prisma.submissionMetricSnapshot.createMany({ data: rows, skipDuplicates: true });
        await prisma.externalVideo.upsert({
          where: { submissionId: submission.id },
          create: { submissionId: submission.id, platform: submission.platform, externalId: submission.externalContentId, durationSeconds: stats.durationSeconds, publishedAt: stats.publishedAt, embeddable: stats.embeddable, availability: "AVAILABLE", lastCheckedAt: now },
          update: { durationSeconds: stats.durationSeconds, publishedAt: stats.publishedAt, ...(stats.embeddable !== null ? { embeddable: stats.embeddable } : {}) },
        });
        // A public view count says how many people watched, not whose video it is. A waiting post
        // moves on without a reviewer only when that is switched on and the platform itself reports
        // the video on a channel this creator proved they own. The version check stops a race with a reviewer.
        const social = submission.socialAccount;
        const owned = Boolean(social && social.status === "CONNECTED" && social.ownershipVerifiedAt && stats.channelId && stats.channelId === social.externalAccountId);
        if (policy.autoVerify && owned && stats.views !== null && submission.reviewStatus === "VERIFICATION_REQUIRED") {
          const moved = await prisma.submission.updateMany({
            where: { id: submission.id, version: submission.version, reviewStatus: "VERIFICATION_REQUIRED" },
            data: { reviewStatus: "PENDING_REVIEW", verificationStatus: "VERIFIED", verificationSource: "API", publishedAt: stats.publishedAt ?? submission.publishedAt, version: { increment: 1 } },
          });
          if (moved.count === 1) {
            await prisma.auditLog.create({
              data: { id: newId("auditLog"), actorType: "SYSTEM", actorId: null, action: "SUBMISSION_API_VERIFIED", targetType: "SUBMISSION", targetId: submission.id, after: { source: stats.source, views: stats.views.toString() }, requestId: job.id },
            });
          }
        }
        outcome.stats = rows.length > 0 ? "RECORDED" : "NONE";
      } else outcome.stats = "NONE";
    }

    await prisma.submission.update({ where: { id: submission.id }, data: { lastSyncedAt: now } });
    await assessSubmission(submission.id, job.trigger === "MANUAL" ? "RECHECK" : "SYNC", { canFetchMetadata, createdBy: job.requestedBy });
    await prisma.metricSyncJob.update({ where: { id: job.id }, data: { status: "DONE", finishedAt: new Date(), result: outcome as unknown as Prisma.InputJsonValue, error: null } });
    return outcome;
  } catch (error) {
    const message = error instanceof Error ? error.message : "Sync failed";
    if (error instanceof RateLimitedError) {
      // Not the post's fault: wait as long as the platform asked, without spending an attempt.
      await prisma.metricSyncJob.update({ where: { id: job.id }, data: { status: "QUEUED", runAfter: new Date(Date.now() + error.retryAfterSeconds * 1000), error: message, attempts: { decrement: 1 } } });
      await recordHealth(`${submission.platform}:rate-limit`, false, message);
      return { ...outcome, status: "QUEUED", error: message };
    }
    await recordHealth(`${submission.platform}:metadata`, false, message);
    const exhausted = job.attempts >= MAX_ATTEMPTS;
    await prisma.metricSyncJob.update({
      where: { id: job.id },
      data: exhausted
        ? { status: "FAILED", finishedAt: new Date(), error: message }
        : { status: "QUEUED", runAfter: new Date(Date.now() + 2 ** job.attempts * 60_000), error: message },
    });
    if (exhausted) await prisma.externalVideo.updateMany({ where: { submissionId: submission.id }, data: { lastError: message } });
    return { ...outcome, status: exhausted ? "FAILED" : "QUEUED", error: message };
  }
}

/** Claims one specific job, if it is still queued. Two callers cannot both win. */
export async function claimJob(jobId: string): Promise<boolean> {
  const claimed = await prisma.metricSyncJob.updateMany({ where: { id: jobId, status: "QUEUED" }, data: { status: "RUNNING", startedAt: new Date(), attempts: { increment: 1 } } });
  return claimed.count === 1;
}

/** Worker loop body: claim due jobs one at a time and run them. */
export async function processSyncQueue(adapters: Adapters, limit = 10, policy: SyncPolicy = { autoVerify: false }): Promise<{ processed: number; failed: number }> {
  // Jobs left RUNNING by a crashed worker are put back after ten minutes.
  await prisma.metricSyncJob.updateMany({ where: { status: "RUNNING", startedAt: { lt: new Date(Date.now() - 10 * 60_000) } }, data: { status: "QUEUED" } });
  const due = await prisma.metricSyncJob.findMany({ where: { status: "QUEUED", runAfter: { lte: new Date() } }, orderBy: [{ trigger: "asc" }, { runAfter: "asc" }], take: limit, select: { id: true } });
  let processed = 0;
  let failed = 0;
  for (const { id } of due) {
    if (!(await claimJob(id))) continue;
    const outcome = await runSyncJob(id, adapters, policy);
    processed += 1;
    if (outcome.status === "FAILED") failed += 1;
  }
  return { processed, failed };
}

const HOUR = 3_600_000;

/**
 * How often a post is worth re-reading. Faster where it matters (an approved post inside
 * its tracking window with a statistics source), slower where little can change.
 */
export function syncIntervalMs(input: { reviewStatus: string; trackingEndsAt: Date | null; hasStats: boolean; now: Date }): number | null {
  if (input.reviewStatus === "APPROVED") {
    const tracking = input.trackingEndsAt !== null && input.trackingEndsAt.getTime() > input.now.getTime();
    if (tracking) return input.hasStats ? HOUR : 12 * HOUR;
    return 7 * 24 * HOUR;
  }
  if (input.reviewStatus === "VERIFICATION_REQUIRED" || input.reviewStatus === "PENDING_REVIEW") return input.hasStats ? 2 * HOUR : 6 * HOUR;
  return null;
}

/**
 * Queues syncs for posts that are due. Demo campaigns are skipped: their posts are
 * fictional and must not cause calls to a real platform.
 */
export async function scheduleSyncs(adapters: Adapters, limit = 40): Promise<number> {
  const platforms = (Object.keys(adapters) as SupportedPlatform[]).filter((platform) => adapters[platform].fetchMetadata || adapters[platform].fetchStats);
  if (platforms.length === 0) return 0;
  const now = new Date();
  const candidates = await prisma.submission.findMany({
    where: {
      platform: { in: platforms },
      reviewStatus: { in: ["VERIFICATION_REQUIRED", "PENDING_REVIEW", "APPROVED"] },
      campaign: { isDemo: false },
      creator: { status: "ACTIVE" },
      syncJobs: { none: { status: { in: ["QUEUED", "RUNNING"] } } },
      OR: [{ lastSyncedAt: null }, { lastSyncedAt: { lt: new Date(now.getTime() - HOUR) } }],
    },
    orderBy: [{ lastSyncedAt: { sort: "asc", nulls: "first" } }],
    take: limit * 3,
    select: { id: true, platform: true, reviewStatus: true, trackingEndsAt: true, lastSyncedAt: true },
  });
  let queued = 0;
  for (const submission of candidates) {
    if (queued >= limit) break;
    const interval = syncIntervalMs({ reviewStatus: submission.reviewStatus, trackingEndsAt: submission.trackingEndsAt, hasStats: Boolean(adapters[submission.platform as SupportedPlatform].fetchStats), now });
    if (interval === null) continue;
    if (submission.lastSyncedAt && now.getTime() - submission.lastSyncedAt.getTime() < interval) continue;
    const { created } = await enqueueSync(submission.id, submission.platform as SupportedPlatform, "SCHEDULED");
    if (created) queued += 1;
  }
  return queued;
}
