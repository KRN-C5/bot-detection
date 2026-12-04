import { Router, type Request } from "express";
import { z } from "zod";
import { DomainError, nextCampaignStatus } from "@clipx/contracts";
import { prisma } from "@clipx/database";
import { newId } from "@clipx/utilities";
import { campaignInsights } from "../campaign-insights.js";
import { asyncRoute, param, requireAuth, requirePermission } from "../http/context.js";
import { sendData } from "../http/errors.js";
import { RESOURCE_KINDS, inferResourceKind, validateResourceUrl } from "../safe-url.js";

const MAX_RESOURCES = 24;

const resourceInput = z.object({
  title: z.string().trim().min(2).max(80),
  url: z.string().trim().min(8).max(600),
  kind: z.enum(RESOURCE_KINDS as [string, ...string[]]).optional(),
  description: z.string().trim().max(200).optional(),
  membersOnly: z.boolean().default(true),
});

type Access = "visitor" | "member" | "owner" | "admin";

/** Finds a campaign the caller may see, and says in what capacity. Unknown and hidden look the same: 404. */
async function loadCampaign(req: Request, idOrSlug: string) {
  const campaign = await prisma.campaign.findFirst({
    where: { OR: [{ id: idOrSlug }, { slug: idOrSlug }] },
    include: { activeRuleVersion: true },
  });
  if (!campaign) return null;

  let access: Access = "visitor";
  if (req.auth) {
    if (req.auth.user.activeWorkspace?.id === campaign.organizationId) access = "owner";
    else if (req.auth.user.isAdmin && req.auth.user.permissions.some((key) => key === "*" || key === "campaigns:view")) access = "admin";
    else {
      const membership = await prisma.campaignMember.findUnique({
        where: { campaignId_creatorId: { campaignId: campaign.id, creatorId: req.auth.userId } },
      });
      if (membership?.status === "ACTIVE") access = "member";
    }
  }
  const listed = campaign.visibility !== "PRIVATE" && !["DRAFT", "PENDING_REVIEW", "REJECTED"].includes(campaign.status);
  const isPublic = campaign.status === "ACTIVE" && campaign.visibility !== "PRIVATE";
  const canSee = access === "owner" || access === "admin" || isPublic || (listed && access === "member");
  return canSee ? { campaign, access } : null;
}

function serializeResource(asset: {
  id: string;
  kind: string;
  url: string;
  label: string | null;
  description: string | null;
  membersOnly: boolean;
  sortOrder: number;
}, unlocked: boolean) {
  let host = "";
  try {
    host = new URL(asset.url).hostname.replace(/^www\./, "");
  } catch {
    host = "";
  }
  return {
    id: asset.id,
    kind: asset.kind,
    title: asset.label ?? host,
    description: asset.description,
    host,
    membersOnly: asset.membersOnly,
    // A locked resource is listed so visitors know it exists, but its link is withheld until they join.
    url: unlocked ? asset.url : null,
    locked: !unlocked,
  };
}

export function campaignExtrasRouter(): Router {
  const router = Router();

  router.get(
    "/:idOrSlug/insights",
    asyncRoute(async (req, res) => {
      const query = z
        .object({
          range: z.coerce.number().int().refine((value) => [7, 30, 90].includes(value)).default(30),
          platform: z.enum(["YOUTUBE", "INSTAGRAM", "TIKTOK", "X", "FACEBOOK"]).optional(),
        })
        .parse(req.query);
      const found = await loadCampaign(req, param(req, "idOrSlug"));
      if (!found) {
        res.status(404).json({ success: false, error: { code: "INTERNAL_ERROR", message: "Campaign not found.", requestId: req.requestId } });
        return;
      }
      const insights = await campaignInsights(found.campaign, { rangeDays: query.range, platform: query.platform });
      sendData(req, res, { ...insights, isDemo: found.campaign.isDemo });
    }),
  );

  router.get(
    "/:idOrSlug/resources",
    asyncRoute(async (req, res) => {
      const found = await loadCampaign(req, param(req, "idOrSlug"));
      if (!found) {
        res.status(404).json({ success: false, error: { code: "INTERNAL_ERROR", message: "Campaign not found.", requestId: req.requestId } });
        return;
      }
      const assets = await prisma.campaignAsset.findMany({
        where: { campaignId: found.campaign.id },
        orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
        take: MAX_RESOURCES,
      });
      const privileged = found.access !== "visitor";
      sendData(req, res, {
        canManage: found.access === "owner" && Boolean(req.auth?.user.permissions.includes("campaign:update")),
        items: assets.map((asset) => serializeResource(asset, privileged || !asset.membersOnly)),
      });
    }),
  );

  async function ownedCampaign(req: Request) {
    const campaign = await prisma.campaign.findUnique({ where: { id: param(req, "id") } });
    if (!campaign || campaign.organizationId !== req.auth!.user.activeWorkspace?.id) {
      throw new DomainError("PERMISSION_DENIED", "You cannot change this campaign.");
    }
    if (["ARCHIVED", "CANCELLED"].includes(campaign.status)) {
      throw new DomainError("INVALID_CAMPAIGN_TRANSITION", "This campaign is closed and can no longer be edited.");
    }
    return campaign;
  }

  function checkedResource(input: z.infer<typeof resourceInput>) {
    const checked = validateResourceUrl(input.url);
    if (!checked.ok) throw new DomainError("VALIDATION_FAILED", checked.message);
    return { url: checked.url, kind: input.kind ?? inferResourceKind(checked.host) };
  }

  router.post(
    "/:id/resources",
    requireAuth,
    requirePermission("campaign:update"),
    asyncRoute(async (req, res) => {
      const input = resourceInput.parse(req.body);
      const campaign = await ownedCampaign(req);
      const { url, kind } = checkedResource(input);
      const asset = await prisma.$transaction(async (tx) => {
        const count = await tx.campaignAsset.count({ where: { campaignId: campaign.id } });
        if (count >= MAX_RESOURCES) throw new DomainError("VALIDATION_FAILED", `A campaign can hold up to ${MAX_RESOURCES} resources.`);
        return tx.campaignAsset.create({
          data: {
            id: newId("asset"),
            campaignId: campaign.id,
            kind,
            url,
            label: input.title,
            description: input.description ?? null,
            membersOnly: input.membersOnly,
            sortOrder: count,
            createdBy: req.auth!.userId,
          },
        });
      });
      sendData(req, res, { resource: serializeResource(asset, true) }, 201);
    }),
  );

  router.patch(
    "/:id/resources/:resourceId",
    requireAuth,
    requirePermission("campaign:update"),
    asyncRoute(async (req, res) => {
      const input = resourceInput.parse(req.body);
      const campaign = await ownedCampaign(req);
      const { url, kind } = checkedResource(input);
      const updated = await prisma.campaignAsset.updateMany({
        where: { id: param(req, "resourceId"), campaignId: campaign.id },
        data: { kind, url, label: input.title, description: input.description ?? null, membersOnly: input.membersOnly },
      });
      if (updated.count !== 1) throw new DomainError("VALIDATION_FAILED", "Resource not found.");
      const asset = await prisma.campaignAsset.findUniqueOrThrow({ where: { id: param(req, "resourceId") } });
      sendData(req, res, { resource: serializeResource(asset, true) });
    }),
  );

  router.delete(
    "/:id/resources/:resourceId",
    requireAuth,
    requirePermission("campaign:update"),
    asyncRoute(async (req, res) => {
      const campaign = await ownedCampaign(req);
      const removed = await prisma.campaignAsset.deleteMany({ where: { id: param(req, "resourceId"), campaignId: campaign.id } });
      if (removed.count !== 1) throw new DomainError("VALIDATION_FAILED", "Resource not found.");
      sendData(req, res, { deleted: true });
    }),
  );

  router.put(
    "/:id/resources/order",
    requireAuth,
    requirePermission("campaign:update"),
    asyncRoute(async (req, res) => {
      const input = z.object({ ids: z.array(z.string().max(64)).min(1).max(MAX_RESOURCES) }).parse(req.body);
      const campaign = await ownedCampaign(req);
      await prisma.$transaction(
        input.ids.map((id, index) => prisma.campaignAsset.updateMany({ where: { id, campaignId: campaign.id }, data: { sortOrder: index } })),
      );
      sendData(req, res, { ordered: input.ids.length });
    }),
  );

  /** Brand-side lifecycle: pause, resume, close, archive, cancel a draft. */
  router.post(
    "/:id/lifecycle",
    requireAuth,
    requirePermission("campaign:update"),
    asyncRoute(async (req, res) => {
      const input = z
        .object({
          action: z.enum(["pause", "resume", "close", "archive", "cancel"]),
          expectedVersion: z.coerce.number().int().min(0),
          reason: z.string().trim().max(500).optional(),
        })
        .parse(req.body);
      const campaign = await prisma.campaign.findUnique({ where: { id: param(req, "id") } });
      if (!campaign || campaign.organizationId !== req.auth!.user.activeWorkspace?.id) {
        throw new DomainError("PERMISSION_DENIED", "You cannot change this campaign.");
      }
      const result = nextCampaignStatus({ from: campaign.status, action: input.action, actor: "owner", reason: input.reason, endsAt: campaign.endsAt });
      if (!result.ok) {
        throw new DomainError(
          "INVALID_CAMPAIGN_TRANSITION",
          result.reason === "ENDED" ? "This campaign has passed its end date." : "This campaign cannot be changed this way right now.",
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

  return router;
}
