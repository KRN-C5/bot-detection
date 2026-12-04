import { Router, type Request } from "express";
import {
  campaignClosedReason,
  draftCreateSchema,
  draftPostSchema,
  draftReviewSchema,
  draftRevisionSchema,
  nextDraftStatus,
  CLOSED_REASON_COPY,
  DomainError,
  type DraftAction,
  type DraftActor,
} from "@clipx/contracts";
import { prisma, type Prisma } from "@clipx/database";
import { newId } from "@clipx/utilities";
import { asyncRoute, param, requireAuth, requirePermission } from "../http/context.js";
import { sendData } from "../http/errors.js";
import { isCreatorViewer } from "../creator-context.js";
import { publicSubmission } from "../serializers.js";
import { prepareSubmission, writeSubmission } from "./submissions.js";

const draftInclude = {
  campaign: { include: { brand: true } },
  revisions: { orderBy: { revisionNumber: "desc" } },
  reviews: { orderBy: { createdAt: "desc" } },
  submission: true,
} as const satisfies Prisma.ContentDraftInclude;

type DraftWithRelations = Prisma.ContentDraftGetPayload<{ include: typeof draftInclude }>;

function serializeDraft(draft: DraftWithRelations) {
  return {
    id: draft.id,
    title: draft.title,
    status: draft.status,
    version: draft.version,
    currentRevision: draft.currentRevision,
    createdAt: draft.createdAt.toISOString(),
    updatedAt: draft.updatedAt.toISOString(),
    campaign: {
      id: draft.campaign.id,
      slug: draft.campaign.slug,
      title: draft.campaign.title,
      brand: draft.campaign.brand.name,
      isDemo: draft.campaign.isDemo,
      ruleVersionId: draft.campaign.activeRuleVersionId,
    },
    revisions: draft.revisions.map((revision) => ({
      id: revision.id,
      revisionNumber: revision.revisionNumber,
      mediaUrl: revision.mediaUrl,
      notes: revision.notes,
      createdAt: revision.createdAt.toISOString(),
    })),
    reviews: draft.reviews.map((review) => ({
      id: review.id,
      revisionNumber: review.revisionNumber,
      decision: review.decision,
      note: review.note,
      createdAt: review.createdAt.toISOString(),
    })),
    submission: draft.submission ? publicSubmission(draft.submission) : null,
  };
}

/** Throws unless the transition is legal for this actor. */
function assertTransition(from: string, action: DraftAction, actor: DraftActor) {
  const result = nextDraftStatus(from, action, actor);
  if (!result.ok) {
    throw new DomainError(result.reason === "WRONG_ACTOR" ? "PERMISSION_DENIED" : "INVALID_DRAFT_TRANSITION", result.message);
  }
  return result.to;
}

async function loadOwnDraft(req: Request) {
  const draft = await prisma.contentDraft.findUnique({ where: { id: param(req, "id") }, include: draftInclude });
  // Another creator's draft is reported as missing, not forbidden, so ids cannot be probed.
  if (!draft || draft.creatorId !== req.auth!.userId) throw new DomainError("PERMISSION_DENIED", "Draft not found.");
  return draft;
}

function staleVersion(): DomainError {
  return new DomainError("INVALID_DRAFT_TRANSITION", "This draft changed since you opened it. Reload and try again.");
}

export function draftsRouter(): Router {
  const router = Router();

  /** The creator's drafts with full revision and review history, plus campaigns that take new drafts. */
  router.get(
    "/drafts/me",
    requireAuth,
    asyncRoute(async (req, res) => {
      const userId = req.auth!.userId;
      const [drafts, members] = await Promise.all([
        prisma.contentDraft.findMany({
          where: { creatorId: userId },
          include: draftInclude,
          orderBy: { updatedAt: "desc" },
          take: 200,
        }),
        prisma.campaignMember.findMany({
          where: { creatorId: userId, status: "ACTIVE", campaign: { requiresDraftReview: true } },
          include: { campaign: { include: { brand: true } } },
        }),
      ]);
      const open = members.filter(
        (member) =>
          campaignClosedReason({
            status: member.campaign.status,
            visibility: member.campaign.visibility,
            startsAt: member.campaign.startsAt,
            endsAt: member.campaign.endsAt,
          }) === null,
      );
      sendData(req, res, {
        items: drafts.map(serializeDraft),
        draftCampaigns: open.map((member) => ({
          id: member.campaign.id,
          slug: member.campaign.slug,
          title: member.campaign.title,
          brand: member.campaign.brand.name,
          contentRequirements: member.campaign.contentRequirements,
        })),
      });
    }),
  );

  router.post(
    "/campaigns/:id/drafts",
    requireAuth,
    requirePermission("submission:create"),
    asyncRoute(async (req, res) => {
      const input = draftCreateSchema.parse(req.body);
      if (!isCreatorViewer(req)) throw new DomainError("PERMISSION_DENIED", "Only creator accounts can submit drafts.");
      const campaign = await prisma.campaign.findUnique({ where: { id: param(req, "id") } });
      if (!campaign) throw new DomainError("INTERNAL_ERROR", "Campaign not found.");
      if (!campaign.requiresDraftReview) {
        throw new DomainError("VALIDATION_FAILED", "This campaign does not review drafts. Submit the live post instead.");
      }
      const closed = campaignClosedReason({
        status: campaign.status,
        visibility: campaign.visibility,
        startsAt: campaign.startsAt,
        endsAt: campaign.endsAt,
      });
      if (closed) throw new DomainError("CAMPAIGN_NOT_ACTIVE", CLOSED_REASON_COPY[closed]);
      const membership = await prisma.campaignMember.findUnique({
        where: { campaignId_creatorId: { campaignId: campaign.id, creatorId: req.auth!.userId } },
      });
      if (!membership || membership.status !== "ACTIVE") {
        throw new DomainError("CREATOR_NOT_ELIGIBLE", "Join the campaign before submitting a draft.");
      }

      const draftId = newId("draft");
      const draft = await prisma.$transaction(async (tx) => {
        await tx.contentDraft.create({
          data: { id: draftId, campaignId: campaign.id, creatorId: req.auth!.userId, title: input.title },
        });
        await tx.contentDraftRevision.create({
          data: {
            id: newId("draftRevision"),
            draftId,
            revisionNumber: 1,
            mediaUrl: input.mediaUrl,
            notes: input.notes ?? null,
          },
        });
        await tx.auditLog.create({
          data: {
            id: newId("auditLog"),
            actorType: "USER",
            actorId: req.auth!.userId,
            action: "DRAFT_SUBMITTED",
            targetType: "CONTENT_DRAFT",
            targetId: draftId,
            after: { campaignId: campaign.id, revision: 1 },
            requestId: req.requestId,
          },
        });
        return tx.contentDraft.findUniqueOrThrow({ where: { id: draftId }, include: draftInclude });
      });
      sendData(req, res, { draft: serializeDraft(draft) }, 201);
    }),
  );

  router.post(
    "/drafts/:id/revisions",
    requireAuth,
    requirePermission("submission:create"),
    asyncRoute(async (req, res) => {
      const input = draftRevisionSchema.parse(req.body);
      const draft = await loadOwnDraft(req);
      const to = assertTransition(draft.status, "REVISE", "CREATOR");
      if (draft.version !== input.expectedVersion) throw staleVersion();
      const revisionNumber = draft.currentRevision + 1;

      const updated = await prisma.$transaction(async (tx) => {
        const result = await tx.contentDraft.updateMany({
          where: { id: draft.id, version: input.expectedVersion, status: draft.status },
          data: { status: to, currentRevision: revisionNumber, version: { increment: 1 } },
        });
        if (result.count !== 1) throw staleVersion();
        await tx.contentDraftRevision.create({
          data: {
            id: newId("draftRevision"),
            draftId: draft.id,
            revisionNumber,
            mediaUrl: input.mediaUrl,
            notes: input.notes ?? null,
          },
        });
        await tx.auditLog.create({
          data: {
            id: newId("auditLog"),
            actorType: "USER",
            actorId: req.auth!.userId,
            action: "DRAFT_REVISED",
            targetType: "CONTENT_DRAFT",
            targetId: draft.id,
            before: { status: draft.status },
            after: { status: to, revision: revisionNumber },
            requestId: req.requestId,
          },
        });
        return tx.contentDraft.findUniqueOrThrow({ where: { id: draft.id }, include: draftInclude });
      });
      sendData(req, res, { draft: serializeDraft(updated) });
    }),
  );

  /** After approval the creator publishes and adds the live link, which becomes a normal submission. */
  router.post(
    "/drafts/:id/post",
    requireAuth,
    requirePermission("submission:create"),
    asyncRoute(async (req, res) => {
      const input = draftPostSchema.parse(req.body);
      const draft = await loadOwnDraft(req);
      const to = assertTransition(draft.status, "POST", "CREATOR");
      if (draft.version !== input.expectedVersion) throw staleVersion();
      if (!draft.campaign.activeRuleVersionId) throw new DomainError("INTERNAL_ERROR", "Campaign rules not found.");

      const prepared = await prepareSubmission({
        campaign: draft.campaign,
        creatorId: req.auth!.userId,
        url: input.url,
        acceptedRuleVersionId: draft.campaign.activeRuleVersionId,
      });

      const updated = await prisma.$transaction(async (tx) => {
        const result = await tx.contentDraft.updateMany({
          where: { id: draft.id, version: input.expectedVersion, status: draft.status },
          data: { status: to, version: { increment: 1 } },
        });
        if (result.count !== 1) throw staleVersion();
        await writeSubmission(tx, prepared, { actorId: req.auth!.userId, requestId: req.requestId, draftId: draft.id });
        return tx.contentDraft.findUniqueOrThrow({ where: { id: draft.id }, include: draftInclude });
      });
      sendData(req, res, { draft: serializeDraft(updated) }, 201);
    }),
  );

  /** Brand side: drafts on this workspace's campaigns. */
  router.get(
    "/drafts/review-queue",
    requireAuth,
    requirePermission("submission:review"),
    asyncRoute(async (req, res) => {
      const workspace = req.auth!.user.activeWorkspace;
      if (!workspace || workspace.type !== "BRAND") {
        throw new DomainError("PERMISSION_DENIED", "Switch to a brand workspace to review drafts.");
      }
      const drafts = await prisma.contentDraft.findMany({
        where: { campaign: { organizationId: workspace.id } },
        include: { ...draftInclude, creator: { include: { profile: true } } },
        orderBy: { updatedAt: "desc" },
        take: 200,
      });
      sendData(req, res, {
        items: drafts.map((draft) => ({
          ...serializeDraft(draft),
          creator: draft.creator.profile?.displayName ?? "Creator",
        })),
      });
    }),
  );

  router.post(
    "/drafts/:id/review",
    requireAuth,
    requirePermission("submission:review"),
    asyncRoute(async (req, res) => {
      const input = draftReviewSchema.parse(req.body);
      const draft = await prisma.contentDraft.findUnique({ where: { id: param(req, "id") }, include: draftInclude });
      if (!draft) throw new DomainError("INTERNAL_ERROR", "Draft not found.");
      const ownsCampaign = req.auth!.user.activeWorkspace?.id === draft.campaign.organizationId;
      if (!ownsCampaign && !req.auth!.user.isAdmin) {
        throw new DomainError("PERMISSION_DENIED", "You cannot review drafts for this campaign.");
      }
      const action: DraftAction = input.decision;
      const to = assertTransition(draft.status, action, "BRAND");
      if (draft.version !== input.expectedVersion) throw staleVersion();

      const copy = {
        APPROVE: { title: "Your draft was approved", body: "Publish it, then add the live post link in Drafts." },
        REQUEST_CHANGES: { title: "Your draft needs changes", body: input.note ?? "See the brand's feedback in Drafts." },
        REJECT: { title: "Your draft was not approved", body: input.note ?? "See the brand's feedback in Drafts." },
      }[input.decision];

      const updated = await prisma.$transaction(async (tx) => {
        const result = await tx.contentDraft.updateMany({
          where: { id: draft.id, version: input.expectedVersion, status: draft.status },
          data: { status: to, version: { increment: 1 } },
        });
        if (result.count !== 1) throw staleVersion();
        await tx.contentDraftReview.create({
          data: {
            id: newId("draftReview"),
            draftId: draft.id,
            revisionNumber: draft.currentRevision,
            reviewerId: req.auth!.userId,
            decision: input.decision,
            note: input.note ?? null,
          },
        });
        await tx.notification.create({
          data: {
            id: newId("notification"),
            userId: draft.creatorId,
            type: "SYSTEM",
            title: copy.title,
            body: copy.body,
            href: `/app/drafts?status=${to}`,
            dedupeKey: `draft-review:${draft.id}:${input.expectedVersion}`,
          },
        });
        await tx.auditLog.create({
          data: {
            id: newId("auditLog"),
            actorType: "USER",
            actorId: req.auth!.userId,
            action: `DRAFT_${input.decision}`,
            targetType: "CONTENT_DRAFT",
            targetId: draft.id,
            before: { status: draft.status },
            after: { status: to, note: input.note ?? null },
            requestId: req.requestId,
          },
        });
        return tx.contentDraft.findUniqueOrThrow({ where: { id: draft.id }, include: draftInclude });
      });
      sendData(req, res, { draft: serializeDraft(updated) });
    }),
  );

  return router;
}
