import { Router } from "express";
import { DomainError } from "@clipx/contracts";
import { prisma } from "@clipx/database";
import { asyncRoute, requireAuth, requirePermission } from "../http/context.js";
import { sendData } from "../http/errors.js";
import { campaignInclude, serializeCampaign } from "../serializers.js";

export function brandRouter(): Router {
  const router = Router();

  router.use(requireAuth, requirePermission("campaign:read"));

  function workspaceId(req: import("express").Request): string {
    const workspace = req.auth!.user.activeWorkspace;
    if (!workspace || workspace.type !== "BRAND") {
      throw new DomainError("PERMISSION_DENIED", "Switch to a brand workspace to use this view.");
    }
    return workspace.id;
  }

  router.get(
    "/dashboard",
    asyncRoute(async (req, res) => {
      const organizationId = workspaceId(req);
      const campaigns = await prisma.campaign.findMany({
        where: { organizationId },
        include: campaignInclude,
        orderBy: { createdAt: "desc" },
      });
      const campaignIds = campaigns.map((campaign) => campaign.id);

      const [pendingReviews, submissions, members] = await Promise.all([
        prisma.submission.count({ where: { campaignId: { in: campaignIds }, reviewStatus: "PENDING_REVIEW" } }),
        prisma.submission.findMany({
          where: { campaignId: { in: campaignIds } },
          orderBy: { submittedAt: "desc" },
          take: 8,
          include: { creator: { include: { profile: true } }, campaign: true },
        }),
        prisma.campaignMember.count({ where: { campaignId: { in: campaignIds } } }),
      ]);

      const totalBudget = campaigns.reduce((sum, campaign) => sum + campaign.rewardBudgetMinor, 0n);
      const totalAllocated = campaigns.reduce((sum, campaign) => sum + campaign.allocatedMinor, 0n);
      const activeCampaigns = campaigns.filter((campaign) => campaign.status === "ACTIVE").length;

      sendData(req, res, {
        metrics: {
          activeCampaigns,
          totalBudgetMinor: totalBudget.toString(),
          totalAllocatedMinor: totalAllocated.toString(),
          pendingReviews,
          creators: members,
        },
        campaigns: campaigns.map(serializeCampaign),
        recentSubmissions: submissions.map((submission) => ({
          id: submission.id,
          status: submission.reviewStatus,
          platform: submission.platform,
          submittedAt: submission.submittedAt.toISOString(),
          creator: submission.creator.profile?.displayName ?? "Creator",
          campaign: submission.campaign.title,
          campaignId: submission.campaign.id,
          url: submission.canonicalUrl,
        })),
      });
    }),
  );

  router.get(
    "/campaigns",
    asyncRoute(async (req, res) => {
      const organizationId = workspaceId(req);
      const campaigns = await prisma.campaign.findMany({
        where: { organizationId },
        include: campaignInclude,
        orderBy: { createdAt: "desc" },
      });
      sendData(req, res, { items: campaigns.map(serializeCampaign) });
    }),
  );

  router.get(
    "/submissions",
    asyncRoute(async (req, res) => {
      const organizationId = workspaceId(req);
      const status = typeof req.query["status"] === "string" ? req.query["status"] : undefined;
      if (status && !["SUBMITTED", "VERIFYING", "VERIFICATION_REQUIRED", "PENDING_REVIEW", "APPROVED", "REJECTED", "WITHDRAWN", "INVALIDATED"].includes(status)) {
        throw new DomainError("VALIDATION_FAILED", "Unknown status filter.");
      }
      const submissions = await prisma.submission.findMany({
        where: {
          campaign: { organizationId },
          ...(status ? { reviewStatus: status as never } : {}),
        },
        include: {
          campaign: { include: { brand: true } },
          ruleVersion: { select: { rules: true } },
          creator: { include: { profile: true, creatorProfile: { select: { username: true } } } },
          snapshots: { where: { metricName: "views" }, orderBy: { observedAt: "desc" }, take: 1 },
          reviews: { orderBy: { createdAt: "desc" }, take: 5 },
          video: { select: { thumbnailUrl: true, title: true } },
          assessments: { orderBy: { createdAt: "desc" }, take: 1, select: { classification: true, attentionCount: true } },
        },
        orderBy: { submittedAt: "desc" },
        take: 200,
      });
      const tagsOf = (rules: unknown): string[] => {
        const value = rules as { requiredHashtags?: unknown; requiredMentions?: unknown } | null;
        const list = [...(Array.isArray(value?.requiredHashtags) ? value.requiredHashtags : []), ...(Array.isArray(value?.requiredMentions) ? value.requiredMentions : [])];
        return list.filter((tag): tag is string => typeof tag === "string");
      };

      sendData(req, res, {
        items: submissions.map((submission) => ({
          id: submission.id,
          url: submission.canonicalUrl,
          platform: submission.platform,
          reviewStatus: submission.reviewStatus,
          verificationStatus: submission.verificationStatus,
          verificationSource: submission.verificationSource,
          submittedAt: submission.submittedAt.toISOString(),
          version: submission.version,
          creator: submission.creator.profile?.displayName ?? "Creator",
          handle: submission.creator.creatorProfile?.username ?? null,
          campaign: submission.campaign.title,
          campaignId: submission.campaign.id,
          latestViews: submission.snapshots[0]?.metricValue.toString() ?? null,
          posterUrl: submission.video?.thumbnailUrl ?? submission.posterUrl ?? null,
          risk: submission.assessments[0]?.classification ?? null,
          attention: submission.assessments[0]?.attentionCount ?? 0,
          held: submission.holdAt !== null,
          escalated: submission.escalatedAt !== null,
          caption: submission.caption,
          // The frozen requirements this post is judged against.
          requirements: submission.campaign.contentRequirements,
          requiredTags: tagsOf(submission.ruleVersion.rules),
          history: submission.reviews.map((review) => ({
            decision: review.decision,
            reasonCode: review.reasonCode,
            note: review.note,
            createdAt: review.createdAt.toISOString(),
          })),
        })),
      });
    }),
  );

  /**
   * Payouts for this workspace, straight from the records: payout rounds, and one row per
   * earning with its gross, fee and net. Nothing here is estimated.
   */
  router.get(
    "/payouts",
    requirePermission("finance:read"),
    asyncRoute(async (req, res) => {
      const organizationId = workspaceId(req);
      const campaigns = await prisma.campaign.findMany({
        where: { organizationId },
        select: { id: true, title: true, rewardBudgetMinor: true, allocatedMinor: true, reservedMinor: true, status: true },
      });
      const ids = campaigns.map((campaign) => campaign.id);
      const titleOf = new Map(campaigns.map((campaign) => [campaign.id, campaign.title]));

      const [rounds, earnings] = await Promise.all([
        prisma.payoutRound.findMany({ where: { campaignId: { in: ids } }, orderBy: { createdAt: "desc" }, take: 100 }),
        prisma.earning.findMany({
          where: { campaignId: { in: ids } },
          include: { user: { include: { profile: true } } },
          orderBy: { createdAt: "desc" },
          take: 300,
        }),
      ]);
      const submissionIds = earnings.map((earning) => earning.submissionId).filter((id): id is string => Boolean(id));
      const submissions = await prisma.submission.findMany({
        where: { id: { in: submissionIds } },
        select: { id: true, platform: true, canonicalUrl: true, snapshots: { where: { metricName: "views" }, orderBy: { observedAt: "desc" }, take: 1, select: { metricValue: true } } },
      });
      const submissionOf = new Map(submissions.map((submission) => [submission.id, submission]));

      const sum = (statuses: string[]) => earnings.filter((earning) => statuses.includes(earning.status)).reduce((total, earning) => total + earning.grossMinor, 0n);
      const funded = campaigns.reduce((total, campaign) => total + campaign.rewardBudgetMinor, 0n);
      const allocated = campaigns.reduce((total, campaign) => total + campaign.allocatedMinor, 0n);

      sendData(req, res, {
        totals: {
          fundedMinor: funded.toString(),
          allocatedMinor: allocated.toString(),
          remainingMinor: (funded - allocated).toString(),
          // Posted but not yet released to creators.
          processingMinor: sum(["PENDING_SETTLEMENT", "ON_HOLD"]).toString(),
          releasedMinor: sum(["AVAILABLE"]).toString(),
          reversedMinor: sum(["REVERSED"]).toString(),
        },
        rounds: rounds.map((round) => ({
          id: round.id,
          campaign: titleOf.get(round.campaignId) ?? "Campaign",
          campaignId: round.campaignId,
          roundNumber: round.roundNumber,
          status: round.status,
          grossMinor: round.totalGrossMinor.toString(),
          netMinor: round.totalNetMinor.toString(),
          createdAt: round.createdAt.toISOString(),
          closedAt: round.closedAt?.toISOString() ?? null,
        })),
        earnings: earnings.map((earning) => {
          const submission = earning.submissionId ? submissionOf.get(earning.submissionId) : undefined;
          return {
            id: earning.id,
            campaign: titleOf.get(earning.campaignId) ?? "Campaign",
            creator: earning.user.profile?.displayName ?? "Creator",
            platform: submission?.platform ?? null,
            url: submission?.canonicalUrl ?? null,
            verifiedViews: submission?.snapshots[0]?.metricValue.toString() ?? null,
            status: earning.status,
            grossMinor: earning.grossMinor.toString(),
            feeMinor: earning.feeMinor.toString(),
            netMinor: earning.netMinor.toString(),
            createdAt: earning.createdAt.toISOString(),
            availableAt: earning.availableAt?.toISOString() ?? null,
          };
        }),
      });
    }),
  );

  router.get(
    "/creators",
    asyncRoute(async (req, res) => {
      const organizationId = workspaceId(req);
      const members = await prisma.campaignMember.findMany({
        where: { campaign: { organizationId } },
        include: {
          creator: { include: { profile: true, creatorProfile: true } },
          campaign: { include: { brand: true } },
        },
        orderBy: { joinedAt: "desc" },
      });
      const byCreator = new Map<
        string,
        { id: string; name: string; username: string | null; campaigns: string[]; joinedAt: Date }
      >();
      for (const member of members) {
        const existing = byCreator.get(member.creatorId);
        if (existing) {
          existing.campaigns.push(member.campaign.title);
        } else {
          byCreator.set(member.creatorId, {
            id: member.creatorId,
            name: member.creator.profile?.displayName ?? "Creator",
            username: member.creator.creatorProfile?.username ?? null,
            campaigns: [member.campaign.title],
            joinedAt: member.joinedAt,
          });
        }
      }
      sendData(req, res, { items: [...byCreator.values()] });
    }),
  );

  return router;
}
