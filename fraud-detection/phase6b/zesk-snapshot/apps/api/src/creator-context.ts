import type { Request } from "express";
import { resolveParticipation, type Participation } from "@clipx/contracts";
import { prisma } from "@clipx/database";
import type { CampaignWithRelations } from "./serializers.js";

/** A signed-in creator acting as themselves (not a brand workspace, not an admin). */
export function isCreatorViewer(req: Request): boolean {
  const auth = req.auth;
  if (!auth) return false;
  if (auth.user.isAdmin) return false;
  if (auth.user.activeWorkspace?.type === "BRAND") return false;
  return auth.roles.includes("CREATOR");
}

export interface ViewerRecords {
  membership: { status: string; joinedAt: Date; ruleVersionId: string; id: string } | null;
  application: { status: string; createdAt: Date; decidedAt: Date | null; id: string } | null;
}

/** Memberships and applications for one creator across many campaigns, two queries total. */
export async function viewerRecords(userId: string, campaignIds: string[]): Promise<Map<string, ViewerRecords>> {
  const [members, applications] = await Promise.all([
    prisma.campaignMember.findMany({ where: { creatorId: userId, campaignId: { in: campaignIds } } }),
    prisma.campaignApplication.findMany({ where: { creatorId: userId, campaignId: { in: campaignIds } } }),
  ]);
  const result = new Map<string, ViewerRecords>();
  for (const id of campaignIds) result.set(id, { membership: null, application: null });
  for (const member of members) result.get(member.campaignId)!.membership = member;
  for (const application of applications) result.get(application.campaignId)!.application = application;
  return result;
}

export function participationFor(
  campaign: Pick<
    CampaignWithRelations,
    "status" | "visibility" | "startsAt" | "endsAt" | "rewardBudgetMinor" | "allocatedMinor" | "reservedMinor" | "requiresDraftReview"
  >,
  req: Request,
  records: ViewerRecords,
): Participation {
  return resolveParticipation({
    campaign: {
      status: campaign.status,
      visibility: campaign.visibility,
      startsAt: campaign.startsAt,
      endsAt: campaign.endsAt,
      remainingMinor: campaign.rewardBudgetMinor - campaign.allocatedMinor - campaign.reservedMinor,
      requiresDraftReview: campaign.requiresDraftReview,
    },
    viewer: req.auth ? { isCreator: isCreatorViewer(req) } : null,
    membership: records.membership,
    application: records.application,
  });
}

/** Group-count helper: turns [{status, _count}] rows into a plain record. */
export function countBy<T extends string>(rows: Array<{ key: T; count: number }>): Partial<Record<T, number>> {
  const out: Partial<Record<T, number>> = {};
  for (const row of rows) out[row.key] = (out[row.key] ?? 0) + row.count;
  return out;
}
