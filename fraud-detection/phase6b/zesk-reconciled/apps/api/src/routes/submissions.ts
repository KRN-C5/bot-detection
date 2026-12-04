import { Router } from "express";
import {
  campaignClosedReason,
  reviewDecisionSchema,
  sampleClipSchema,
  submissionCreateSchema,
  DomainError,
} from "@clipx/contracts";
import { prisma, type Campaign, type Prisma, type SocialPlatform } from "@clipx/database";
import { resolveSubmittedUrl, type SupportedPlatform } from "@clipx/integrations";
import { enqueueSync } from "@clipx/database";
import { platformFetch } from "../content-runtime.js";
import { reassessSubmission } from "./content.js";
import { resolveOwningAccount } from "../youtube-accounts.js";
import { newId } from "@clipx/utilities";
import { asyncRoute, param, requireAuth, requirePermission } from "../http/context.js";
import { sendData } from "../http/errors.js";
import { publicSubmission } from "../serializers.js";
import { enqueueSyntheticFraudEvent } from "../fraud-integration.js";

export interface PreparedSubmission {
  campaignId: string;
  creatorId: string;
  ruleVersionId: string;
  socialAccountId: string | null;
  platform: SocialPlatform;
  canonicalUrl: string;
  externalContentId: string;
}

/**
 * Every server-side check a new submission must pass, shared by direct
 * submissions and the live link added to an approved draft.
 */
export async function prepareSubmission(input: {
  campaign: Campaign;
  creatorId: string;
  url: string;
  acceptedRuleVersionId: string;
  socialAccountId?: string | undefined;
}): Promise<PreparedSubmission> {
  const { campaign } = input;
  const closed = campaignClosedReason({
    status: campaign.status,
    visibility: campaign.visibility,
    startsAt: campaign.startsAt,
    endsAt: campaign.endsAt,
  });
  if (closed === "ENDED") throw new DomainError("SUBMISSION_WINDOW_EXPIRED", "This campaign has closed to new submissions.");
  if (closed) throw new DomainError("CAMPAIGN_NOT_ACTIVE", "This campaign is not accepting submissions.");
  if (campaign.activeRuleVersionId !== input.acceptedRuleVersionId) {
    throw new DomainError("CAMPAIGN_VERSION_CONFLICT", "The campaign rules changed. Reload before submitting.");
  }

  const membership = await prisma.campaignMember.findUnique({
    where: { campaignId_creatorId: { campaignId: campaign.id, creatorId: input.creatorId } },
  });
  if (!membership || membership.status !== "ACTIVE") {
    throw new DomainError("CREATOR_NOT_ELIGIBLE", "Join the campaign before submitting a clip.");
  }

  const ruleVersion = await prisma.campaignRuleVersion.findUnique({ where: { id: input.acceptedRuleVersionId } });
  if (!ruleVersion) throw new DomainError("INTERNAL_ERROR", "Campaign rules not found.");

  // A share link (vm.tiktok.com, fb.watch) is followed to the post first, over an allow-list of hosts.
  const resolved = await resolveSubmittedUrl(input.url, platformFetch());
  if (!ruleVersion.platforms.includes(resolved.platform)) {
    const accepted = ruleVersion.platforms.map((platform) => platform.charAt(0) + platform.slice(1).toLowerCase()).join(", ");
    throw new DomainError("UNSUPPORTED_PLATFORM", `This campaign accepts ${accepted} links only.`, {
      platform: resolved.platform,
      accepted: ruleVersion.platforms,
    });
  }

  const duplicate = await prisma.submission.findUnique({
    where: { platform_externalContentId: { platform: resolved.platform, externalContentId: resolved.externalContentId } },
    include: { campaign: { select: { title: true } } },
  });
  if (duplicate) {
    throw new DomainError(
      "DUPLICATE_SUBMISSION",
      duplicate.creatorId === input.creatorId
        ? `You already submitted this post to ${duplicate.campaign.title}. Each post can be submitted once.`
        : "This post has already been submitted. Each post can be submitted once.",
      { existingSubmissionId: duplicate.creatorId === input.creatorId ? duplicate.id : null },
    );
  }

  // After the duplicate check, so a post that cannot be submitted never costs a call to the platform.
  // A public link proves nothing about who owns the video: the account is attached only when the
  // platform, asked with that channel's own authorization, places the video on it.
  const socialAccountId = await resolveOwningAccount({
    creatorId: input.creatorId,
    platform: resolved.platform,
    externalContentId: resolved.externalContentId,
    socialAccountId: input.socialAccountId,
  });

  return {
    campaignId: campaign.id,
    creatorId: input.creatorId,
    ruleVersionId: input.acceptedRuleVersionId,
    socialAccountId,
    platform: resolved.platform,
    canonicalUrl: resolved.canonicalUrl,
    externalContentId: resolved.externalContentId,
  };
}

export async function writeSubmission(
  tx: Prisma.TransactionClient,
  prepared: PreparedSubmission,
  context: { actorId: string; requestId: string; draftId: string | null },
) {
  const created = await tx.submission.create({
    data: {
      id: newId("submission"),
      campaignId: prepared.campaignId,
      campaignRuleVersionId: prepared.ruleVersionId,
      creatorId: prepared.creatorId,
      socialAccountId: prepared.socialAccountId,
      platform: prepared.platform,
      canonicalUrl: prepared.canonicalUrl,
      externalContentId: prepared.externalContentId,
      reviewStatus: "VERIFICATION_REQUIRED",
      verificationStatus: "PENDING",
      verificationSource: "MANUAL",
      draftId: context.draftId,
    },
  });

  await tx.auditLog.create({
    data: {
      id: newId("auditLog"),
      actorType: "USER",
      actorId: context.actorId,
      action: "SUBMISSION_CREATED",
      targetType: "SUBMISSION",
      targetId: created.id,
      after: {
        campaignId: prepared.campaignId,
        platform: prepared.platform,
        url: prepared.canonicalUrl,
        draftId: context.draftId,
      },
      requestId: context.requestId,
    },
  });

  await tx.outboxEvent.create({
    data: {
      id: newId("outboxEvent"),
      topic: "submission.verification_required",
      payload: { submissionId: created.id, platform: prepared.platform },
    },
  });
  await enqueueSyntheticFraudEvent(tx, created.id, "submission.verification_required", created.submittedAt);

  return created;
}

/**
 * Runs a decision's writes as one transaction. If another reviewer got there first, the
 * versioned update matches no row; that is a conflict to report, and nothing is written.
 */
async function decideOnce(operations: Prisma.PrismaPromise<unknown>[]): Promise<void> {
  try {
    await prisma.$transaction(operations);
  } catch (error) {
    const code = typeof error === "object" && error !== null && "code" in error ? String(error.code) : "";
    if (code === "P2025") throw new DomainError("INVALID_SUBMISSION_TRANSITION", "This submission changed. Reload before deciding.");
    throw error;
  }
}

export function submissionsRouter(): Router {
  const router = Router();

  router.post(
    "/campaigns/:id/submissions",
    requireAuth,
    requirePermission("submission:create"),
    asyncRoute(async (req, res) => {
      const input = submissionCreateSchema.parse(req.body);
      const campaign = await prisma.campaign.findUnique({ where: { id: param(req, "id") } });
      if (!campaign) throw new DomainError("INTERNAL_ERROR", "Campaign not found.");
      if (campaign.requiresDraftReview) {
        throw new DomainError(
          "DRAFT_REVIEW_REQUIRED",
          "This campaign reviews drafts before you post. Submit a draft first, then add the live link once it is approved.",
        );
      }
      const prepared = await prepareSubmission({
        campaign,
        creatorId: req.auth!.userId,
        url: input.url,
        acceptedRuleVersionId: input.acceptedRuleVersionId,
        socialAccountId: input.socialAccountId,
      });
      const submission = await prisma.$transaction((tx) =>
        writeSubmission(tx, prepared, { actorId: req.auth!.userId, requestId: req.requestId, draftId: null }),
      );
      // Ask the platform about a real post straight away, and run the first integrity pass.
      if (!campaign.isDemo) await enqueueSync(submission.id, submission.platform as SupportedPlatform, "SCHEDULED").catch(() => null);
      await reassessSubmission(submission.id, "SUBMITTED");
      sendData(req, res, { submission: publicSubmission(submission) }, 201);
    }),
  );

  router.get(
    "/submissions/me",
    requireAuth,
    asyncRoute(async (req, res) => {
      const submissions = await prisma.submission.findMany({
        where: { creatorId: req.auth!.userId },
        orderBy: { submittedAt: "desc" },
        include: {
          campaign: { include: { brand: true } },
          snapshots: { where: { metricName: "views" }, orderBy: { observedAt: "desc" }, take: 1 },
          reviews: { orderBy: { createdAt: "desc" }, take: 1 },
        },
        take: 200,
      });
      sendData(req, res, {
        items: submissions.map((submission) => {
          const snapshot = submission.snapshots[0];
          const review = submission.reviews[0];
          return {
            ...publicSubmission(submission),
            campaign: {
              id: submission.campaign.id,
              title: submission.campaign.title,
              slug: submission.campaign.slug,
              brand: submission.campaign.brand.name,
              isDemo: submission.campaign.isDemo,
              rewardModel: submission.campaign.rewardModel,
            },
            latestViews: snapshot?.metricValue.toString() ?? null,
            evidence: snapshot
              ? {
                  observedAt: snapshot.observedAt.toISOString(),
                  source: snapshot.verificationSource,
                  provider: snapshot.providerSource,
                  // Evidence links are internal references unless they are a public URL.
                  url: snapshot.rawEvidenceRef && /^https:\/\//.test(snapshot.rawEvidenceRef) ? snapshot.rawEvidenceRef : null,
                }
              : null,
            decision: review
              ? {
                  decision: review.decision,
                  reasonCode: review.reasonCode,
                  note: review.note,
                  createdAt: review.createdAt.toISOString(),
                }
              : null,
            fromDraft: submission.draftId !== null,
          };
        }),
      });
    }),
  );

  router.get(
    "/submissions/:id",
    requireAuth,
    asyncRoute(async (req, res) => {
      const submission = await prisma.submission.findUnique({
        where: { id: param(req, "id") },
        include: {
          campaign: { include: { brand: true } },
          creator: { include: { profile: true } },
          snapshots: { where: { metricName: "views" }, orderBy: { observedAt: "desc" }, take: 200 },
          reviews: { orderBy: { createdAt: "desc" } },
        },
      });
      if (!submission) throw new DomainError("NOT_FOUND", "Submission not found.");

      const isOwner = submission.creatorId === req.auth!.userId;
      const isBrand = req.auth!.user.activeWorkspace?.id === submission.campaign.organizationId;
      if (!isOwner && !isBrand && !req.auth!.user.isAdmin) {
        throw new DomainError("PERMISSION_DENIED", "You cannot view this submission.");
      }

      sendData(req, res, {
        submission: {
          ...publicSubmission(submission),
          caption: submission.caption,
          creator: {
            id: submission.creator.id,
            displayName: submission.creator.profile?.displayName ?? "Creator",
            username: null,
          },
          campaign: {
            id: submission.campaign.id,
            title: submission.campaign.title,
            slug: submission.campaign.slug,
            brand: submission.campaign.brand.name,
            organizationId: submission.campaign.organizationId,
            isDemo: submission.campaign.isDemo,
          },
          snapshots: submission.snapshots.map((snapshot) => ({
            metric: snapshot.metricName,
            value: snapshot.metricValue.toString(),
            observedAt: snapshot.observedAt.toISOString(),
            source: snapshot.verificationSource,
          })),
          reviews: submission.reviews.map((review) => ({
            decision: review.decision,
            reasonCode: review.reasonCode,
            note: review.note,
            createdAt: review.createdAt.toISOString(),
          })),
        },
      });
    }),
  );

  /** Brand marks an approved, verified clip as a shareable example shown on Discover and the campaign page. */
  router.post(
    "/submissions/:id/sample",
    requireAuth,
    requirePermission("submission:review"),
    asyncRoute(async (req, res) => {
      const input = sampleClipSchema.parse(req.body);
      const submission = await prisma.submission.findUnique({ where: { id: param(req, "id") }, include: { campaign: true } });
      if (!submission) throw new DomainError("NOT_FOUND", "Submission not found.");
      if (req.auth!.user.activeWorkspace?.id !== submission.campaign.organizationId && !req.auth!.user.isAdmin) {
        throw new DomainError("PERMISSION_DENIED", "You cannot change this submission.");
      }
      if (input.isSample && (submission.reviewStatus !== "APPROVED" || submission.verificationStatus !== "VERIFIED")) {
        throw new DomainError("INVALID_SUBMISSION_TRANSITION", "Only an approved, verified clip can be shown as an example.");
      }
      await prisma.submission.update({
        where: { id: submission.id },
        data: { isSample: input.isSample, ...(input.posterUrl !== undefined ? { posterUrl: input.posterUrl } : {}) },
      });
      sendData(req, res, { submissionId: submission.id, isSample: input.isSample });
    }),
  );

  router.post(
    "/submissions/:id/approve",
    requireAuth,
    requirePermission("submission:review"),
    asyncRoute(async (req, res) => {
      const input = reviewDecisionSchema.parse(req.body);
      const submission = await prisma.submission.findUnique({
        where: { id: param(req, "id") },
        include: { campaign: true },
      });
      if (!submission) throw new DomainError("NOT_FOUND", "Submission not found.");
      if (req.auth!.user.activeWorkspace?.id !== submission.campaign.organizationId && !req.auth!.user.isAdmin) {
        throw new DomainError("PERMISSION_DENIED", "You cannot review this submission.");
      }
      if (submission.version !== input.expectedVersion) {
        throw new DomainError("INVALID_SUBMISSION_TRANSITION", "This submission changed. Reload before deciding.");
      }
      if (submission.reviewStatus !== "PENDING_REVIEW") {
        throw new DomainError("INVALID_SUBMISSION_TRANSITION", "Only a submission pending review can be approved.");
      }
      if (submission.verificationStatus !== "VERIFIED") {
        throw new DomainError("SOCIAL_METRICS_UNAVAILABLE", "Verify the clip before approving it.");
      }
      if (submission.holdAt) {
        throw new DomainError("INVALID_SUBMISSION_TRANSITION", "This submission is on hold. Release the hold before approving.");
      }

      const now = new Date();
      const trackingEnd = new Date(now.getTime() + 30 * 86_400_000);

      await decideOnce([
        prisma.submission.update({
          where: { id: submission.id, version: input.expectedVersion },
          data: {
            reviewStatus: "APPROVED",
            trackingStartsAt: now,
            trackingEndsAt: trackingEnd,
            version: { increment: 1 },
          },
        }),
        prisma.submissionReview.create({
          data: {
            id: newId("review"),
            submissionId: submission.id,
            reviewerId: req.auth!.userId,
            decision: "APPROVE",
            note: input.note ?? null,
            expectedVersion: input.expectedVersion,
          },
        }),
        prisma.notification.create({
          data: {
            id: newId("notification"),
            userId: submission.creatorId,
            type: "SUBMISSION_APPROVED",
            title: "Your clip was approved",
            body: "Tracking is live. Earnings settle after the campaign window closes.",
            href: `/app/submissions/${submission.id}`,
            dedupeKey: `submission-approved:${submission.id}:${input.expectedVersion}`,
          },
        }),
        prisma.auditLog.create({
          data: {
            id: newId("auditLog"),
            actorType: "USER",
            actorId: req.auth!.userId,
            action: "SUBMISSION_APPROVED",
            targetType: "SUBMISSION",
            targetId: submission.id,
            before: { reviewStatus: submission.reviewStatus },
            after: { reviewStatus: "APPROVED" },
            requestId: req.requestId,
          },
        }),
      ]);

      await reassessSubmission(submission.id, "DECISION", req.auth!.userId);
      sendData(req, res, { submissionId: submission.id, reviewStatus: "APPROVED" });
    }),
  );

  router.post(
    "/submissions/:id/reject",
    requireAuth,
    requirePermission("submission:review"),
    asyncRoute(async (req, res) => {
      const input = reviewDecisionSchema.parse(req.body);
      if (!input.reasonCode || !input.note) {
        throw new DomainError("REJECTION_REASON_REQUIRED", "Choose a reason and add a short note.");
      }
      const submission = await prisma.submission.findUnique({
        where: { id: param(req, "id") },
        include: { campaign: true },
      });
      if (!submission) throw new DomainError("NOT_FOUND", "Submission not found.");
      if (req.auth!.user.activeWorkspace?.id !== submission.campaign.organizationId && !req.auth!.user.isAdmin) {
        throw new DomainError("PERMISSION_DENIED", "You cannot review this submission.");
      }
      if (submission.version !== input.expectedVersion) {
        throw new DomainError("INVALID_SUBMISSION_TRANSITION", "This submission changed. Reload before deciding.");
      }
      if (submission.reviewStatus !== "PENDING_REVIEW") {
        throw new DomainError("INVALID_SUBMISSION_TRANSITION", "Only a submission pending review can be rejected.");
      }

      await decideOnce([
        prisma.submission.update({
          where: { id: submission.id, version: input.expectedVersion },
          data: { reviewStatus: "REJECTED", holdAt: null, heldBy: null, holdReason: null, version: { increment: 1 } },
        }),
        prisma.submissionReview.create({
          data: {
            id: newId("review"),
            submissionId: submission.id,
            reviewerId: req.auth!.userId,
            decision: "REJECT",
            reasonCode: input.reasonCode,
            note: input.note,
            expectedVersion: input.expectedVersion,
          },
        }),
        prisma.notification.create({
          data: {
            id: newId("notification"),
            userId: submission.creatorId,
            type: "SUBMISSION_REJECTED",
            title: "Your clip needs changes",
            body: input.note,
            href: `/app/submissions/${submission.id}`,
            dedupeKey: `submission-rejected:${submission.id}:${input.expectedVersion}`,
          },
        }),
        prisma.auditLog.create({
          data: {
            id: newId("auditLog"),
            actorType: "USER",
            actorId: req.auth!.userId,
            action: "SUBMISSION_REJECTED",
            targetType: "SUBMISSION",
            targetId: submission.id,
            after: { reasonCode: input.reasonCode, note: input.note },
            requestId: req.requestId,
          },
        }),
      ]);

      await reassessSubmission(submission.id, "DECISION", req.auth!.userId);
      sendData(req, res, { submissionId: submission.id, reviewStatus: "REJECTED" });
    }),
  );

  return router;
}
