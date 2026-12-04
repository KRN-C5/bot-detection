import { Router } from "express";
import { z } from "zod";
import { adminCampaignDecisionSchema, manualVerificationSchema, nextCampaignStatus, DomainError } from "@clipx/contracts";
import { revokeAllSessions } from "@clipx/auth";
import { prisma, type Prisma } from "@clipx/database";
import { releasePayoutRound, settleCampaign } from "@clipx/reward-engine";
import { maskEmail, newId } from "@clipx/utilities";
import { asyncRoute, can, param, requireAuth, requireConsole, requirePermission } from "../http/context.js";
import { sendData } from "../http/errors.js";
import { campaignInclude, serializeCampaign } from "../serializers.js";
import { reassessSubmission } from "./content.js";

const listQuery = z.object({
  q: z.string().trim().max(80).optional(),
  status: z.string().trim().max(40).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(25),
  offset: z.coerce.number().int().min(0).max(100_000).default(0),
});

const REVIEW_STATUSES = ["SUBMITTED", "VERIFYING", "VERIFICATION_REQUIRED", "PENDING_REVIEW", "APPROVED", "REJECTED", "WITHDRAWN", "INVALIDATED"];

export function adminRouter(): Router {
  const router = Router();
  // Any team role opens the console. Every route below names the permission it needs: deny by default.
  router.use(requireAuth, requireConsole);

  router.get(
    "/dashboard",
    asyncRoute(async (req, res) => {
      const [pendingCampaigns, pendingReviews, verificationQueue, openFraud, ledgerEntries, recentAudit] =
        await Promise.all([
          prisma.campaign.count({ where: { status: "PENDING_REVIEW" } }),
          prisma.submission.count({ where: { reviewStatus: "PENDING_REVIEW" } }),
          prisma.submission.count({ where: { reviewStatus: "VERIFICATION_REQUIRED" } }),
          prisma.fraudCase.count({ where: { status: { in: ["OPEN", "INVESTIGATING", "HOLD_PLACED"] } } }),
          prisma.ledgerEntry.count(),
          prisma.auditLog.findMany({ orderBy: { createdAt: "desc" }, take: 8, include: { actor: { include: { profile: true } } } }),
        ]);

      const postedRounds = await prisma.payoutRound.findMany({
        where: { status: { in: ["CLOSED", "POSTED"] } },
        include: { campaign: true },
        orderBy: { createdAt: "desc" },
        take: 8,
      });

      const postEvents = await prisma.auditLog.findMany({
        where: {
          action: "PAYOUT_ROUND_POSTED",
          targetId: { in: postedRounds.map((round) => round.id) },
        },
        orderBy: { createdAt: "desc" },
      });
      const postedByRound = new Map<string, string | null>();
      for (const event of postEvents) {
        if (event.targetId && !postedByRound.has(event.targetId)) {
          postedByRound.set(event.targetId, event.actorId);
        }
      }

      const [users, creators, brands, activeCampaigns, pendingRounds, pendingWithdrawals, newInquiries, revenue] = await Promise.all([
        prisma.user.count({ where: { status: "ACTIVE" } }),
        prisma.creatorProfile.count(),
        prisma.organization.count({ where: { type: "BRAND" } }),
        prisma.campaign.count({ where: { status: "ACTIVE" } }),
        prisma.payoutRound.count({ where: { status: "POSTED" } }),
        prisma.withdrawal.count({ where: { status: { in: ["REQUESTED", "PROCESSING"] } } }),
        prisma.inquiry.count({ where: { createdAt: { gte: new Date(Date.now() - 7 * 86_400_000) } } }),
        // Platform revenue is read from the ledger's revenue accounts, never recomputed.
        can(req, "finance:view")
          ? prisma.balanceProjection.aggregate({ where: { account: { class: "REVENUE" } }, _sum: { balanceMinor: true } })
          : null,
      ]);

      sendData(req, res, {
        metrics: { pendingCampaigns, pendingReviews, verificationQueue, openFraud, ledgerEntries },
        overview: {
          users,
          creators,
          brands,
          activeCampaigns,
          pendingSubmissions: pendingReviews + verificationQueue,
          pendingPayouts: pendingRounds + pendingWithdrawals,
          openIssues: openFraud + pendingCampaigns,
          newInquiries,
          revenueMinor: revenue ? (revenue._sum.balanceMinor ?? 0n).toString() : null,
        },
        postedRounds: postedRounds.map((round) => ({
          id: round.id,
          campaign: round.campaign.title,
          campaignId: round.campaignId,
          status: round.status,
          grossMinor: round.totalGrossMinor.toString(),
          netMinor: round.totalNetMinor.toString(),
          postedBy: postedByRound.get(round.id) ?? null,
          createdAt: round.createdAt.toISOString(),
        })),
        recentAudit: recentAudit.map((log) => ({
          id: log.id,
          actor: log.actor?.profile?.displayName ?? "System",
          action: log.action,
          targetType: log.targetType,
          targetId: log.targetId,
          createdAt: log.createdAt.toISOString(),
        })),
      });
    }),
  );

  router.get(
    "/campaigns",
    requirePermission("campaigns:view"),
    asyncRoute(async (req, res) => {
      const query = listQuery.parse(req.query);
      const where: Prisma.CampaignWhereInput = {};
      if (query.status) where.status = query.status as never;
      if (query.q) {
        where.OR = [
          { title: { contains: query.q, mode: "insensitive" } },
          { brand: { name: { contains: query.q, mode: "insensitive" } } },
        ];
      }
      const [campaigns, total, byStatus] = await Promise.all([
        prisma.campaign.findMany({
          where,
          include: campaignInclude,
          orderBy: [{ createdAt: "desc" }, { id: "asc" }],
          skip: query.offset,
          take: query.limit,
        }),
        prisma.campaign.count({ where }),
        prisma.campaign.groupBy({ by: ["status"], _count: { _all: true } }),
      ]);
      sendData(req, res, {
        items: campaigns.map((campaign) => ({
          ...serializeCampaign(campaign),
          featured: campaign.featuredAt !== null,
          category: campaign.category,
        })),
        total,
        counts: Object.fromEntries(byStatus.map((row) => [row.status, row._count._all])),
      });
    }),
  );

  /** Pause, resume, close, suspend, reinstate or archive. The lifecycle table decides what is legal. */
  router.post(
    "/campaigns/:id/lifecycle",
    requirePermission("campaigns:manage"),
    asyncRoute(async (req, res) => {
      const input = z
        .object({
          action: z.enum(["pause", "resume", "close", "suspend", "reinstate", "archive"]),
          expectedVersion: z.coerce.number().int().min(0),
          reason: z.string().trim().max(500).optional(),
        })
        .parse(req.body);
      const campaign = await prisma.campaign.findUnique({ where: { id: param(req, "id") } });
      if (!campaign) throw new DomainError("INTERNAL_ERROR", "Campaign not found.");
      const result = nextCampaignStatus({ from: campaign.status, action: input.action, actor: "admin", reason: input.reason, endsAt: campaign.endsAt });
      if (!result.ok) {
        throw new DomainError(
          result.reason === "REASON_REQUIRED" ? "VALIDATION_FAILED" : "INVALID_CAMPAIGN_TRANSITION",
          result.reason === "REASON_REQUIRED"
            ? "Add a reason. It is recorded in the audit trail."
            : result.reason === "ENDED"
              ? "This campaign has passed its end date."
              : `A ${campaign.status.toLowerCase().replaceAll("_", " ")} campaign cannot be changed this way.`,
        );
      }
      await prisma.$transaction(async (tx) => {
        const updated = await tx.campaign.updateMany({
          where: { id: campaign.id, version: input.expectedVersion, status: campaign.status },
          data: { status: result.to as never, version: { increment: 1 } },
        });
        if (updated.count !== 1) throw new DomainError("CAMPAIGN_VERSION_CONFLICT", "This campaign changed. Reload and try again.");
        await tx.auditLog.create({
          data: {
            id: newId("auditLog"),
            actorType: "USER",
            actorId: req.auth!.userId,
            action: `CAMPAIGN_${input.action.toUpperCase()}`,
            targetType: "CAMPAIGN",
            targetId: campaign.id,
            before: { status: campaign.status },
            after: { status: result.to },
            ...(input.reason ? { reason: input.reason } : {}),
            requestId: req.requestId,
          },
        });
      });
      sendData(req, res, { campaignId: campaign.id, status: result.to });
    }),
  );

  /** Featured campaigns lead the Discover page. Only a live, public campaign can be featured. */
  router.post(
    "/campaigns/:id/feature",
    requirePermission("campaigns:manage"),
    asyncRoute(async (req, res) => {
      const input = z.object({ featured: z.boolean() }).parse(req.body);
      const campaign = await prisma.campaign.findUnique({ where: { id: param(req, "id") } });
      if (!campaign) throw new DomainError("INTERNAL_ERROR", "Campaign not found.");
      if (input.featured && (campaign.status !== "ACTIVE" || campaign.visibility === "PRIVATE")) {
        throw new DomainError("INVALID_CAMPAIGN_TRANSITION", "Only a live, listed campaign can be featured.");
      }
      await prisma.$transaction([
        prisma.campaign.update({ where: { id: campaign.id }, data: { featuredAt: input.featured ? new Date() : null } }),
        prisma.auditLog.create({
          data: {
            id: newId("auditLog"),
            actorType: "USER",
            actorId: req.auth!.userId,
            action: input.featured ? "CAMPAIGN_FEATURED" : "CAMPAIGN_UNFEATURED",
            targetType: "CAMPAIGN",
            targetId: campaign.id,
            requestId: req.requestId,
          },
        }),
      ]);
      sendData(req, res, { campaignId: campaign.id, featured: input.featured });
    }),
  );

  router.post(
    "/campaigns/:id/approve",
    requirePermission("campaigns:approve"),
    asyncRoute(async (req, res) => {
      const input = adminCampaignDecisionSchema.parse(req.body);
      const campaign = await prisma.campaign.findUnique({ where: { id: param(req, "id") } });
      if (!campaign) throw new DomainError("INTERNAL_ERROR", "Campaign not found.");
      if (campaign.version !== input.expectedVersion) {
        throw new DomainError("CAMPAIGN_VERSION_CONFLICT", "This campaign changed. Reload before deciding.");
      }
      if (campaign.status !== "PENDING_REVIEW") {
        throw new DomainError("INVALID_CAMPAIGN_TRANSITION", "This campaign is not awaiting review.");
      }
      await prisma.$transaction([
        prisma.campaign.update({
          where: { id: campaign.id, version: input.expectedVersion },
          data: { status: "APPROVED", approvedAt: new Date(), version: { increment: 1 } },
        }),
        prisma.auditLog.create({
          data: {
            id: newId("auditLog"),
            actorType: "USER",
            actorId: req.auth!.userId,
            action: "CAMPAIGN_APPROVED",
            targetType: "CAMPAIGN",
            targetId: campaign.id,
            reason: input.reason,
            before: { status: campaign.status },
            after: { status: "APPROVED" },
            requestId: req.requestId,
          },
        }),
      ]);
      sendData(req, res, { campaignId: campaign.id, status: "APPROVED" });
    }),
  );

  router.post(
    "/campaigns/:id/reject",
    requirePermission("campaigns:reject"),
    asyncRoute(async (req, res) => {
      const input = adminCampaignDecisionSchema.parse(req.body);
      const campaign = await prisma.campaign.findUnique({ where: { id: param(req, "id") } });
      if (!campaign) throw new DomainError("INTERNAL_ERROR", "Campaign not found.");
      if (campaign.version !== input.expectedVersion || campaign.status !== "PENDING_REVIEW") {
        throw new DomainError("INVALID_CAMPAIGN_TRANSITION", "This campaign changed. Reload before deciding.");
      }
      await prisma.$transaction([
        prisma.campaign.update({
          where: { id: campaign.id, version: input.expectedVersion },
          data: { status: "REJECTED", version: { increment: 1 } },
        }),
        prisma.auditLog.create({
          data: {
            id: newId("auditLog"),
            actorType: "USER",
            actorId: req.auth!.userId,
            action: "CAMPAIGN_REJECTED",
            targetType: "CAMPAIGN",
            targetId: campaign.id,
            reason: input.reason,
            requestId: req.requestId,
          },
        }),
      ]);
      sendData(req, res, { campaignId: campaign.id, status: "REJECTED" });
    }),
  );

  router.get(
    "/submissions",
    requirePermission("submissions:view"),
    asyncRoute(async (req, res) => {
      const query = listQuery.parse(req.query);
      const where: Prisma.SubmissionWhereInput = {};
      // "Escalated" and "On hold" are queues, not review states.
      if (query.status === "ESCALATED") where.escalatedAt = { not: null };
      else if (query.status === "ON_HOLD") where.holdAt = { not: null };
      else if (query.status) {
        if (!REVIEW_STATUSES.includes(query.status)) throw new DomainError("VALIDATION_FAILED", "Unknown status filter.");
        where.reviewStatus = query.status as never;
      }
      if (query.q) {
        where.OR = [
          { campaign: { title: { contains: query.q, mode: "insensitive" } } },
          { creator: { profile: { displayName: { contains: query.q, mode: "insensitive" } } } },
        ];
      }
      const [total, byStatus, escalated, held] = await Promise.all([
        prisma.submission.count({ where }),
        prisma.submission.groupBy({ by: ["reviewStatus"], _count: { _all: true } }),
        prisma.submission.count({ where: { escalatedAt: { not: null } } }),
        prisma.submission.count({ where: { holdAt: { not: null } } }),
      ]);
      const submissions = await prisma.submission.findMany({
        where,
        include: {
          campaign: { include: { brand: true } },
          creator: { include: { profile: true } },
          snapshots: { where: { metricName: "views" }, orderBy: { observedAt: "desc" }, take: 1 },
        },
        orderBy: [{ submittedAt: "desc" }, { id: "asc" }],
        skip: query.offset,
        take: query.limit,
      });
      sendData(req, res, {
        total,
        counts: { ...Object.fromEntries(byStatus.map((row) => [row.reviewStatus, row._count._all])), ESCALATED: escalated, ON_HOLD: held },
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
          creatorId: submission.creatorId,
          campaign: submission.campaign.title,
          campaignId: submission.campaign.id,
          brand: submission.campaign.brand.name,
          latestViews: submission.snapshots[0]?.metricValue.toString() ?? null,
        })),
      });
    }),
  );

  router.post(
    "/submissions/:id/verify-manual",
    requirePermission("submissions:approve"),
    asyncRoute(async (req, res) => {
      const input = manualVerificationSchema.parse(req.body);
      const submission = await prisma.submission.findUnique({ where: { id: param(req, "id") } });
      if (!submission) throw new DomainError("INTERNAL_ERROR", "Submission not found.");
      if (submission.reviewStatus !== "VERIFICATION_REQUIRED") {
        throw new DomainError("INVALID_SUBMISSION_TRANSITION", "This submission is not awaiting verification.");
      }

      const observedAt = new Date();
      const trackingEnd = new Date(observedAt.getTime() + 30 * 86_400_000);

      await prisma.$transaction([
        prisma.submissionMetricSnapshot.create({
          data: {
            id: newId("snapshot"),
            submissionId: submission.id,
            metricName: "views",
            metricValue: BigInt(input.observedViews),
            metricDefinitionVersion: "views-v1",
            observedAt,
            providerSource: "manual",
            retrievalStatus: "OK",
            verificationSource: "MANUAL",
            rawEvidenceRef: input.evidenceUrl,
          },
        }),
        prisma.submission.update({
          where: { id: submission.id },
          data: {
            reviewStatus: "PENDING_REVIEW",
            verificationStatus: "VERIFIED",
            verificationSource: "MANUAL",
            publishedAt: new Date(input.publishedAt),
            trackingStartsAt: observedAt,
            trackingEndsAt: trackingEnd,
            version: { increment: 1 },
          },
        }),
        prisma.auditLog.create({
          data: {
            id: newId("auditLog"),
            actorType: "USER",
            actorId: req.auth!.userId,
            action: "SUBMISSION_MANUALLY_VERIFIED",
            targetType: "SUBMISSION",
            targetId: submission.id,
            after: {
              observedViews: input.observedViews,
              evidenceUrl: input.evidenceUrl,
              note: input.note,
            },
            requestId: req.requestId,
          },
        }),
      ]);

      await reassessSubmission(submission.id, "VERIFIED", req.auth!.userId);
      sendData(req, res, { submissionId: submission.id, reviewStatus: "PENDING_REVIEW", verificationStatus: "VERIFIED" });
    }),
  );

  router.post(
    "/campaigns/:id/settle",
    requirePermission("payouts:manage"),
    asyncRoute(async (req, res) => {
      const summary = await settleCampaign(param(req, "id") ?? "", req.auth!.userId);
      sendData(req, res, summary);
    }),
  );

  router.post(
    "/payout-rounds/:id/release",
    requirePermission("payouts:approve"),
    asyncRoute(async (req, res) => {
      const summary = await releasePayoutRound(param(req, "id") ?? "", req.auth!.userId);
      sendData(req, res, summary);
    }),
  );

  router.get(
    "/ledger/transactions",
    requirePermission("finance:view"),
    asyncRoute(async (req, res) => {
      const transactions = await prisma.ledgerTransaction.findMany({
        orderBy: { createdAt: "desc" },
        take: 50,
        include: { entries: { include: { account: true } } },
      });
      sendData(req, res, {
        items: transactions.map((transaction) => ({
          id: transaction.id,
          kind: transaction.kind,
          referenceType: transaction.referenceType,
          referenceId: transaction.referenceId,
          createdAt: transaction.createdAt.toISOString(),
          metadata: transaction.metadata,
          entries: transaction.entries.map((entry) => ({
            accountCode: entry.account.code,
            accountName: entry.account.name,
            subledgerKey: entry.account.subledgerKey,
            direction: entry.direction,
            amountMinor: entry.amountMinor.toString(),
          })),
        })),
      });
    }),
  );

  router.get(
    "/audit-logs",
    requirePermission("audit:view"),
    asyncRoute(async (req, res) => {
      const query = listQuery.parse(req.query);
      const where: Prisma.AuditLogWhereInput = query.q
        ? { OR: [{ action: { contains: query.q.toUpperCase().replaceAll(" ", "_") } }, { targetId: { contains: query.q } }] }
        : {};
      const [logs, total] = await Promise.all([
        prisma.auditLog.findMany({
          where,
          include: { actor: { include: { profile: true } } },
          orderBy: [{ createdAt: "desc" }, { id: "asc" }],
          skip: query.offset,
          take: query.limit,
        }),
        prisma.auditLog.count({ where }),
      ]);
      sendData(req, res, {
        total,
        items: logs.map((log) => ({
          id: log.id,
          actorId: log.actorId,
          actor: log.actor?.profile?.displayName ?? (log.actorType === "USER" ? "Unknown" : "System"),
          action: log.action,
          targetType: log.targetType,
          targetId: log.targetId,
          reason: log.reason,
          createdAt: log.createdAt.toISOString(),
        })),
      });
    }),
  );

  /** Creator accounts and brand workspaces. `kind` picks the list; team members live under /team. */
  router.get(
    "/users",
    requirePermission("users:view"),
    asyncRoute(async (req, res) => {
      const query = listQuery.parse(req.query);
      const where: Prisma.UserWhereInput = { creatorProfile: { isNot: null }, status: { not: "DELETED" } };
      if (query.status) where.status = query.status as never;
      if (query.q) {
        where.OR = [
          { email: { contains: query.q, mode: "insensitive" } },
          { profile: { displayName: { contains: query.q, mode: "insensitive" } } },
          { creatorProfile: { username: { contains: query.q, mode: "insensitive" } } },
        ];
      }
      const [users, total] = await Promise.all([
        prisma.user.findMany({
          where,
          include: {
            profile: true,
            creatorProfile: true,
            _count: { select: { campaignMembers: true, submissions: true } },
          },
          orderBy: [{ createdAt: "desc" }, { id: "asc" }],
          skip: query.offset,
          take: query.limit,
        }),
        prisma.user.count({ where }),
      ]);
      const showEmail = can(req, "users:edit") || can(req, "users:manage");
      sendData(req, res, {
        total,
        items: users.map((user) => ({
          id: user.id,
          // Full addresses only for roles that manage accounts; viewers get a masked form.
          email: showEmail ? user.email : maskEmail(user.email),
          displayName: user.profile?.displayName ?? null,
          username: user.creatorProfile?.username ?? null,
          status: user.status,
          isDemo: user.email.endsWith(".test"),
          campaigns: user._count.campaignMembers,
          submissions: user._count.submissions,
          createdAt: user.createdAt.toISOString(),
        })),
      });
    }),
  );

  router.post(
    "/users/:id/status",
    requirePermission("users:manage"),
    asyncRoute(async (req, res) => {
      const input = z.object({ status: z.enum(["ACTIVE", "SUSPENDED"]), reason: z.string().trim().min(3).max(500) }).parse(req.body);
      const user = await prisma.user.findUnique({ where: { id: param(req, "id") }, include: { userRoles: { include: { role: true } } } });
      if (!user) throw new DomainError("VALIDATION_FAILED", "Account not found.");
      // Team accounts are managed under Team, with its stricter guards.
      if (user.isPlatformOwner || user.userRoles.some((entry) => entry.role.isPlatform)) {
        throw new DomainError("PERMISSION_DENIED", "Team accounts are managed under Team.");
      }
      if (user.status === input.status) {
        sendData(req, res, { userId: user.id, status: user.status });
        return;
      }
      await prisma.$transaction([
        prisma.user.update({ where: { id: user.id }, data: { status: input.status, version: { increment: 1 } } }),
        prisma.auditLog.create({
          data: {
            id: newId("auditLog"),
            actorType: "USER",
            actorId: req.auth!.userId,
            action: input.status === "SUSPENDED" ? "USER_SUSPENDED" : "USER_RESTORED",
            targetType: "USER",
            targetId: user.id,
            before: { status: user.status },
            after: { status: input.status },
            reason: input.reason,
            requestId: req.requestId,
          },
        }),
      ]);
      if (input.status === "SUSPENDED") await revokeAllSessions(user.id, "ACCOUNT_SUSPENDED");
      sendData(req, res, { userId: user.id, status: input.status });
    }),
  );

  router.get(
    "/brands",
    requirePermission("brands:view"),
    asyncRoute(async (req, res) => {
      const query = listQuery.parse(req.query);
      const where: Prisma.OrganizationWhereInput = { type: "BRAND" };
      if (query.status) where.status = query.status;
      if (query.q) where.name = { contains: query.q, mode: "insensitive" };
      const [organizations, total] = await Promise.all([
        prisma.organization.findMany({
          where,
          include: { _count: { select: { campaigns: true, members: true } }, brands: { select: { name: true }, take: 3 } },
          orderBy: [{ createdAt: "desc" }, { id: "asc" }],
          skip: query.offset,
          take: query.limit,
        }),
        prisma.organization.count({ where }),
      ]);
      const ids = organizations.map((organization) => organization.id);
      const [live, budgets] = await Promise.all([
        prisma.campaign.groupBy({ by: ["organizationId"], where: { organizationId: { in: ids }, status: "ACTIVE" }, _count: { _all: true } }),
        prisma.campaign.groupBy({ by: ["organizationId"], where: { organizationId: { in: ids } }, _sum: { rewardBudgetMinor: true, allocatedMinor: true } }),
      ]);
      const liveBy = new Map(live.map((row) => [row.organizationId, row._count._all]));
      const budgetBy = new Map(budgets.map((row) => [row.organizationId, row._sum]));
      sendData(req, res, {
        total,
        items: organizations.map((organization) => ({
          id: organization.id,
          name: organization.name,
          status: organization.status,
          brands: organization.brands.map((brand) => brand.name),
          members: organization._count.members,
          campaigns: organization._count.campaigns,
          liveCampaigns: liveBy.get(organization.id) ?? 0,
          budgetMinor: (budgetBy.get(organization.id)?.rewardBudgetMinor ?? 0n).toString(),
          allocatedMinor: (budgetBy.get(organization.id)?.allocatedMinor ?? 0n).toString(),
          createdAt: organization.createdAt.toISOString(),
        })),
      });
    }),
  );

  router.post(
    "/brands/:id/status",
    requirePermission("brands:manage"),
    asyncRoute(async (req, res) => {
      const input = z.object({ status: z.enum(["ACTIVE", "SUSPENDED"]), reason: z.string().trim().min(3).max(500) }).parse(req.body);
      const organization = await prisma.organization.findUnique({ where: { id: param(req, "id") } });
      if (!organization || organization.type !== "BRAND") throw new DomainError("VALIDATION_FAILED", "Brand workspace not found.");
      await prisma.$transaction([
        prisma.organization.update({ where: { id: organization.id }, data: { status: input.status, version: { increment: 1 } } }),
        prisma.auditLog.create({
          data: {
            id: newId("auditLog"),
            actorType: "USER",
            actorId: req.auth!.userId,
            action: input.status === "SUSPENDED" ? "BRAND_SUSPENDED" : "BRAND_RESTORED",
            targetType: "ORGANIZATION",
            targetId: organization.id,
            before: { status: organization.status },
            after: { status: input.status },
            reason: input.reason,
            requestId: req.requestId,
          },
        }),
      ]);
      sendData(req, res, { organizationId: organization.id, status: input.status });
    }),
  );

  router.get(
    "/payouts",
    requirePermission("payouts:view"),
    asyncRoute(async (req, res) => {
      const [rounds, withdrawals] = await Promise.all([
        prisma.payoutRound.findMany({ include: { campaign: { include: { brand: true } } }, orderBy: { createdAt: "desc" }, take: 60 }),
        prisma.withdrawal.findMany({ include: { creator: { include: { profile: true } } }, orderBy: { requestedAt: "desc" }, take: 60 }),
      ]);
      const postEvents = await prisma.auditLog.findMany({
        where: { action: "PAYOUT_ROUND_POSTED", targetId: { in: rounds.map((round) => round.id) } },
        orderBy: { createdAt: "desc" },
      });
      const postedBy = new Map<string, string | null>();
      for (const event of postEvents) if (!postedBy.has(event.targetId)) postedBy.set(event.targetId, event.actorId);
      sendData(req, res, {
        rounds: rounds.map((round) => ({
          id: round.id,
          campaign: round.campaign.title,
          campaignId: round.campaignId,
          brand: round.campaign.brand.name,
          status: round.status,
          grossMinor: round.totalGrossMinor.toString(),
          netMinor: round.totalNetMinor.toString(),
          // Maker-checker: the operator who posted a round cannot release it.
          postedBySelf: postedBy.get(round.id) === req.auth!.userId,
          createdAt: round.createdAt.toISOString(),
        })),
        withdrawals: withdrawals.map((withdrawal) => ({
          id: withdrawal.id,
          creator: withdrawal.creator.profile?.displayName ?? "Creator",
          status: withdrawal.status,
          amountMinor: withdrawal.requestedAmountMinor.toString(),
          createdAt: withdrawal.requestedAt.toISOString(),
        })),
      });
    }),
  );

  /** Platform totals for Reports and analytics. Every figure is an aggregate over stored records. */
  router.get(
    "/analytics",
    requirePermission("analytics:view"),
    asyncRoute(async (req, res) => {
      const since = new Date(Date.now() - 30 * 86_400_000);
      const [usersByDay, submissionsByDay, platformMix, statusMix, budget, feeAccount] = await Promise.all([
        prisma.$queryRaw<Array<{ day: Date; count: bigint }>>`
          SELECT date_trunc('day', "createdAt") AS day, count(*)::bigint AS count
          FROM users WHERE "createdAt" >= ${since} GROUP BY 1 ORDER BY 1`,
        prisma.$queryRaw<Array<{ day: Date; count: bigint }>>`
          SELECT date_trunc('day', "submittedAt") AS day, count(*)::bigint AS count
          FROM submissions WHERE "submittedAt" >= ${since} GROUP BY 1 ORDER BY 1`,
        prisma.submission.groupBy({ by: ["platform"], _count: { _all: true } }),
        prisma.campaign.groupBy({ by: ["status"], _count: { _all: true } }),
        prisma.campaign.aggregate({ _sum: { rewardBudgetMinor: true, allocatedMinor: true, reservedMinor: true } }),
        prisma.balanceProjection.findMany({ where: { account: { class: "REVENUE" } }, include: { account: true } }),
      ]);
      const series = (rows: Array<{ day: Date; count: bigint }>) =>
        rows.map((row) => ({ date: row.day.toISOString().slice(0, 10), value: Number(row.count) }));
      sendData(req, res, {
        signups: series(usersByDay),
        submissions: series(submissionsByDay),
        platforms: platformMix.map((row) => ({ platform: row.platform, count: row._count._all })),
        campaignStatus: statusMix.map((row) => ({ status: row.status, count: row._count._all })),
        budget: {
          fundedMinor: (budget._sum.rewardBudgetMinor ?? 0n).toString(),
          allocatedMinor: (budget._sum.allocatedMinor ?? 0n).toString(),
          reservedMinor: (budget._sum.reservedMinor ?? 0n).toString(),
        },
        // One figure per revenue account: sub-ledgers (per campaign, per creator) are summed.
        feeAccounts: [...feeAccount
          .reduce((byCode, row) => {
            const entry = byCode.get(row.account.code) ?? { code: row.account.code, name: row.account.name, balance: 0n };
            entry.balance += row.balanceMinor;
            return byCode.set(row.account.code, entry);
          }, new Map<string, { code: string; name: string; balance: bigint }>())
          .values()].map((entry) => ({ code: entry.code, name: entry.name, balanceMinor: entry.balance.toString() })),
      });
    }),
  );

  router.get(
    "/settings",
    requirePermission("settings:view"),
    asyncRoute(async (req, res) => {
      const [flags, settings] = await Promise.all([
        prisma.featureFlag.findMany({ orderBy: { key: "asc" } }),
        prisma.platformSetting.findMany({ orderBy: { key: "asc" } }),
      ]);
      sendData(req, res, {
        flags: flags.map((flag) => ({ key: flag.key, enabled: flag.enabled, description: flag.description, updatedAt: flag.updatedAt.toISOString() })),
        settings: settings.map((setting) => ({ key: setting.key, value: setting.value, updatedAt: setting.updatedAt.toISOString() })),
      });
    }),
  );

  router.patch(
    "/settings/flags/:key",
    requirePermission("settings:edit"),
    asyncRoute(async (req, res) => {
      const input = z.object({ enabled: z.boolean() }).parse(req.body);
      const key = param(req, "key");
      const flag = await prisma.featureFlag.findUnique({ where: { key } });
      if (!flag) throw new DomainError("VALIDATION_FAILED", "Unknown feature flag.");
      // Integration flags stay off until their credentials exist; the console cannot fake a connection.
      if (input.enabled && key.endsWith("_AUTO_VERIFY")) {
        throw new DomainError("VALIDATION_FAILED", "Automatic verification needs platform credentials before it can be switched on.");
      }
      await prisma.$transaction([
        prisma.featureFlag.update({ where: { key }, data: { enabled: input.enabled, updatedBy: req.auth!.userId } }),
        prisma.auditLog.create({
          data: {
            id: newId("auditLog"),
            actorType: "USER",
            actorId: req.auth!.userId,
            action: "FEATURE_FLAG_CHANGED",
            targetType: "FEATURE_FLAG",
            targetId: key,
            before: { enabled: flag.enabled },
            after: { enabled: input.enabled },
            requestId: req.requestId,
          },
        }),
      ]);
      sendData(req, res, { key, enabled: input.enabled });
    }),
  );

  /** Call and demo requests from the public site, newest first. */
  router.get(
    "/inquiries",
    requirePermission("reports:view"),
    asyncRoute(async (req, res) => {
      const inquiries = await prisma.inquiry.findMany({ orderBy: { createdAt: "desc" }, take: 100 });
      sendData(req, res, {
        items: inquiries.map(({ submissionKey: _key, ...inquiry }) => ({
          ...inquiry,
          createdAt: inquiry.createdAt.toISOString(),
        })),
      });
    }),
  );

  return router;
}
