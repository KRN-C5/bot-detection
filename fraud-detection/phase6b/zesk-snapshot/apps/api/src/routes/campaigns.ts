import { Router } from "express";
import {
  applyCampaignSchema,
  campaignCreateSchema,
  campaignListQuery,
  campaignNextAction,
  campaignTransitionSchema,
  evaluateApply,
  evaluateJoin,
  fundingOrderSchema,
  fundingQuoteSchema,
  joinCampaignSchema,
  qualificationPercent,
  DomainError,
  type PublicCampaign,
} from "@clipx/contracts";
import type { Env } from "@clipx/config";
import { prisma, readTrending, type ContentType, type Prisma, type RewardModel, type SocialPlatform } from "@clipx/database";
import { postFunding } from "@clipx/financial-engine";
import { selectPaymentAdapter } from "@clipx/integrations";
import { applyBps, newId, slugify } from "@clipx/utilities";
import { asyncRoute, param, requireAuth, requirePermission } from "../http/context.js";
import { idempotency, sendData } from "../http/errors.js";
import { inferResourceKind, validateResourceUrl } from "../safe-url.js";
import { decodeOffset, encodeOffset, filterCampaigns, sortCampaigns } from "../catalog.js";
import { countBy, isCreatorViewer, participationFor, viewerRecords, type ViewerRecords } from "../creator-context.js";
import {
  campaignInclude,
  publicSubmission,
  serializeCampaign,
  serializeSample,
  toCard,
} from "../serializers.js";

const MIN_BUDGET = 500_000n;
const DAY = 86_400_000;
/** A shelf only appears with at least this many distinct campaigns. */
const MIN_SHELF = 3;
/** Upper bound on campaigns filtered in memory for the catalog. */
const CATALOG_CAP = 500;
/** Campaigns per horizontal shelf. */
const SHELF_SIZE = 12;

function isUniqueViolation(error: unknown): boolean {
  return typeof error === "object" && error !== null && (error as { code?: string }).code === "P2002";
}

/** Open, listed campaigns (public or application-only), newest first. */
async function openCampaigns(platform?: SocialPlatform, rewardModel?: RewardModel, contentType?: ContentType) {
  const where: Prisma.CampaignWhereInput = {
    status: "ACTIVE",
    visibility: { in: ["PUBLIC", "APPLICATION"] },
    OR: [{ endsAt: null }, { endsAt: { gt: new Date() } }],
  };
  if (rewardModel) where.rewardModel = rewardModel;
  if (contentType) where.contentType = contentType;
  if (platform) where.activeRuleVersion = { is: { platforms: { has: platform } } };
  return prisma.campaign.findMany({
    where,
    include: campaignInclude,
    orderBy: [{ publishedAt: "desc" }, { id: "asc" }],
    take: CATALOG_CAP,
  });
}

export function campaignsRouter(env: Env): Router {
  const router = Router();

  /**
   * Catalog. Filtering and sorting run in memory over at most CATALOG_CAP open
   * campaigns because the rate lives in the frozen rules JSON. That is fine at
   * pilot scale; a denormalised rate column is the next step past a few hundred.
   */
  router.get(
    "/",
    asyncRoute(async (req, res) => {
      const query = campaignListQuery.parse(req.query);
      const offset = decodeOffset(query.cursor);
      const all = await openCampaigns(query.platform, query.rewardModel, query.contentType);
      const filtered = sortCampaigns(filterCampaigns(all.map(serializeCampaign), query), query.sort);
      const items = filtered.slice(offset, offset + query.limit).map(toCard);
      const hasMore = offset + query.limit < filtered.length;

      sendData(req, res, {
        items,
        total: filtered.length,
        nextCursor: hasMore ? encodeOffset(offset + query.limit) : null,
        hasMore,
      });
    }),
  );

  /**
   * Sections for the Discover page. A section is only returned when records back it:
   * an empty list tells the page to leave the section out rather than pad it.
   */
  router.get(
    "/discover",
    asyncRoute(async (req, res) => {
      const [open, ranking] = await Promise.all([openCampaigns(), readTrending()]);
      const campaigns = open.map(serializeCampaign);
      const byId = new Map(campaigns.map((campaign) => [campaign.id, campaign]));
      const now = Date.now();

      // Ranks are re-numbered after dropping anything that closed since the ranking ran.
      const trending = ranking.rows
        .map((row) => byId.get(row.campaignId))
        .filter((campaign): campaign is PublicCampaign => Boolean(campaign))
        .map((campaign, index) => ({ rank: index + 1, campaign: toCard(campaign) }));

      const featured = open
        .filter((campaign) => campaign.featuredAt !== null)
        .sort((a, b) => (a.featuredRank ?? 999) - (b.featuredRank ?? 999) || b.featuredAt!.getTime() - a.featuredAt!.getTime())
        .slice(0, 8)
        .map((campaign) => toCard(byId.get(campaign.id)!));

      const newest = sortCampaigns(
        campaigns.filter((campaign) => campaign.publishedAt && Date.parse(campaign.publishedAt) >= now - 14 * DAY),
        "newest",
      ).slice(0, SHELF_SIZE);

      const endingSoon = sortCampaigns(
        campaigns.filter((campaign) => campaign.endsAt && Date.parse(campaign.endsAt) <= now + 7 * DAY && BigInt(campaign.remainingMinor ?? "0") > 0n),
        "ending",
      ).slice(0, SHELF_SIZE);

      const highPaying = sortCampaigns(
        campaigns.filter((campaign) => campaign.rules && BigInt(campaign.remainingMinor ?? "0") > 0n),
        "rate",
      ).slice(0, SHELF_SIZE);

      const categoryCounts = new Map<string, number>();
      for (const campaign of campaigns) {
        if (campaign.category) categoryCounts.set(campaign.category, (categoryCounts.get(campaign.category) ?? 0) + 1);
      }
      const categories = [...categoryCounts.entries()]
        .map(([name, count]) => ({ name, count }))
        .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));

      const platformCounts = new Map<string, number>();
      for (const campaign of campaigns) for (const platform of campaign.platforms) platformCounts.set(platform, (platformCounts.get(platform) ?? 0) + 1);

      sendData(req, res, {
        total: campaigns.length,
        trending: trending.length >= MIN_SHELF ? trending : [],
        trendingComputedAt: ranking.computedAt?.toISOString() ?? null,
        featured,
        newest: newest.length >= MIN_SHELF ? newest.map(toCard) : [],
        endingSoon: endingSoon.length >= MIN_SHELF ? endingSoon.map(toCard) : [],
        highPaying: highPaying.length >= MIN_SHELF ? highPaying.map(toCard) : [],
        categories,
        platforms: [...platformCounts.entries()].map(([platform, count]) => ({ platform, count })).sort((a, b) => b.count - a.count),
      });
    }),
  );

  /**
   * Campaigns for you. Scores open campaigns the creator has not joined by their
   * specialties and connected platforms. Falls back to the newest campaigns.
   */
  router.get(
    "/recommended",
    requireAuth,
    asyncRoute(async (req, res) => {
      const limit = Math.min(12, Math.max(1, Number(req.query["limit"] ?? 6) || 6));
      const userId = req.auth!.userId;
      const [profile, social, members, applications] = await Promise.all([
        prisma.creatorProfile.findUnique({ where: { userId } }),
        prisma.socialAccount.findMany({ where: { userId }, select: { platform: true } }),
        prisma.campaignMember.findMany({ where: { creatorId: userId }, select: { campaignId: true } }),
        prisma.campaignApplication.findMany({ where: { creatorId: userId }, select: { campaignId: true } }),
      ]);
      const taken = new Set([...members, ...applications].map((row) => row.campaignId));
      const specialties = (profile?.niche ?? []).map((value) => value.toLowerCase());
      const platforms = [...new Set(social.map((account) => account.platform as string))];

      const candidates = (await openCampaigns()).map(serializeCampaign).filter((campaign) => !taken.has(campaign.id));
      const scored = candidates.map((campaign) => {
        const specialtyHits = (campaign.specialties ?? []).filter((value) => specialties.includes(value.toLowerCase())).length;
        const platformHits = campaign.platforms.filter((value) => platforms.includes(value)).length;
        return { campaign, score: specialtyHits * 3 + platformHits * 2 };
      });
      const matched = scored.filter((entry) => entry.score > 0);
      const basis = matched.length > 0 ? "profile" : "newest";
      const items =
        matched.length > 0
          ? matched
              .sort(
                (a, b) =>
                  b.score - a.score || Date.parse(b.campaign.publishedAt ?? "0") - Date.parse(a.campaign.publishedAt ?? "0"),
              )
              .map((entry) => entry.campaign)
          : sortCampaigns(candidates, "newest");

      sendData(req, res, {
        basis,
        inputs: { specialties: profile?.niche ?? [], platforms },
        items: items.slice(0, limit),
      });
    }),
  );

  /** My campaigns: every campaign the creator joined or applied to, with progress and the next action. */
  router.get(
    "/mine",
    requireAuth,
    asyncRoute(async (req, res) => {
      const userId = req.auth!.userId;
      const [members, applications] = await Promise.all([
        prisma.campaignMember.findMany({ where: { creatorId: userId }, select: { campaignId: true } }),
        prisma.campaignApplication.findMany({ where: { creatorId: userId }, select: { campaignId: true } }),
      ]);
      const ids = [...new Set([...members, ...applications].map((row) => row.campaignId))];

      const [campaigns, records, submissions, drafts, profile, user, socialCount, submissionTotal] = await Promise.all([
        prisma.campaign.findMany({ where: { id: { in: ids } }, include: campaignInclude }),
        viewerRecords(userId, ids),
        prisma.submission.findMany({
          where: { creatorId: userId, campaignId: { in: ids } },
          select: {
            campaignId: true,
            reviewStatus: true,
            verificationStatus: true,
            snapshots: { where: { metricName: "views" }, orderBy: { observedAt: "desc" }, take: 1, select: { metricValue: true } },
          },
        }),
        prisma.contentDraft.groupBy({
          by: ["campaignId", "status"],
          where: { creatorId: userId, campaignId: { in: ids } },
          _count: { _all: true },
        }),
        prisma.creatorProfile.findUnique({ where: { userId } }),
        prisma.userProfile.findUnique({ where: { userId } }),
        prisma.socialAccount.count({ where: { userId } }),
        prisma.submission.count({ where: { creatorId: userId } }),
      ]);

      const items = campaigns.map((campaign) => {
        const own = submissions.filter((submission) => submission.campaignId === campaign.id);
        const submissionCounts = countBy(own.map((submission) => ({ key: submission.reviewStatus as string, count: 1 })));
        const draftCounts = countBy(
          drafts
            .filter((row) => row.campaignId === campaign.id)
            .map((row) => ({ key: row.status as string, count: row._count._all })),
        );
        const verifiedViews = own
          .filter((submission) => submission.verificationStatus === "VERIFIED")
          .map((submission) => submission.snapshots[0]?.metricValue ?? 0n);
        const bestViews = verifiedViews.length ? verifiedViews.reduce((a, b) => (a > b ? a : b)) : null;
        const serialized = serializeCampaign(campaign);
        const minimum = serialized.rules?.minimumEligibleViews ?? 0;
        const viewer = records.get(campaign.id)!;
        const participation = participationFor(campaign, req, viewer);
        return {
          campaign: serialized,
          participation,
          joinedAt: viewer.membership?.joinedAt.toISOString() ?? null,
          appliedAt: viewer.application?.createdAt.toISOString() ?? null,
          submissions: submissionCounts,
          submissionTotal: own.length,
          drafts: draftCounts,
          bestVerifiedViews: bestViews === null ? null : bestViews.toString(),
          minimumEligibleViews: minimum,
          qualificationPercent: qualificationPercent(bestViews, minimum),
          nextAction: campaignNextAction({
            participation,
            slug: campaign.slug,
            requiresDraftReview: campaign.requiresDraftReview,
            drafts: draftCounts,
          }),
        };
      });
      items.sort((a, b) => Date.parse(b.joinedAt ?? b.appliedAt ?? "0") - Date.parse(a.joinedAt ?? a.appliedAt ?? "0"));

      const socialAvailable = Boolean(env.YOUTUBE_CLIENT_ID || env.INSTAGRAM_CLIENT_ID);
      sendData(req, res, {
        items,
        setup: {
          account: Boolean(user?.displayName && profile?.username && (profile.niche?.length ?? 0) > 0),
          social: socialCount > 0,
          socialConnectAvailable: socialAvailable,
          joined: members.length > 0,
          submitted: submissionTotal > 0,
        },
      });
    }),
  );

  router.get(
    "/:idOrSlug",
    asyncRoute(async (req, res) => {
      const idOrSlug = param(req, "idOrSlug");
      if (!idOrSlug) throw new DomainError("INTERNAL_ERROR", "Campaign identifier missing");

      const campaign = await prisma.campaign.findFirst({
        where: { OR: [{ id: idOrSlug }, { slug: idOrSlug }] },
        include: campaignInclude,
      });

      const notFound = () =>
        res.status(404).json({
          success: false,
          error: { code: "INTERNAL_ERROR", message: "Campaign not found.", requestId: req.requestId },
        });
      if (!campaign) {
        notFound();
        return;
      }

      const records: ViewerRecords = req.auth
        ? (await viewerRecords(req.auth.userId, [campaign.id])).get(campaign.id)!
        : { membership: null, application: null };

      // Public while live. Members and applicants keep access after it closes.
      const isListed = campaign.visibility !== "PRIVATE" && !["DRAFT", "PENDING_REVIEW", "REJECTED"].includes(campaign.status);
      const isPublic = campaign.status === "ACTIVE" && campaign.visibility !== "PRIVATE";
      const canSee =
        isPublic ||
        (isListed && Boolean(records.membership || records.application)) ||
        (req.auth && (req.auth.user.isAdmin || req.auth.user.activeWorkspace?.id === campaign.organizationId));
      if (!canSee) {
        notFound();
        return;
      }

      let submission = null;
      let drafts: Array<{ id: string; status: string; title: string; updatedAt: string }> = [];
      if (req.auth && records.membership) {
        const [latest, ownDrafts] = await Promise.all([
          prisma.submission.findFirst({
            where: { campaignId: campaign.id, creatorId: req.auth.userId },
            orderBy: { submittedAt: "desc" },
          }),
          prisma.contentDraft.findMany({
            where: { campaignId: campaign.id, creatorId: req.auth.userId },
            orderBy: { updatedAt: "desc" },
            take: 10,
          }),
        ]);
        submission = latest ? { ...publicSubmission(latest), canonicalUrl: latest.canonicalUrl } : null;
        drafts = ownDrafts.map((draft) => ({
          id: draft.id,
          status: draft.status,
          title: draft.title,
          updatedAt: draft.updatedAt.toISOString(),
        }));
      }

      const samples = await prisma.submission.findMany({
        where: { campaignId: campaign.id, isSample: true, reviewStatus: "APPROVED", verificationStatus: "VERIFIED" },
        include: {
          snapshots: { where: { metricName: "views" }, orderBy: { observedAt: "desc" }, take: 1 },
          socialAccount: true,
          creator: { include: { profile: true } },
        },
        orderBy: { submittedAt: "desc" },
        take: 6,
      });

      sendData(req, res, {
        campaign: serializeCampaign(campaign),
        membership: records.membership
          ? {
              id: records.membership.id,
              status: records.membership.status,
              joinedAt: records.membership.joinedAt.toISOString(),
              ruleVersionId: records.membership.ruleVersionId,
            }
          : null,
        application: records.application
          ? {
              id: records.application.id,
              status: records.application.status,
              createdAt: records.application.createdAt.toISOString(),
              decidedAt: records.application.decidedAt?.toISOString() ?? null,
            }
          : null,
        participation: participationFor(campaign, req, records),
        latestSubmission: submission,
        drafts,
        sampleClips: samples.map(serializeSample),
        viewer: req.auth?.user ?? null,
      });
    }),
  );

  router.post(
    "/",
    requireAuth,
    requirePermission("campaign:create"),
    asyncRoute(async (req, res) => {
      const input = campaignCreateSchema.parse(req.body);
      const workspace = req.auth!.user.activeWorkspace;
      if (!workspace || workspace.type !== "BRAND") {
        throw new DomainError("PERMISSION_DENIED", "Switch to a brand workspace to create a campaign.");
      }
      if (BigInt(input.rewardBudgetMinor) < MIN_BUDGET) {
        throw new DomainError("VALIDATION_FAILED", "The minimum reward budget is ₹5,000.");
      }

      const brand = await prisma.organizationBrand.findFirst({ where: { organizationId: workspace.id } });
      if (!brand) throw new DomainError("ORGANIZATION_ACCESS_DENIED", "This workspace has no brand profile.");

      const startsAt = input.startsAt ? new Date(input.startsAt) : new Date();
      const endsAt = input.endsAt ? new Date(input.endsAt) : new Date(Date.now() + 30 * 86_400_000);
      if (endsAt <= startsAt) throw new DomainError("VALIDATION_FAILED", "The end date must be after the start date.");

      // Rates and caps are checked here, on the server, whatever the form allowed.
      const rate = BigInt(input.rules.ratePerThousandMinor);
      const cap = input.rules.perSubmissionCapMinor === null ? null : BigInt(input.rules.perSubmissionCapMinor);
      if (rate <= 0n) throw new DomainError("VALIDATION_FAILED", "Set a rate per 1,000 views.");
      if (rate > BigInt(input.rewardBudgetMinor)) throw new DomainError("VALIDATION_FAILED", "The rate cannot be larger than the whole budget.");
      if (cap !== null && (cap <= 0n || cap > BigInt(input.rewardBudgetMinor))) {
        throw new DomainError("VALIDATION_FAILED", "The per-post cap must be above zero and within the budget.");
      }
      if (cap !== null && cap < (rate * BigInt(input.rules.minimumEligibleViews)) / 1000n) {
        throw new DomainError("VALIDATION_FAILED", "The per-post cap is lower than what a post earns at the minimum views.");
      }
      const resources = input.resources.map((resource) => {
        const checked = validateResourceUrl(resource.url);
        if (!checked.ok) throw new DomainError("VALIDATION_FAILED", `${resource.title}: ${checked.message}`);
        return { ...resource, url: checked.url, kind: resource.kind ?? inferResourceKind(checked.host) };
      });

      const campaignId = newId("campaign");
      const ruleVersionId = newId("ruleVersion");

      const campaign = await prisma.$transaction(async (tx) => {
        const created = await tx.campaign.create({
          data: {
            id: campaignId,
            organizationId: workspace.id,
            brandId: brand.id,
            title: input.title,
            slug: `${slugify(input.title)}-${Date.now().toString(36).slice(-5)}`,
            description: input.description,
            contentType: input.contentType,
            rewardModel: input.rewardModel,
            visibility: input.visibility,
            status: "DRAFT",
            rewardBudgetMinor: BigInt(input.rewardBudgetMinor),
            startsAt,
            endsAt,
            category: input.category ?? null,
            contentRequirements: input.contentRequirements,
            requiresDraftReview: input.requiresDraftReview,
            coverImageUrl: input.coverImageUrl ?? null,
          },
        });

        if (resources.length > 0) {
          await tx.campaignAsset.createMany({
            data: resources.map((resource, index) => ({
              id: newId("asset"),
              campaignId,
              kind: resource.kind,
              url: resource.url,
              label: resource.title,
              description: resource.description ?? null,
              membersOnly: resource.membersOnly,
              sortOrder: index,
              createdBy: req.auth!.userId,
            })),
          });
        }

        await tx.campaignRuleVersion.create({
          data: {
            id: ruleVersionId,
            campaignId,
            versionNumber: 1,
            createdBy: req.auth!.userId,
            platforms: input.platforms,
            rules: input.rules,
          },
        });

        await tx.campaign.update({
          where: { id: campaignId },
          data: { activeRuleVersionId: ruleVersionId },
        });

        await tx.auditLog.create({
          data: {
            id: newId("auditLog"),
            actorType: "USER",
            actorId: req.auth!.userId,
            action: "CAMPAIGN_CREATED",
            targetType: "CAMPAIGN",
            targetId: campaignId,
            after: { title: created.title, status: "DRAFT" },
            requestId: req.requestId,
          },
        });

        return tx.campaign.findUniqueOrThrow({ where: { id: campaignId }, include: campaignInclude });
      });

      sendData(req, res, { campaign: serializeCampaign(campaign) }, 201);
    }),
  );

  router.post(
    "/:id/submit-for-review",
    requireAuth,
    requirePermission("campaign:update"),
    asyncRoute(async (req, res) => {
      const body = campaignTransitionSchema.parse(req.body);
      const campaign = await prisma.campaign.findUnique({ where: { id: param(req, "id") } });
      if (!campaign) throw new DomainError("INTERNAL_ERROR", "Campaign not found.");
      if (campaign.organizationId !== req.auth!.user.activeWorkspace?.id && !req.auth!.user.isAdmin) {
        throw new DomainError("PERMISSION_DENIED", "You cannot change this campaign.");
      }
      if (campaign.status !== "DRAFT") {
        throw new DomainError("INVALID_CAMPAIGN_TRANSITION", "Only a draft can be sent for review.");
      }
      if (campaign.version !== body.expectedVersion) {
        throw new DomainError("CAMPAIGN_VERSION_CONFLICT", "This campaign changed. Reload before trying again.");
      }

      await prisma.$transaction([
        prisma.campaign.update({
          where: { id: campaign.id },
          data: { status: "PENDING_REVIEW", version: { increment: 1 } },
        }),
        prisma.auditLog.create({
          data: {
            id: newId("auditLog"),
            actorType: "USER",
            actorId: req.auth!.userId,
            action: "CAMPAIGN_SUBMITTED_FOR_REVIEW",
            targetType: "CAMPAIGN",
            targetId: campaign.id,
            before: { status: campaign.status },
            after: { status: "PENDING_REVIEW" },
            requestId: req.requestId,
          },
        }),
      ]);

      sendData(req, res, { campaignId: campaign.id, status: "PENDING_REVIEW" });
    }),
  );

  /**
   * Join is idempotent: repeating it returns the existing membership with 200.
   * Eligibility (creator role, open campaign, accepted rules, approved
   * application) is decided by evaluateJoin from @clipx/contracts.
   */
  router.post(
    "/:id/join",
    requireAuth,
    requirePermission("campaign:join"),
    asyncRoute(async (req, res) => {
      const input = joinCampaignSchema.parse(req.body);
      const campaign = await prisma.campaign.findUnique({ where: { id: param(req, "id") } });
      if (!campaign) throw new DomainError("INTERNAL_ERROR", "Campaign not found.");
      const userId = req.auth!.userId;
      const records = (await viewerRecords(userId, [campaign.id])).get(campaign.id)!;

      const decision = evaluateJoin({
        campaign: {
          status: campaign.status,
          visibility: campaign.visibility,
          startsAt: campaign.startsAt,
          endsAt: campaign.endsAt,
          remainingMinor: campaign.rewardBudgetMinor - campaign.allocatedMinor - campaign.reservedMinor,
          activeRuleVersionId: campaign.activeRuleVersionId,
        },
        acceptedRuleVersionId: input.acceptedRuleVersionId,
        isCreator: isCreatorViewer(req),
        membership: records.membership,
        application: records.application,
      });
      if (decision.outcome === "REJECT") throw new DomainError(decision.code, decision.message);
      if (decision.outcome === "ALREADY_JOINED") {
        sendData(req, res, { joined: true, alreadyJoined: true, campaignId: campaign.id });
        return;
      }

      try {
        await prisma.$transaction([
          prisma.campaignMember.create({
            data: {
              id: newId("campaignMember"),
              campaignId: campaign.id,
              creatorId: userId,
              ruleVersionId: input.acceptedRuleVersionId,
            },
          }),
          prisma.auditLog.create({
            data: {
              id: newId("auditLog"),
              actorType: "USER",
              actorId: userId,
              action: "CAMPAIGN_JOINED",
              targetType: "CAMPAIGN",
              targetId: campaign.id,
              requestId: req.requestId,
            },
          }),
        ]);
      } catch (error) {
        // Two concurrent joins: the unique (campaignId, creatorId) index decides, the loser reports success.
        if (isUniqueViolation(error)) {
          sendData(req, res, { joined: true, alreadyJoined: true, campaignId: campaign.id });
          return;
        }
        throw error;
      }

      sendData(req, res, { joined: true, alreadyJoined: false, campaignId: campaign.id }, 201);
    }),
  );

  /** Apply to an application-only campaign. Idempotent like join. */
  router.post(
    "/:id/apply",
    requireAuth,
    requirePermission("campaign:join"),
    asyncRoute(async (req, res) => {
      const input = applyCampaignSchema.parse(req.body ?? {});
      const campaign = await prisma.campaign.findUnique({ where: { id: param(req, "id") } });
      if (!campaign) throw new DomainError("INTERNAL_ERROR", "Campaign not found.");
      const userId = req.auth!.userId;
      const records = (await viewerRecords(userId, [campaign.id])).get(campaign.id)!;

      const decision = evaluateApply({
        campaign: {
          status: campaign.status,
          visibility: campaign.visibility,
          startsAt: campaign.startsAt,
          endsAt: campaign.endsAt,
          remainingMinor: campaign.rewardBudgetMinor - campaign.allocatedMinor - campaign.reservedMinor,
        },
        isCreator: isCreatorViewer(req),
        membership: records.membership,
        application: records.application,
      });
      if (decision.outcome === "REJECT") throw new DomainError(decision.code, decision.message);
      if (decision.outcome === "EXISTING") {
        sendData(req, res, {
          application: records.application
            ? { id: records.application.id, status: records.application.status }
            : null,
          alreadyApplied: true,
        });
        return;
      }

      let applicationId = records.application?.id ?? newId("application");
      try {
        await prisma.$transaction([
          decision.outcome === "REOPEN"
            ? prisma.campaignApplication.update({
                where: { id: applicationId },
                data: {
                  status: "PENDING",
                  message: input.message ?? null,
                  portfolioUrl: input.portfolioUrl ?? null,
                  decidedAt: null,
                  decidedBy: null,
                },
              })
            : prisma.campaignApplication.create({
                data: {
                  id: applicationId,
                  campaignId: campaign.id,
                  creatorId: userId,
                  message: input.message ?? null,
                  portfolioUrl: input.portfolioUrl ?? null,
                },
              }),
          prisma.auditLog.create({
            data: {
              id: newId("auditLog"),
              actorType: "USER",
              actorId: userId,
              action: "CAMPAIGN_APPLIED",
              targetType: "CAMPAIGN",
              targetId: campaign.id,
              requestId: req.requestId,
            },
          }),
        ]);
      } catch (error) {
        if (!isUniqueViolation(error)) throw error;
        const existing = await prisma.campaignApplication.findUniqueOrThrow({
          where: { campaignId_creatorId: { campaignId: campaign.id, creatorId: userId } },
        });
        applicationId = existing.id;
        sendData(req, res, { application: { id: existing.id, status: existing.status }, alreadyApplied: true });
        return;
      }

      sendData(req, res, { application: { id: applicationId, status: "PENDING" }, alreadyApplied: false }, 201);
    }),
  );

  router.get(
    "/:id/membership",
    requireAuth,
    asyncRoute(async (req, res) => {
      const membership = await prisma.campaignMember.findUnique({
        where: { campaignId_creatorId: { campaignId: param(req, "id") ?? "", creatorId: req.auth!.userId } },
      });
      sendData(req, res, { membership });
    }),
  );

  router.post(
    "/:id/funding/quote",
    requireAuth,
    requirePermission("finance:write"),
    asyncRoute(async (req, res) => {
      fundingQuoteSchema.parse(req.body);
      const campaign = await prisma.campaign.findUnique({ where: { id: param(req, "id") } });
      if (!campaign) throw new DomainError("INTERNAL_ERROR", "Campaign not found.");
      if (campaign.organizationId !== req.auth!.user.activeWorkspace?.id) {
        throw new DomainError("PERMISSION_DENIED", "You cannot fund this campaign.");
      }
      if (!["APPROVED", "FUNDING_REQUIRED"].includes(campaign.status)) {
        throw new DomainError("INVALID_CAMPAIGN_TRANSITION", "This campaign is not ready for funding.");
      }

      const brandFee = applyBps(campaign.rewardBudgetMinor, 1_000);
      const quote = await prisma.paymentQuote.create({
        data: {
          id: newId("paymentQuote"),
          organizationId: campaign.organizationId,
          campaignId: campaign.id,
          rewardBudgetMinor: campaign.rewardBudgetMinor,
          brandFeeMinor: brandFee,
          totalMinor: campaign.rewardBudgetMinor + brandFee,
          expiresAt: new Date(Date.now() + 30 * 60_000),
        },
      });
      await prisma.campaign.update({ where: { id: campaign.id }, data: { status: "FUNDING_REQUIRED" } });

      sendData(req, res, {
        quote: {
          id: quote.id,
          rewardBudgetMinor: quote.rewardBudgetMinor.toString(),
          brandFeeMinor: quote.brandFeeMinor.toString(),
          processingFeeMinor: quote.processingFeeMinor.toString(),
          totalMinor: quote.totalMinor.toString(),
          expiresAt: quote.expiresAt.toISOString(),
        },
      });
    }),
  );

  router.post(
    "/:id/funding/order",
    requireAuth,
    requirePermission("finance:write"),
    idempotency("funding-order"),
    asyncRoute(async (req, res) => {
      const input = fundingOrderSchema.parse(req.body);
      const campaign = await prisma.campaign.findUnique({ where: { id: param(req, "id") } });
      if (!campaign) throw new DomainError("INTERNAL_ERROR", "Campaign not found.");
      if (campaign.organizationId !== req.auth!.user.activeWorkspace?.id) {
        throw new DomainError("PERMISSION_DENIED", "You cannot fund this campaign.");
      }

      const quote = await prisma.paymentQuote.findUnique({ where: { id: input.quoteId } });
      if (!quote || quote.campaignId !== campaign.id || quote.organizationId !== campaign.organizationId) {
        throw new DomainError("VALIDATION_FAILED", "That quote does not belong to this campaign.");
      }
      if (quote.status !== "OPEN" || quote.expiresAt.getTime() < Date.now()) {
        throw new DomainError("VALIDATION_FAILED", "This funding quote expired. Request a new one.");
      }

      const adapter = selectPaymentAdapter(env);
      const orderId = newId("paymentOrder");
      const result = await adapter.createOrder({
        amountMinor: quote.totalMinor,
        currency: "INR",
        receipt: orderId,
        notes: { campaignId: campaign.id, organizationId: campaign.organizationId },
      });

      const order = await prisma.paymentOrder.create({
        data: {
          id: orderId,
          organizationId: campaign.organizationId,
          campaignId: campaign.id,
          quoteId: quote.id,
          provider: adapter.name,
          providerOrderId: result.providerOrderId,
          amountMinor: quote.totalMinor,
          currency: "INR",
          status: result.status === "CAPTURED" ? "CAPTURED" : "CREATED",
          method: input.method,
          idempotencyKey: req.idempotency?.key ?? `funding:${orderId}`,
          paidAt: result.status === "CAPTURED" ? new Date() : null,
        },
      });

      if (result.status === "CAPTURED") {
        await prisma.$transaction(async (tx) => {
          await postFunding({
            tx,
            createdBy: req.auth!.userId,
            organizationId: campaign.organizationId,
            campaignId: campaign.id,
            paymentId: order.id,
            rewardBudgetMinor: quote.rewardBudgetMinor,
            brandFeeMinor: quote.brandFeeMinor,
            totalMinor: quote.totalMinor,
          });
          await tx.campaign.update({
            where: { id: campaign.id },
            data: {
              status: "ACTIVE",
              publishedAt: new Date(),
              version: { increment: 1 },
            },
          });
          await tx.paymentQuote.update({ where: { id: quote.id }, data: { status: "ACCEPTED" } });
          await tx.campaignBudgetEvent.create({
            data: {
              id: newId("campaign"),
              campaignId: campaign.id,
              kind: "FUNDING",
              amountMinor: quote.rewardBudgetMinor,
              referenceType: "PAYMENT_ORDER",
              referenceId: order.id,
            },
          });
          await tx.auditLog.create({
            data: {
              id: newId("auditLog"),
              actorType: "USER",
              actorId: req.auth!.userId,
              action: "CAMPAIGN_FUNDED",
              targetType: "CAMPAIGN",
              targetId: campaign.id,
              after: { orderId: order.id, amountMinor: quote.totalMinor.toString() },
              requestId: req.requestId,
            },
          });
        });
      }

      const refreshed = await prisma.campaign.findUniqueOrThrow({
        where: { id: campaign.id },
        include: campaignInclude,
      });

      sendData(req, res, {
        order: {
          id: order.id,
          provider: order.provider,
          providerOrderId: order.providerOrderId,
          amountMinor: order.amountMinor.toString(),
          status: order.status,
        },
        campaign: serializeCampaign(refreshed),
      }, 201);
    }),
  );

  return router;
}
