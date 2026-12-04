import "dotenv/config";
import { prisma } from "../../packages/database/src/index";

/**
 * One verified post in the demo brand's campaign, owned by the demo creator, for the
 * workspace specs. Created directly so the specs do not depend on which seeded posts are
 * still pending. The link is a placeholder, so nothing here contacts a platform.
 */
export async function createWorkspaceFixture(tag: string) {
  const id = `sub_e2e_${tag}_${Date.now().toString(36)}`;
  const externalId = `e2e${Date.now().toString(36)}zzzzzzzz`.slice(0, 11);
  const organizationId = (await prisma.organizationMember.findFirstOrThrow({ where: { user: { email: "brand@clipx.test" } } })).organizationId;
  const creator = await prisma.user.findUniqueOrThrow({ where: { email: "creator1@clipx.test" } });
  const member = await prisma.campaignMember.findFirstOrThrow({
    where: { creatorId: creator.id, status: "ACTIVE", campaign: { organizationId, status: "ACTIVE", activeRuleVersion: { platforms: { has: "YOUTUBE" } } } },
    include: { campaign: true },
  });
  await prisma.submission.create({
    data: {
      id,
      campaignId: member.campaignId,
      campaignRuleVersionId: member.campaign.activeRuleVersionId!,
      creatorId: creator.id,
      platform: "YOUTUBE",
      canonicalUrl: `https://www.youtube.com/watch?v=${externalId}`,
      externalContentId: externalId,
      reviewStatus: "PENDING_REVIEW",
      verificationStatus: "VERIFIED",
      verificationSource: "MANUAL",
      publishedAt: new Date(Date.now() - 6 * 86_400_000),
      submittedAt: new Date(Date.now() - 6 * 86_400_000 + 3_600_000),
    },
  });
  const day = 86_400_000;
  const readings = [5, 4, 2, 1].flatMap((daysAgo, index) => {
    const observedAt = new Date(Date.now() - daysAgo * day);
    const views = 4_000 + index * 3_000;
    const row = { submissionId: id, metricDefinitionVersion: "v1", observedAt, providerSource: "manual", retrievalStatus: "OK", verificationSource: "MANUAL" as const, rawEvidenceRef: "https://evidence.example/e2e" };
    return [
      { ...row, id: `snp_${id}_v${index}`, metricName: "views", metricValue: BigInt(views) },
      { ...row, id: `snp_${id}_l${index}`, metricName: "likes", metricValue: BigInt(Math.round(views * 0.05)) },
    ];
  });
  await prisma.submissionMetricSnapshot.createMany({ data: readings });
  return { id, campaignTitle: member.campaign.title };
}

export async function removeWorkspaceFixture(id: string) {
  await prisma.auditLog.deleteMany({ where: { targetId: id } });
  await prisma.notification.deleteMany({ where: { href: `/app/submissions/${id}` } });
  await prisma.submission.deleteMany({ where: { id } });
}

export async function foreignSubmissionId(): Promise<string> {
  const organizationId = (await prisma.organizationMember.findFirstOrThrow({ where: { user: { email: "brand@clipx.test" } } })).organizationId;
  const creator = await prisma.user.findUniqueOrThrow({ where: { email: "creator1@clipx.test" } });
  return (await prisma.submission.findFirstOrThrow({ where: { creatorId: { not: creator.id }, campaign: { organizationId: { not: organizationId } } }, select: { id: true } })).id;
}

export const disconnect = () => prisma.$disconnect();
