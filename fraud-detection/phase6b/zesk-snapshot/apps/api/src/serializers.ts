import type { Prisma } from "@clipx/database";
import type { PublicCampaign } from "@clipx/contracts";
import { cpmRulesSchema } from "@clipx/contracts";
import { minorToRupeeString } from "@clipx/utilities";

export const campaignInclude = {
  brand: true,
  activeRuleVersion: true,
  _count: {
    select: {
      members: { where: { status: "ACTIVE" } },
      submissions: { where: { reviewStatus: "APPROVED", verificationStatus: "VERIFIED" } },
    },
  },
} as const satisfies Prisma.CampaignInclude;

export type CampaignWithRelations = Prisma.CampaignGetPayload<{ include: typeof campaignInclude }>;

function compactRupees(minor: string): string {
  const plain = minorToRupeeString(BigInt(minor));
  return plain.endsWith(".00") ? plain.slice(0, -3) : plain;
}

export function serializeCampaign(campaign: CampaignWithRelations): PublicCampaign {
  const parsedRules = campaign.activeRuleVersion
    ? cpmRulesSchema.safeParse(campaign.activeRuleVersion.rules)
    : null;
  const rules = parsedRules?.success ? parsedRules.data : null;
  const allocated = campaign.allocatedMinor + campaign.reservedMinor;
  const remaining = campaign.rewardBudgetMinor - allocated;
  const capacityPercent =
    campaign.rewardBudgetMinor > 0n
      ? Number((allocated * 10_000n) / campaign.rewardBudgetMinor) / 100
      : 0;

  return {
    id: campaign.id,
    slug: campaign.slug,
    title: campaign.title,
    description: campaign.description,
    contentType: campaign.contentType,
    rewardModel: campaign.rewardModel,
    visibility: campaign.visibility,
    status: campaign.status,
    currency: campaign.currency,
    rewardBudgetMinor: campaign.rewardBudgetMinor.toString(),
    allocatedMinor: campaign.allocatedMinor.toString(),
    reservedMinor: campaign.reservedMinor.toString(),
    startsAt: campaign.startsAt?.toISOString() ?? null,
    endsAt: campaign.endsAt?.toISOString() ?? null,
    brand: { id: campaign.brand.id, name: campaign.brand.name, logoUrl: campaign.brand.logoUrl },
    platforms: campaign.activeRuleVersion?.platforms ?? [],
    rateLabel: rules ? `₹${compactRupees(rules.ratePerThousandMinor)} / 1K views` : "Rate on application",
    rules: rules
      ? {
          ratePerThousandMinor: rules.ratePerThousandMinor,
          perSubmissionCapMinor: rules.perSubmissionCapMinor,
          minimumEligibleViews: rules.minimumEligibleViews,
          trackingPeriodDays: rules.trackingPeriodDays,
          requiredHashtags: rules.requiredHashtags,
          requiredMentions: rules.requiredMentions,
        }
      : null,
    ruleVersionId: campaign.activeRuleVersionId,
    creatorCount: campaign._count.members,
    capacityPercent: Math.min(100, Math.max(0, capacityPercent)),
    isDemo: campaign.isDemo,
    version: campaign.version,
    specialties: campaign.specialties,
    contentRequirements: campaign.contentRequirements,
    requiresDraftReview: campaign.requiresDraftReview,
    publishedAt: campaign.publishedAt?.toISOString() ?? null,
    remainingMinor: (remaining > 0n ? remaining : 0n).toString(),
    approvedSubmissionCount: campaign._count.submissions,
    category: campaign.category,
    coverImageUrl: campaign.coverImageUrl,
    featured: campaign.featuredAt !== null,
  };
}

export function publicSubmission(submission: {
  id: string;
  campaignId: string;
  platform: string;
  canonicalUrl: string;
  reviewStatus: string;
  verificationStatus: string;
  verificationSource: string;
  submittedAt: Date;
  publishedAt: Date | null;
  version: number;
}) {
  return {
    id: submission.id,
    campaignId: submission.campaignId,
    platform: submission.platform,
    url: submission.canonicalUrl,
    reviewStatus: submission.reviewStatus,
    verificationStatus: submission.verificationStatus,
    verificationSource: submission.verificationSource,
    submittedAt: submission.submittedAt.toISOString(),
    publishedAt: submission.publishedAt?.toISOString() ?? null,
    version: submission.version,
  };
}

export interface SampleClip {
  id: string;
  platform: string;
  url: string;
  posterUrl: string | null;
  verifiedViews: string | null;
  observedAt: string | null;
  creator: string;
}

/** An approved, verified clip the brand marked shareable as an example. Views are the latest verified snapshot. */
export function serializeSample(submission: {
  id: string;
  platform: string;
  canonicalUrl: string;
  posterUrl: string | null;
  snapshots: Array<{ metricValue: bigint; observedAt: Date }>;
  socialAccount: { handle: string } | null;
  creator: { profile: { displayName: string } | null };
}): SampleClip {
  const snapshot = submission.snapshots[0];
  return {
    id: submission.id,
    platform: submission.platform,
    url: submission.canonicalUrl,
    posterUrl: submission.posterUrl,
    verifiedViews: snapshot ? snapshot.metricValue.toString() : null,
    observedAt: snapshot ? snapshot.observedAt.toISOString() : null,
    creator: submission.socialAccount?.handle ?? submission.creator.profile?.displayName ?? "Creator",
  };
}

/**
 * The card-sized form used by lists and shelves. A card never shows the description or the
 * requirement lists, so sending them for hundreds of campaigns only makes pages heavier.
 */
export function toCard(campaign: PublicCampaign): PublicCampaign {
  return { ...campaign, description: "", contentRequirements: [], specialties: campaign.specialties ?? [] };
}
