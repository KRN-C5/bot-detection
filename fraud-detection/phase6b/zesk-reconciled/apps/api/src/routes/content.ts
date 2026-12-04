import { Router, type Request } from "express";
import { rateLimit } from "express-rate-limit";
import { z } from "zod";
import { DomainError, cpmRulesSchema } from "@clipx/contracts";
import { assessSubmission, claimJob, enqueueSync, loadSeries, prisma, runSyncJob, type Prisma } from "@clipx/database";
import { buildEmbed, creatorStatus, engagementRate, resolveSubmittedUrl, type CheckResult, type Reading, type RiskSignal, type SupportedPlatform } from "@clipx/integrations";
import { newId } from "@clipx/utilities";
import { submissionEarnings } from "../campaign-insights.js";
import { adapters, canFetchMetadata, capabilities, platformFetch, syncPolicy } from "../content-runtime.js";
import { asyncRoute, can, param, requireAuth, requireConsole, requirePermission } from "../http/context.js";
import { sendData } from "../http/errors.js";
import { enqueueSyntheticFraudEvent } from "../fraud-integration.js";

/**
 * The submission workspace: one post, its player, its numbers and its review.
 *
 * Three audiences read the same route and get three different documents:
 *
 *   creator   their own post: player, verified metrics, earnings, decisions, what is asked of them
 *   brand     posts in their workspace's campaigns: the above plus checks, risk summary and review actions
 *   admin     everything, plus assessment history, sync history and the audit trail
 *
 * The split is made here, on the server. A creator's response never contains a risk
 * classification, a check list, a hold, an internal note or an escalation.
 */

const OPEN_CASE = ["OPEN", "INVESTIGATING", "HOLD_PLACED", "RESOLVED_CONFIRMED"] as const;
const DAY = 86_400_000;
const FRAUD_ADVISORY_STATUSES = new Set(["No unusual activity detected", "Potential bot risk", "Review required", "Insufficient data"]);

const submissionInclude = {
  campaign: { include: { brand: true, activeRuleVersion: true } },
  ruleVersion: { select: { rules: true, platforms: true } },
  creator: { select: { id: true, status: true, profile: { select: { displayName: true, avatarUrl: true } }, creatorProfile: { select: { username: true } } } },
  socialAccount: { select: { handle: true, ownershipVerifiedAt: true } },
  video: true,
  reviews: { orderBy: { createdAt: "desc" }, take: 20 },
  notes: { orderBy: { createdAt: "asc" }, take: 200 },
  fraudCases: { orderBy: { createdAt: "desc" }, take: 10 },
} as const satisfies Prisma.SubmissionInclude;

type LoadedSubmission = Prisma.SubmissionGetPayload<{ include: typeof submissionInclude }>;
type ViewerRole = "creator" | "brand" | "admin";

interface Viewer {
  role: ViewerRole;
  can: {
    review: boolean;
    hold: boolean;
    clarify: boolean;
    escalate: boolean;
    note: boolean;
    recheck: boolean;
    reply: boolean;
    verification: boolean;
    investigate: boolean;
    override: boolean;
    recordMetrics: boolean;
  };
}

/** Who is asking, relative to this post. Anyone with no relationship to it gets a 404, not a 403. */
function viewerFor(req: Request, submission: { creatorId: string; campaign: { organizationId: string } }): Viewer {
  const user = req.auth!.user;
  const none = { review: false, hold: false, clarify: false, escalate: false, note: false, recheck: false, reply: false, verification: false, investigate: false, override: false, recordMetrics: false };
  if (user.isAdmin && can(req, "submissions:view")) {
    const edit = can(req, "verification:edit");
    return {
      role: "admin",
      can: {
        ...none,
        review: can(req, "submission:review"),
        verification: can(req, "verification:view"),
        hold: edit,
        note: edit,
        recheck: edit,
        clarify: can(req, "submission:review"),
        investigate: can(req, "verification:manage"),
        override: can(req, "verification:approve"),
        recordMetrics: can(req, "submissions:approve"),
      },
    };
  }
  if (user.activeWorkspace?.type === "BRAND" && user.activeWorkspace.id === submission.campaign.organizationId && can(req, "submission:read")) {
    const review = can(req, "submission:review");
    return { role: "brand", can: { ...none, verification: true, review, hold: review, clarify: review, escalate: review, note: review, recheck: review } };
  }
  if (submission.creatorId === req.auth!.userId) return { role: "creator", can: { ...none, recheck: true, reply: true } };
  throw new DomainError("NOT_FOUND", "Submission not found.");
}

async function load(req: Request): Promise<{ submission: LoadedSubmission; viewer: Viewer }> {
  const submission = await prisma.submission.findUnique({ where: { id: param(req, "id") }, include: submissionInclude });
  if (!submission) throw new DomainError("NOT_FOUND", "Submission not found.");
  return { submission, viewer: viewerFor(req, submission) };
}

const latestOf = (readings: Reading[]): Reading | null => readings.at(-1) ?? null;

function metricView(readings: Reading[]) {
  const reading = latestOf(readings);
  // No reading is "unavailable". It is never sent as 0.
  return reading ? { state: "MEASURED" as const, value: String(reading.value), observedAt: reading.at.toISOString() } : { state: "UNAVAILABLE" as const, value: null, observedAt: null };
}

function freshnessOf(lastReadingAt: Date | null, lastReadingFromPlatform: boolean) {
  // Freshness is about the numbers. Checking that a post still exists does not make its numbers fresh.
  if (!lastReadingAt) return "NEVER" as const;
  const age = Date.now() - lastReadingAt.getTime();
  // "Live" is only claimed for numbers read from the platform itself in the last five minutes.
  if (lastReadingFromPlatform && age < 5 * 60_000) return "LIVE" as const;
  if (age < DAY) return "RECENT" as const;
  if (age < 7 * DAY) return "AGING" as const;
  return "STALE" as const;
}

function orientation(video: { width: number | null; height: number | null } | null, platform: string): "portrait" | "landscape" {
  if (video?.width && video.height) return video.height > video.width ? "portrait" : "landscape";
  // Zesk campaigns are short-form. Without a size from the platform, assume vertical.
  return platform === "X" ? "landscape" : "portrait";
}

const noteView = (note: { id: string; kind: string; body: string; createdAt: Date; audience: string }, authors: Map<string, string>, authorId: string) => ({
  id: note.id,
  kind: note.kind,
  body: note.body,
  audience: note.audience,
  author: authors.get(authorId) ?? "Reviewer",
  createdAt: note.createdAt.toISOString(),
});

async function buildWorkspace(submission: LoadedSubmission, viewer: Viewer) {
  const { campaign } = submission;
  const reviewer = viewer.role !== "creator" && viewer.can.verification;
  const parsedRules = cpmRulesSchema.safeParse(submission.ruleVersion.rules);
  const rules = parsedRules.success ? parsedRules.data : null;

  const [series, earned, earnings, openJob, lastJob, assessment, newestReading] = await Promise.all([
    loadSeries(submission.id),
    submissionEarnings(campaign, submission.id),
    prisma.earning.findMany({ where: { submissionId: submission.id }, select: { status: true, grossMinor: true, netMinor: true, availableAt: true }, take: 50 }),
    prisma.metricSyncJob.findFirst({ where: { submissionId: submission.id, status: { in: ["QUEUED", "RUNNING"] } }, select: { id: true, status: true } }),
    prisma.metricSyncJob.findFirst({ where: { submissionId: submission.id, status: { in: ["DONE", "FAILED"] } }, orderBy: { createdAt: "desc" }, select: { status: true, error: true, finishedAt: true } }),
    reviewer ? prisma.riskAssessment.findFirst({ where: { submissionId: submission.id }, orderBy: { createdAt: "desc" } }) : Promise.resolve(null),
    prisma.submissionMetricSnapshot.findFirst({ where: { submissionId: submission.id, retrievalStatus: "OK" }, orderBy: { observedAt: "desc" }, select: { verificationSource: true } }),
  ]);

  const creatorNotes = submission.notes.filter((note) => note.audience === "CREATOR");
  const lastCreatorNote = creatorNotes.at(-1);
  const clarificationOpen = lastCreatorNote?.kind === "CLARIFICATION_REQUEST" && ["PENDING_REVIEW", "VERIFICATION_REQUIRED"].includes(submission.reviewStatus);
  const openCase = submission.fraudCases.some((entry) => (OPEN_CASE as readonly string[]).includes(entry.status));

  // Video: an embed is offered only when the platform confirmed the post, or cannot be asked at all.
  const video = submission.video;
  const metadataCapable = canFetchMetadata(submission.platform);
  const playable = video?.availability === "AVAILABLE" ? video.embeddable !== false : !campaign.isDemo && !metadataCapable && video?.availability !== "UNAVAILABLE";
  const embed = playable ? buildEmbed(submission.platform, submission.externalContentId, submission.canonicalUrl) : null;
  const videoState = embed
    ? "PLAYABLE"
    : video?.availability === "UNAVAILABLE"
      ? "UNAVAILABLE"
      : video?.embeddable === false
        ? "EMBED_DISABLED"
        : campaign.isDemo && video?.availability !== "AVAILABLE"
          ? "DEMO"
          : !buildEmbed(submission.platform, submission.externalContentId, submission.canonicalUrl)
            ? "NO_PLAYER"
            : "UNCHECKED";

  const views = latestOf(series.views);
  const numberOf = (readings: Reading[]) => latestOf(readings)?.value ?? null;
  const engagement = engagementRate({ views: views?.value ?? null, likes: numberOf(series.likes), comments: numberOf(series.comments), shares: numberOf(series.shares), saves: numberOf(series.saves) });
  const lastReadingAt = [series.views, series.likes, series.comments, series.shares, series.saves].map((list) => latestOf(list)?.at ?? null).filter((value): value is Date => value !== null).sort((a, b) => b.getTime() - a.getTime())[0] ?? null;

  // Earnings: what is settled plus what the next settlement would allocate. Never a projection.
  const settledMinor = earned?.settledMinor ?? 0n;
  const accruedMinor = earned?.accruedMinor ?? 0n;
  const statuses = new Set(earnings.map((entry) => entry.status));
  const payoutStatus = openCase
    ? "UNDER_REVIEW"
    : statuses.has("ON_HOLD")
      ? "ON_HOLD"
      : statuses.has("AVAILABLE")
        ? "AVAILABLE"
        : statuses.has("PENDING_SETTLEMENT")
          ? "PROCESSING"
          : submission.reviewStatus === "APPROVED"
            ? accruedMinor > 0n
              ? "ACCRUING"
              : "TRACKING"
            : ["REJECTED", "INVALIDATED", "WITHDRAWN"].includes(submission.reviewStatus)
              ? "NOT_ELIGIBLE"
              : "AWAITING_APPROVAL";

  // The timeline a creator may read: what happened to their post and why.
  const history: Array<{ at: string; kind: string; title: string; detail: string | null }> = [{ at: submission.submittedAt.toISOString(), kind: "SUBMITTED", title: "Submitted", detail: null }];
  const firstView = series.views[0];
  if (firstView && submission.verificationStatus === "VERIFIED") history.push({ at: firstView.at.toISOString(), kind: "VERIFIED", title: "Views verified", detail: submission.verificationSource === "API" ? "Read from the platform" : "Checked by a reviewer with evidence" });
  for (const review of submission.reviews) {
    if (review.decision === "REQUEST_CLARIFICATION") continue;
    history.push({ at: review.createdAt.toISOString(), kind: review.decision, title: review.decision === "APPROVE" ? "Approved" : "Rejected", detail: review.note });
  }
  for (const note of creatorNotes) {
    history.push({
      at: note.createdAt.toISOString(),
      kind: note.kind,
      title: note.kind === "CLARIFICATION_REQUEST" ? "Reviewer asked a question" : note.kind === "CLARIFICATION_REPLY" ? "You replied" : note.kind === "OVERRIDE" ? "Decision changed by Zesk" : "Note",
      detail: note.body,
    });
  }
  history.sort((a, b) => Date.parse(a.at) - Date.parse(b.at));
  if (viewer.role !== "creator") for (const entry of history) if (entry.kind === "CLARIFICATION_REPLY") entry.title = "Creator replied";

  const base = {
    viewer: { role: viewer.role, can: viewer.can },
    submission: {
      id: submission.id,
      url: submission.canonicalUrl,
      platform: submission.platform,
      status: creatorStatus({ reviewStatus: submission.reviewStatus, verificationStatus: submission.verificationStatus, clarificationOpen }),
      reviewStatus: submission.reviewStatus,
      verificationStatus: submission.verificationStatus,
      verificationSource: submission.verificationSource,
      submittedAt: submission.submittedAt.toISOString(),
      publishedAt: (submission.publishedAt ?? video?.publishedAt)?.toISOString() ?? null,
      version: submission.version,
      fromDraft: submission.draftId !== null,
      caption: submission.caption,
      lastDecision: submission.reviews.find((review) => review.decision !== "REQUEST_CLARIFICATION")
        ? (() => {
            const review = submission.reviews.find((entry) => entry.decision !== "REQUEST_CLARIFICATION")!;
            return { decision: review.decision, reasonCode: review.reasonCode, note: review.note, createdAt: review.createdAt.toISOString() };
          })()
        : null,
    },
    campaign: {
      id: campaign.id,
      slug: campaign.slug,
      title: campaign.title,
      brand: campaign.brand.name,
      isDemo: campaign.isDemo,
      status: campaign.status,
      requirements: campaign.contentRequirements,
      requiredTags: [...(rules?.requiredHashtags ?? []), ...(rules?.requiredMentions ?? [])],
      ratePerThousandMinor: rules?.ratePerThousandMinor ?? null,
      minimumEligibleViews: rules?.minimumEligibleViews ?? null,
      perSubmissionCapMinor: rules?.perSubmissionCapMinor ?? null,
    },
    creator: {
      displayName: submission.creator.profile?.displayName ?? "Creator",
      avatarUrl: submission.creator.profile?.avatarUrl ?? null,
      handle: submission.socialAccount?.handle ?? submission.creator.creatorProfile?.username ?? null,
    },
    video: {
      state: videoState,
      embed,
      posterUrl: video?.thumbnailUrl ?? submission.posterUrl ?? null,
      title: video?.title ?? null,
      author: video?.authorName ?? null,
      durationSeconds: video?.durationSeconds ?? null,
      orientation: orientation(video, submission.platform),
      checkedAt: video?.lastCheckedAt?.toISOString() ?? null,
      checkable: metadataCapable,
    },
    metrics: {
      views: metricView(series.views),
      likes: metricView(series.likes),
      comments: metricView(series.comments),
      shares: metricView(series.shares),
      saves: metricView(series.saves),
      source: submission.verificationStatus === "VERIFIED" ? submission.verificationSource : null,
    },
    engagement,
    earnings: {
      currency: campaign.currency,
      approvedMinor: (settledMinor + accruedMinor).toString(),
      settledMinor: settledMinor.toString(),
      accruedMinor: accruedMinor.toString(),
      payoutStatus,
    },
    freshness: {
      state: freshnessOf(lastReadingAt, newestReading?.verificationSource === "API"),
      lastReadingAt: lastReadingAt?.toISOString() ?? null,
      lastSyncedAt: submission.lastSyncedAt?.toISOString() ?? null,
      syncing: openJob !== null,
      // Whether numbers arrive from the platform by themselves, or a reviewer records them.
      statsSource: newestReading?.verificationSource === "API" || capabilities[submission.platform as SupportedPlatform]?.publicStats.status === "ACTIVE" ? ("PLATFORM" as const) : ("REVIEWER" as const),
      lastSyncFailed: lastJob?.status === "FAILED",
    },
    clarification: {
      open: clarificationOpen,
      thread: creatorNotes.filter((note) => note.kind === "CLARIFICATION_REQUEST" || note.kind === "CLARIFICATION_REPLY").map((note) => ({ id: note.id, kind: note.kind, body: note.body, createdAt: note.createdAt.toISOString() })),
    },
    history,
  };

  if (!reviewer) return base;

  /* ---- reviewers: brand and admin ---- */
  const visibleNotes = submission.notes.filter((note) => note.audience === "BRAND" || note.audience === "CREATOR" || (viewer.role === "admin" && note.audience === "ADMIN"));
  const authorIds = [...new Set([...visibleNotes.map((note) => note.authorId), ...(submission.heldBy ? [submission.heldBy] : [])])];
  const authors = new Map((await prisma.userProfile.findMany({ where: { userId: { in: authorIds } }, select: { userId: true, displayName: true } })).map((profile) => [profile.userId, profile.displayName]));
  const holdNote = [...submission.notes].reverse().find((note) => note.kind === "HOLD");
  const holdByZesk = holdNote?.audience === "ADMIN";
  const remaining = campaign.rewardBudgetMinor - campaign.allocatedMinor - campaign.reservedMinor;

  const verification = {
    status: submission.verificationStatus,
    risk: assessment
      ? {
          classification: assessment.classification,
          recommendation: assessment.recommendation,
          signals: (assessment.signals as unknown as RiskSignal[]).map((signal) => ({ key: signal.key, severity: signal.severity, summary: signal.summary, evidence: signal.evidence })),
          missing: assessment.missing as unknown as string[],
          ruleVersion: assessment.ruleVersion,
          checkedAt: assessment.createdAt.toISOString(),
        }
      : null,
    checks: assessment ? (assessment.checks as unknown as CheckResult[]) : [],
    passed: assessment?.passedCount ?? 0,
    attention: assessment?.attentionCount ?? 0,
    hold: submission.holdAt
      ? {
          at: submission.holdAt.toISOString(),
          by: holdByZesk ? ("ZESK" as const) : ("BRAND" as const),
          // A hold placed by Zesk shows the brand that it exists, not the internal reason.
          reason: holdByZesk && viewer.role === "brand" ? null : submission.holdReason,
          releasable: viewer.can.hold && (viewer.role === "admin" || !holdByZesk),
        }
      : null,
    escalatedAt: submission.escalatedAt?.toISOString() ?? null,
    openCase,
    notes: visibleNotes.filter((note) => note.kind !== "CLARIFICATION_REQUEST" && note.kind !== "CLARIFICATION_REPLY").map((note) => noteView(note, authors, note.authorId)),
    budget: {
      remainingMinor: (remaining > 0n ? remaining : 0n).toString(),
      perSubmissionCapMinor: rules?.perSubmissionCapMinor ?? null,
      // What the next settlement would allocate for this post, from verified views. Only an approved
      // post has a figure; nothing is projected for a post that is still being decided.
      thisPostAccruedMinor: submission.reviewStatus === "APPROVED" ? accruedMinor.toString() : null,
    },
    syncError: lastJob?.status === "FAILED" ? lastJob.error : null,
  };

  if (viewer.role !== "admin" || !viewer.can.investigate) return { ...base, verification };

  /* ---- admin investigation ---- */
  const [assessments, syncJobs, audit, others] = await Promise.all([
    prisma.riskAssessment.findMany({ where: { submissionId: submission.id }, orderBy: { createdAt: "desc" }, take: 25, select: { id: true, classification: true, trigger: true, ruleVersion: true, attentionCount: true, passedCount: true, createdAt: true, signals: true } }),
    prisma.metricSyncJob.findMany({ where: { submissionId: submission.id }, orderBy: { createdAt: "desc" }, take: 15, select: { id: true, trigger: true, status: true, attempts: true, error: true, createdAt: true, finishedAt: true, result: true } }),
    prisma.auditLog.findMany({ where: { targetType: "SUBMISSION", targetId: submission.id }, orderBy: { createdAt: "desc" }, take: 40, include: { actor: { select: { profile: { select: { displayName: true } } } } } }),
    prisma.submission.findMany({
      where: { creatorId: submission.creatorId, id: { not: submission.id } },
      orderBy: { submittedAt: "desc" },
      take: 12,
      select: { id: true, platform: true, reviewStatus: true, submittedAt: true, campaign: { select: { title: true } }, snapshots: { where: { metricName: "views" }, orderBy: { observedAt: "desc" }, take: 1, select: { metricValue: true } } },
    }),
  ]);

  return {
    ...base,
    verification,
    investigation: {
      assessments: assessments.map((entry) => ({
        id: entry.id,
        classification: entry.classification,
        trigger: entry.trigger,
        ruleVersion: entry.ruleVersion,
        attention: entry.attentionCount,
        passed: entry.passedCount,
        signals: (entry.signals as unknown as RiskSignal[]).map((signal) => signal.summary),
        createdAt: entry.createdAt.toISOString(),
      })),
      syncJobs: syncJobs.map((job) => ({ id: job.id, trigger: job.trigger, status: job.status, attempts: job.attempts, error: job.error, createdAt: job.createdAt.toISOString(), finishedAt: job.finishedAt?.toISOString() ?? null })),
      audit: audit.map((entry) => ({ id: entry.id, action: entry.action, actor: entry.actor?.profile?.displayName ?? (entry.actorType === "SYSTEM" ? "System" : "Unknown"), reason: entry.reason, before: entry.before, after: entry.after, createdAt: entry.createdAt.toISOString() })),
      fraudCases: submission.fraudCases.map((entry) => ({ id: entry.id, status: entry.status, riskBand: entry.riskBand, createdAt: entry.createdAt.toISOString(), resolution: entry.resolution })),
      otherSubmissions: others.map((entry) => ({ id: entry.id, platform: entry.platform, reviewStatus: entry.reviewStatus, campaign: entry.campaign.title, submittedAt: entry.submittedAt.toISOString(), verifiedViews: entry.snapshots[0]?.metricValue.toString() ?? null })),
      creatorId: submission.creatorId,
      creatorStatus: submission.creator.status,
    },
  };
}

/* ------------------------------------------------------------------ */
/* Analytics                                                           */
/* ------------------------------------------------------------------ */

const RANGE_MS: Record<string, number> = { "24h": DAY, "7d": 7 * DAY, "30d": 30 * DAY };
const analyticsQuery = z.object({
  range: z.enum(["24h", "7d", "30d", "campaign", "custom"]).default("campaign"),
  from: z.string().datetime().optional(),
  to: z.string().datetime().optional(),
});

function growthOf(readings: Reading[]) {
  if (readings.length < 2) return null;
  const first = readings[0]!;
  const last = readings.at(-1)!;
  return { from: String(first.value), to: String(last.value), delta: String(last.value - first.value), percent: first.value > 0 ? Math.round(((last.value - first.value) / first.value) * 1000) / 10 : null };
}

/* ------------------------------------------------------------------ */
/* Action helpers                                                      */
/* ------------------------------------------------------------------ */

const versioned = z.object({ expectedVersion: z.coerce.number().int().min(0) });
const reasoned = (min: number) => versioned.extend({ reason: z.string().trim().min(min).max(1000) });

function expectVersion(submission: { version: number }, expected: number) {
  if (submission.version !== expected) throw new DomainError("INVALID_SUBMISSION_TRANSITION", "This submission changed. Reload before deciding.");
}

function audit(req: Request, action: string, targetId: string, data: { before?: Prisma.InputJsonValue; after?: Prisma.InputJsonValue; reason?: string }) {
  return prisma.auditLog.create({
    data: { id: newId("auditLog"), actorType: "USER", actorId: req.auth!.userId, action, targetType: "SUBMISSION", targetId, ...(data.before !== undefined ? { before: data.before } : {}), ...(data.after !== undefined ? { after: data.after } : {}), reason: data.reason ?? null, requestId: req.requestId },
  });
}

const note = (req: Request, submissionId: string, audience: "BRAND" | "ADMIN" | "CREATOR", kind: string, body: string) =>
  prisma.submissionNote.create({ data: { id: newId("note"), submissionId, authorId: req.auth!.userId, audience, kind, body } });

const reassess = (submissionId: string, trigger: "DECISION" | "METRICS" | "VERIFIED" | "SUBMITTED", userId?: string) =>
  assessSubmission(submissionId, trigger, { canFetchMetadata, createdBy: userId ?? null }).catch(() => null);

export { reassess as reassessSubmission };

export function contentRouter(): Router {
  const router = Router();
  const syncLimiter = rateLimit({ windowMs: 60_000, limit: 10, standardHeaders: true, legacyHeaders: false, message: { success: false, error: { code: "RATE_LIMITED", message: "Too many refreshes. Try again in a minute." } } });
  const resolveLimiter = rateLimit({ windowMs: 60_000, limit: 30, standardHeaders: true, legacyHeaders: false });

  /** Parses a link the way a submission would, without creating anything. Used for the preview before submitting. */
  router.post(
    "/content/resolve",
    resolveLimiter,
    requireAuth,
    asyncRoute(async (req, res) => {
      const { url } = z.object({ url: z.string().trim().url().max(500) }).parse(req.body);
      const resolved = await resolveSubmittedUrl(url, platformFetch());
      const adapter = adapters()[resolved.platform];
      let metadata: { title: string | null; author: string | null; posterUrl: string | null; orientation: "portrait" | "landscape"; state: "AVAILABLE" | "UNAVAILABLE" | "UNCHECKED" } = { title: null, author: null, posterUrl: null, orientation: orientation(null, resolved.platform), state: "UNCHECKED" };
      if (adapter.fetchMetadata) {
        try {
          const result = await adapter.fetchMetadata({ platform: resolved.platform, externalId: resolved.externalContentId, canonicalUrl: resolved.canonicalUrl });
          metadata = { title: result.title, author: result.authorName, posterUrl: result.thumbnailUrl, orientation: orientation(result, resolved.platform), state: result.availability };
        } catch {
          // The platform did not answer. The link is still valid; it is just not previewed.
        }
      }
      const existing = await prisma.submission.findUnique({ where: { platform_externalContentId: { platform: resolved.platform, externalContentId: resolved.externalContentId } }, select: { creatorId: true } });
      sendData(req, res, {
        platform: resolved.platform,
        canonicalUrl: resolved.canonicalUrl,
        externalContentId: resolved.externalContentId,
        embed: metadata.state === "UNAVAILABLE" ? null : buildEmbed(resolved.platform, resolved.externalContentId, resolved.canonicalUrl),
        metadata,
        alreadySubmitted: existing !== null,
      });
    }),
  );

  /** What each platform can and cannot do in this deployment, and what is missing to enable more. */
  router.get(
    "/integrations/capabilities",
    requireAuth,
    asyncRoute(async (req, res) => {
      sendData(req, res, { platforms: capabilities });
    }),
  );

  /** Campaigner disclosure is deliberately limited to the latest advisory label. */
  router.get(
    "/submissions/:id/fraud-advisory",
    requireAuth,
    asyncRoute(async (req, res) => {
      const { submission, viewer } = await load(req);
      if (viewer.role === "creator" || (viewer.role === "admin" && !viewer.can.investigate)) {
        throw new DomainError("NOT_FOUND", "Submission not found.");
      }
      const projection = await prisma.fraudAdvisoryProjection.findFirst({
        where: { submissionId: submission.id },
        orderBy: { createdAt: "desc" },
        select: { advisoryStatus: true },
      });
      const advisoryStatus = projection && FRAUD_ADVISORY_STATUSES.has(projection.advisoryStatus)
        ? projection.advisoryStatus
        : null;
      sendData(req, res, { submissionId: submission.id, advisoryStatus });
    }),
  );

  router.get(
    "/submissions/:id/workspace",
    requireAuth,
    asyncRoute(async (req, res) => {
      const { submission, viewer } = await load(req);
      // First look at a real post that has never been checked: ask the platform in the background.
      if (!submission.video && !submission.campaign.isDemo && canFetchMetadata(submission.platform)) {
        await enqueueSync(submission.id, submission.platform as SupportedPlatform, "SCHEDULED").catch(() => null);
      }
      if (viewer.role !== "creator" && viewer.can.verification && !submission.riskAssessmentId) await reassess(submission.id, "SUBMITTED");
      sendData(req, res, await buildWorkspace(submission, viewer));
    }),
  );

  router.get(
    "/submissions/:id/analytics",
    requireAuth,
    asyncRoute(async (req, res) => {
      const { submission } = await load(req);
      const query = analyticsQuery.parse(req.query);
      const all = await loadSeries(submission.id);
      const firstAt = [all.views, all.likes, all.comments, all.shares, all.saves].map((list) => list[0]?.at.getTime()).filter((value): value is number => value !== undefined).sort((a, b) => a - b)[0] ?? null;
      const now = Date.now();
      // A range is offered only when stored readings actually reach back that far.
      const spanMs = firstAt === null ? 0 : now - firstAt;
      const ranges = [
        { key: "24h", available: [all.views, all.likes, all.comments].some((list) => list.filter((reading) => now - reading.at.getTime() <= DAY).length >= 2) },
        { key: "7d", available: spanMs > DAY },
        { key: "30d", available: spanMs > 7 * DAY },
        { key: "campaign", available: firstAt !== null },
        { key: "custom", available: firstAt !== null && spanMs > DAY },
      ];
      let from = firstAt ?? now;
      let to = now;
      if (query.range in RANGE_MS) from = now - RANGE_MS[query.range]!;
      else if (query.range === "custom" && query.from && query.to) {
        from = Date.parse(query.from);
        to = Date.parse(query.to);
        if (!(from < to)) throw new DomainError("VALIDATION_FAILED", "The start of the range must be before its end.");
      }
      const within = (list: Reading[]) => list.filter((reading) => reading.at.getTime() >= from && reading.at.getTime() <= to);
      const metrics = Object.fromEntries(
        (["views", "likes", "comments", "shares", "saves"] as const).map((name) => {
          const points = within(all[name]);
          return [name, { available: all[name].length > 0, points: points.map((reading) => ({ at: reading.at.toISOString(), value: reading.value })), growth: growthOf(points) }];
        }),
      );
      // Engagement over time: only at moments where views and at least one interaction were both read.
      const byMoment = new Map<string, { views?: number; likes?: number; comments?: number; shares?: number; saves?: number }>();
      for (const name of ["views", "likes", "comments", "shares", "saves"] as const) {
        for (const reading of within(all[name])) {
          const key = reading.at.toISOString();
          byMoment.set(key, { ...byMoment.get(key), [name]: reading.value });
        }
      }
      const engagementSeries = [...byMoment.entries()]
        .map(([at, entry]) => ({ at, summary: engagementRate({ views: entry.views ?? null, likes: entry.likes ?? null, comments: entry.comments ?? null, shares: entry.shares ?? null, saves: entry.saves ?? null }) }))
        .filter((entry) => entry.summary.ratePercent !== null)
        .sort((a, b) => Date.parse(a.at) - Date.parse(b.at))
        .map((entry) => ({ at: entry.at, ratePercent: entry.summary.ratePercent!, interactions: entry.summary.interactions!, basis: entry.summary.basis }));

      const allocations = await prisma.rewardAllocation.findMany({ where: { submissionId: submission.id }, orderBy: { createdAt: "asc" }, select: { amountMinor: true, createdAt: true }, take: 200 });
      let running = 0n;
      const earningsSeries = allocations.map((allocation) => {
        running += allocation.amountMinor;
        return { at: allocation.createdAt.toISOString(), settledMinor: running.toString() };
      });

      sendData(req, res, {
        range: { key: query.range, from: new Date(from).toISOString(), to: new Date(to).toISOString() },
        ranges,
        metrics,
        engagement: engagementSeries,
        // Settled allocations only. Nothing here is projected.
        earnings: earningsSeries,
        // Reach, impressions, watch time, retention, traffic sources and audience data need each
        // platform's analytics API with the creator's authorisation. None is connected.
        unavailable: ["reach", "impressions", "watchTime", "retention", "trafficSources", "geography", "demographics"],
        formula: "Engagement rate = (likes + comments + shares + saves, counting only what was measured) ÷ views × 100",
      });
    }),
  );

  /** Re-read the post from its platform now. One open sync per post; extra clicks join it. */
  router.post(
    "/submissions/:id/sync",
    syncLimiter,
    requireAuth,
    asyncRoute(async (req, res) => {
      const { submission, viewer } = await load(req);
      if (!viewer.can.recheck) throw new DomainError("PERMISSION_DENIED", "Your role cannot refresh this post.");
      const platform = submission.platform as SupportedPlatform;
      const adapter = adapters()[platform];
      if (!adapter.fetchMetadata && !adapter.fetchStats) {
        // Nothing to ask the platform. Reviewers still get the rules re-run on stored data.
        if (viewer.role !== "creator") await assessSubmission(submission.id, "RECHECK", { canFetchMetadata, createdBy: req.auth!.userId });
        sendData(req, res, { status: "NOT_CONNECTED", message: "This platform is not connected. Numbers are recorded by a reviewer." });
        return;
      }
      const { job } = await enqueueSync(submission.id, platform, "MANUAL", req.auth!.userId);
      // Run it now when we can take it; otherwise the worker (or the request that holds it) finishes it.
      if (await claimJob(job.id)) {
        const outcome = await runSyncJob(job.id, adapters(), syncPolicy());
        sendData(req, res, { status: outcome.status, metadata: outcome.metadata, stats: outcome.stats });
        return;
      }
      sendData(req, res, { status: "QUEUED" }, 202);
    }),
  );

  router.post(
    "/submissions/:id/hold",
    requireAuth,
    asyncRoute(async (req, res) => {
      const input = reasoned(5).parse(req.body);
      const { submission, viewer } = await load(req);
      if (!viewer.can.hold) throw new DomainError("PERMISSION_DENIED", "Your role cannot hold a submission.");
      expectVersion(submission, input.expectedVersion);
      if (!["PENDING_REVIEW", "VERIFICATION_REQUIRED"].includes(submission.reviewStatus)) throw new DomainError("INVALID_SUBMISSION_TRANSITION", "Only a submission that is still being reviewed can be held.");
      if (submission.holdAt) throw new DomainError("INVALID_SUBMISSION_TRANSITION", "This submission is already on hold.");
      const moved = await prisma.submission.updateMany({ where: { id: submission.id, version: input.expectedVersion, holdAt: null }, data: { holdAt: new Date(), heldBy: req.auth!.userId, holdReason: input.reason, version: { increment: 1 } } });
      if (moved.count !== 1) throw new DomainError("INVALID_SUBMISSION_TRANSITION", "This submission changed. Reload before deciding.");
      await Promise.all([note(req, submission.id, viewer.role === "admin" ? "ADMIN" : "BRAND", "HOLD", input.reason), audit(req, "SUBMISSION_HELD", submission.id, { after: { held: true }, reason: input.reason })]);
      await reassess(submission.id, "DECISION", req.auth!.userId);
      sendData(req, res, { submissionId: submission.id, held: true });
    }),
  );

  router.post(
    "/submissions/:id/release",
    requireAuth,
    asyncRoute(async (req, res) => {
      const input = versioned.extend({ reason: z.string().trim().max(1000).optional() }).parse(req.body);
      const { submission, viewer } = await load(req);
      if (!viewer.can.hold) throw new DomainError("PERMISSION_DENIED", "Your role cannot release a hold.");
      expectVersion(submission, input.expectedVersion);
      if (!submission.holdAt) throw new DomainError("INVALID_SUBMISSION_TRANSITION", "This submission is not on hold.");
      const placedByZesk = [...submission.notes].reverse().find((entry) => entry.kind === "HOLD")?.audience === "ADMIN";
      if (placedByZesk && viewer.role !== "admin") throw new DomainError("PERMISSION_DENIED", "This hold was placed by Zesk and can only be released by Zesk.");
      const moved = await prisma.submission.updateMany({ where: { id: submission.id, version: input.expectedVersion }, data: { holdAt: null, heldBy: null, holdReason: null, version: { increment: 1 } } });
      if (moved.count !== 1) throw new DomainError("INVALID_SUBMISSION_TRANSITION", "This submission changed. Reload before deciding.");
      await Promise.all([note(req, submission.id, viewer.role === "admin" ? "ADMIN" : "BRAND", "RELEASE", input.reason || "Hold released"), audit(req, "SUBMISSION_HOLD_RELEASED", submission.id, { before: { held: true, reason: submission.holdReason }, after: { held: false }, ...(input.reason ? { reason: input.reason } : {}) })]);
      await reassess(submission.id, "DECISION", req.auth!.userId);
      sendData(req, res, { submissionId: submission.id, held: false });
    }),
  );

  /** Ask the creator a question. The post stays where it is; the creator sees the question and can answer. */
  router.post(
    "/submissions/:id/clarify",
    requireAuth,
    asyncRoute(async (req, res) => {
      const input = reasoned(10).parse(req.body);
      const { submission, viewer } = await load(req);
      if (!viewer.can.clarify) throw new DomainError("PERMISSION_DENIED", "Your role cannot ask for clarification.");
      expectVersion(submission, input.expectedVersion);
      if (!["PENDING_REVIEW", "VERIFICATION_REQUIRED"].includes(submission.reviewStatus)) throw new DomainError("INVALID_SUBMISSION_TRANSITION", "Only a submission that is still being reviewed can be questioned.");
      await prisma.$transaction([
        prisma.submissionReview.create({ data: { id: newId("review"), submissionId: submission.id, reviewerId: req.auth!.userId, decision: "REQUEST_CLARIFICATION", note: input.reason, expectedVersion: input.expectedVersion } }),
        prisma.submissionNote.create({ data: { id: newId("note"), submissionId: submission.id, authorId: req.auth!.userId, audience: "CREATOR", kind: "CLARIFICATION_REQUEST", body: input.reason } }),
        prisma.notification.create({
          data: { id: newId("notification"), userId: submission.creatorId, type: "SYSTEM", title: "A reviewer has a question", body: input.reason.slice(0, 240), href: `/app/submissions/${submission.id}`, dedupeKey: `clarify:${submission.id}:${Date.now()}` },
        }),
        prisma.auditLog.create({ data: { id: newId("auditLog"), actorType: "USER", actorId: req.auth!.userId, action: "SUBMISSION_CLARIFICATION_REQUESTED", targetType: "SUBMISSION", targetId: submission.id, after: { question: input.reason }, requestId: req.requestId } }),
      ]);
      sendData(req, res, { submissionId: submission.id, clarification: "REQUESTED" });
    }),
  );

  router.post(
    "/submissions/:id/clarification-reply",
    requireAuth,
    asyncRoute(async (req, res) => {
      const input = z.object({ body: z.string().trim().min(3).max(1000) }).parse(req.body);
      const { submission, viewer } = await load(req);
      if (!viewer.can.reply) throw new DomainError("PERMISSION_DENIED", "Only the creator can answer.");
      const last = submission.notes.filter((entry) => entry.audience === "CREATOR").at(-1);
      if (last?.kind !== "CLARIFICATION_REQUEST") throw new DomainError("INVALID_SUBMISSION_TRANSITION", "There is no open question on this submission.");
      await Promise.all([note(req, submission.id, "CREATOR", "CLARIFICATION_REPLY", input.body), audit(req, "SUBMISSION_CLARIFICATION_ANSWERED", submission.id, {})]);
      sendData(req, res, { submissionId: submission.id, clarification: "ANSWERED" });
    }),
  );

  /** A brand asks the Zesk team to look. Nothing about the post's earnings changes by itself. */
  router.post(
    "/submissions/:id/escalate",
    requireAuth,
    asyncRoute(async (req, res) => {
      const input = reasoned(10).parse(req.body);
      const { submission, viewer } = await load(req);
      if (!viewer.can.escalate) throw new DomainError("PERMISSION_DENIED", "Your role cannot escalate.");
      expectVersion(submission, input.expectedVersion);
      if (submission.escalatedAt) throw new DomainError("INVALID_SUBMISSION_TRANSITION", "This submission is already with Zesk.");
      const moved = await prisma.submission.updateMany({ where: { id: submission.id, version: input.expectedVersion, escalatedAt: null }, data: { escalatedAt: new Date(), version: { increment: 1 } } });
      if (moved.count !== 1) throw new DomainError("INVALID_SUBMISSION_TRANSITION", "This submission changed. Reload before deciding.");
      await Promise.all([note(req, submission.id, "BRAND", "ESCALATION", input.reason), audit(req, "SUBMISSION_ESCALATED", submission.id, { after: { escalated: true }, reason: input.reason })]);
      await reassess(submission.id, "DECISION", req.auth!.userId);
      sendData(req, res, { submissionId: submission.id, escalated: true });
    }),
  );

  router.post(
    "/submissions/:id/notes",
    requireAuth,
    asyncRoute(async (req, res) => {
      const input = z.object({ body: z.string().trim().min(2).max(2000) }).parse(req.body);
      const { submission, viewer } = await load(req);
      if (!viewer.can.note) throw new DomainError("PERMISSION_DENIED", "Your role cannot add review notes.");
      const created = await note(req, submission.id, viewer.role === "admin" ? "ADMIN" : "BRAND", "NOTE", input.body);
      await audit(req, "SUBMISSION_NOTE_ADDED", submission.id, {});
      sendData(req, res, { id: created.id }, 201);
    }),
  );

  /* ---------------------------- console only ---------------------------- */

  /** Zesk closes a brand's escalation with what was found. */
  router.post(
    "/admin/submissions/:id/escalation/close",
    requireConsole,
    requirePermission("verification:edit"),
    asyncRoute(async (req, res) => {
      const input = reasoned(5).parse(req.body);
      const { submission } = await load(req);
      expectVersion(submission, input.expectedVersion);
      if (!submission.escalatedAt) throw new DomainError("INVALID_SUBMISSION_TRANSITION", "This submission is not escalated.");
      await prisma.submission.update({ where: { id: submission.id, version: input.expectedVersion }, data: { escalatedAt: null, version: { increment: 1 } } });
      // Written for the brand to read: it is the answer to their escalation.
      await Promise.all([note(req, submission.id, "BRAND", "RELEASE", input.reason), audit(req, "SUBMISSION_ESCALATION_CLOSED", submission.id, { reason: input.reason })]);
      await reassess(submission.id, "DECISION", req.auth!.userId);
      sendData(req, res, { submissionId: submission.id, escalated: false });
    }),
  );

  /**
   * Record a new verified reading with evidence: views and, where the reviewer can see them,
   * likes, comments, shares and saves. A field left out is stored as nothing, not as zero.
   */
  router.post(
    "/admin/submissions/:id/metrics",
    requireConsole,
    requirePermission("submissions:approve"),
    asyncRoute(async (req, res) => {
      const countField = z.coerce.number().int().min(0).max(1e12).optional();
      const input = z
        .object({ evidenceUrl: z.string().url().max(1000).regex(/^https:\/\//, "Use an https link."), views: countField, likes: countField, comments: countField, shares: countField, saves: countField, note: z.string().trim().min(5).max(1000) })
        .refine((value) => [value.views, value.likes, value.comments, value.shares, value.saves].some((entry) => entry !== undefined), { message: "Record at least one number." })
        .parse(req.body);
      const { submission } = await load(req);
      if (submission.verificationStatus !== "VERIFIED") throw new DomainError("INVALID_SUBMISSION_TRANSITION", "Verify the post first, then record further readings.");
      if (["REJECTED", "WITHDRAWN", "INVALIDATED"].includes(submission.reviewStatus)) throw new DomainError("INVALID_SUBMISSION_TRANSITION", "This submission is closed.");
      const observedAt = new Date();
      const rows = (["views", "likes", "comments", "shares", "saves"] as const)
        .filter((name) => input[name] !== undefined)
        .map((name) => ({ id: newId("snapshot"), submissionId: submission.id, metricName: name, metricValue: BigInt(input[name]!), metricDefinitionVersion: `${name}-v1`, observedAt, providerSource: "manual", retrievalStatus: "OK", verificationSource: "MANUAL" as const, rawEvidenceRef: input.evidenceUrl }));
      await prisma.$transaction(async (tx) => {
        await tx.submissionMetricSnapshot.createMany({ data: rows });
        await tx.auditLog.create({
          data: { id: newId("auditLog"), actorType: "USER", actorId: req.auth!.userId, action: "SUBMISSION_METRICS_RECORDED", targetType: "SUBMISSION", targetId: submission.id, after: { ...Object.fromEntries(rows.map((row) => [row.metricName, row.metricValue.toString()])), evidenceUrl: input.evidenceUrl }, reason: input.note, requestId: req.requestId },
        });
        if (rows.some((row) => row.metricName === "views")) {
          await enqueueSyntheticFraudEvent(tx, submission.id, "provider.observation_corrected", observedAt);
        }
      });
      await reassess(submission.id, "METRICS", req.auth!.userId);
      sendData(req, res, { submissionId: submission.id, recorded: rows.map((row) => row.metricName) }, 201);
    }),
  );

  /**
   * Change a decision that was already made. Reserved for roles that hold `verification:approve`.
   *
   *   REOPEN       a rejected post goes back to review
   *   INVALIDATE   an approved or pending post is removed from the campaign
   *
   * A post with settled allocations cannot be invalidated here: money already posted to the
   * ledger is only ever corrected by a ledger adjustment, never by editing a submission.
   */
  router.post(
    "/admin/submissions/:id/override",
    requireConsole,
    requirePermission("verification:approve"),
    asyncRoute(async (req, res) => {
      const input = reasoned(10).extend({ action: z.enum(["REOPEN", "INVALIDATE"]) }).parse(req.body);
      const { submission } = await load(req);
      expectVersion(submission, input.expectedVersion);
      let next: "PENDING_REVIEW" | "VERIFICATION_REQUIRED" | "INVALIDATED";
      if (input.action === "REOPEN") {
        if (submission.reviewStatus !== "REJECTED") throw new DomainError("INVALID_SUBMISSION_TRANSITION", "Only a rejected submission can be reopened.");
        next = submission.verificationStatus === "VERIFIED" ? "PENDING_REVIEW" : "VERIFICATION_REQUIRED";
      } else {
        if (!["APPROVED", "PENDING_REVIEW", "VERIFICATION_REQUIRED"].includes(submission.reviewStatus)) throw new DomainError("INVALID_SUBMISSION_TRANSITION", "This submission cannot be invalidated from its current state.");
        const settled = await prisma.rewardAllocation.count({ where: { submissionId: submission.id } });
        if (settled > 0) throw new DomainError("INVALID_SUBMISSION_TRANSITION", "This post has settled earnings. Correct them with a ledger adjustment; the submission stays as it is.");
        next = "INVALIDATED";
      }
      await prisma.$transaction(async (tx) => {
        const moved = await tx.submission.updateMany({ where: { id: submission.id, version: input.expectedVersion }, data: { reviewStatus: next, holdAt: null, heldBy: null, holdReason: null, isSample: false, version: { increment: 1 } } });
        if (moved.count !== 1) throw new DomainError("INVALID_SUBMISSION_TRANSITION", "This submission changed. Reload before deciding.");
        await tx.submissionNote.create({ data: { id: newId("note"), submissionId: submission.id, authorId: req.auth!.userId, audience: "CREATOR", kind: "OVERRIDE", body: input.reason } });
        await tx.auditLog.create({
          data: { id: newId("auditLog"), actorType: "USER", actorId: req.auth!.userId, action: "SUBMISSION_DECISION_OVERRIDDEN", targetType: "SUBMISSION", targetId: submission.id, before: { reviewStatus: submission.reviewStatus, verificationStatus: submission.verificationStatus }, after: { reviewStatus: next, action: input.action }, reason: input.reason, requestId: req.requestId },
        });
        await tx.notification.create({
          data: { id: newId("notification"), userId: submission.creatorId, type: "SYSTEM", title: input.action === "REOPEN" ? "Your post is back in review" : "Your post was removed from the campaign", body: input.reason.slice(0, 240), href: `/app/submissions/${submission.id}`, dedupeKey: `override:${submission.id}:${input.expectedVersion}` },
        });
      });
      await reassess(submission.id, "DECISION", req.auth!.userId);
      sendData(req, res, { submissionId: submission.id, reviewStatus: next });
    }),
  );

  /** Integration health and the recent sync queue, for whoever runs the platform. */
  router.get(
    "/admin/integrations",
    requireConsole,
    requirePermission("settings:view"),
    asyncRoute(async (req, res) => {
      const [health, counts, recent] = await Promise.all([
        prisma.integrationHealth.findMany({ orderBy: { key: "asc" } }),
        prisma.metricSyncJob.groupBy({ by: ["status"], _count: { _all: true } }),
        prisma.metricSyncJob.findMany({ where: { status: "FAILED" }, orderBy: { createdAt: "desc" }, take: 20, select: { id: true, submissionId: true, platform: true, error: true, attempts: true, finishedAt: true } }),
      ]);
      sendData(req, res, {
        platforms: capabilities,
        health: health.map((entry) => ({ key: entry.key, lastSuccessAt: entry.lastSuccessAt?.toISOString() ?? null, lastFailureAt: entry.lastFailureAt?.toISOString() ?? null, lastError: entry.lastError, consecutiveFailures: entry.consecutiveFailures })),
        queue: Object.fromEntries(counts.map((row) => [row.status, row._count._all])),
        failures: recent.map((job) => ({ ...job, finishedAt: job.finishedAt?.toISOString() ?? null })),
      });
    }),
  );

  return router;
}
