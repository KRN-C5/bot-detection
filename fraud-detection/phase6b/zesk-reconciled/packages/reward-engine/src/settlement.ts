import { DomainError } from "@clipx/contracts";
import { prisma, type Prisma } from "@clipx/database";
import { postRewardAllocation, postSettlement } from "@clipx/financial-engine";
import { newId } from "@clipx/utilities";
import { CALCULATION_VERSION, calculateCpmReward, parseCpmRules } from "./cpm.js";
import { PAYABLE_VIEWS_WHERE, payableSubmissionWhere } from "./eligibility.js";

export interface SettlementSummary {
  payoutRoundId: string;
  campaignId: string;
  allocations: number;
  grossMinor: string;
  netMinor: string;
  status: string;
}

export async function settleCampaign(campaignId: string, actorId: string): Promise<SettlementSummary> {
  return prisma.$transaction(async (tx) => {
    const campaign = await tx.campaign.findUnique({
      where: { id: campaignId },
      include: { activeRuleVersion: true, ruleVersions: { orderBy: { versionNumber: "desc" }, take: 1 } },
    });
    if (!campaign) throw new DomainError("INTERNAL_ERROR", "Campaign not found");

    const ruleVersion = campaign.activeRuleVersion ?? campaign.ruleVersions[0];
    if (!ruleVersion) throw new DomainError("INVALID_CAMPAIGN_TRANSITION", "Campaign has no frozen rule version");
    if (ruleVersion.rules === null || typeof ruleVersion.rules !== "object") {
      throw new DomainError("INTERNAL_ERROR", "Rule version has no rules");
    }

    const existingRound = await tx.payoutRound.findUnique({
      where: { campaignId_roundNumber: { campaignId, roundNumber: 1 } },
    });

    if (existingRound && existingRound.status !== "OPEN" && existingRound.status !== "FAILED") {
      return {
        payoutRoundId: existingRound.id,
        campaignId,
        allocations: await tx.rewardAllocation.count({ where: { payoutRoundId: existingRound.id } }),
        grossMinor: existingRound.totalGrossMinor.toString(),
        netMinor: existingRound.totalNetMinor.toString(),
        status: existingRound.status,
      };
    }

    const rules = parseCpmRules(ruleVersion.rules);
    const now = new Date();
    const round =
      existingRound ??
      (await tx.payoutRound.create({
        data: {
          id: newId("payoutRound"),
          campaignId,
          roundNumber: 1,
          status: "CALCULATING",
          periodStart: campaign.startsAt ?? now,
          periodEnd: now,
        },
      }));

    await tx.payoutRound.update({ where: { id: round.id }, data: { status: "CALCULATING" } });

    const locked = await tx.$queryRaw<
      { rewardBudgetMinor: bigint; allocatedMinor: bigint }[]
    >`SELECT "rewardBudgetMinor", "allocatedMinor" FROM campaigns WHERE id = ${campaignId} FOR UPDATE`;

    const budget = locked[0];
    if (!budget) throw new DomainError("INTERNAL_ERROR", "Campaign budget row not found");

    let campaignRemaining = budget.rewardBudgetMinor - budget.allocatedMinor;
    let totalGross = 0n;
    let totalNet = 0n;
    let allocationCount = 0;

    // Approval alone is not enough to be paid: see eligibility.ts.
    const submissions = await tx.submission.findMany({
      where: payableSubmissionWhere(campaignId),
      orderBy: [{ submittedAt: "asc" }, { id: "asc" }],
    });

    for (const submission of submissions) {
      const snapshot = await tx.submissionMetricSnapshot.findFirst({
        where: { submissionId: submission.id, ...PAYABLE_VIEWS_WHERE },
        orderBy: { observedAt: "desc" },
      });
      if (!snapshot) continue;

      const previous = await tx.rewardAllocation.aggregate({
        where: { submissionId: submission.id },
        _sum: { amountMinor: true },
      });
      const previouslyAllocatedGross = previous._sum.amountMinor ?? 0n;

      const creatorAllocated = await tx.rewardAllocation.aggregate({
        where: { campaignId, calculation: { submission: { creatorId: submission.creatorId } } },
        _sum: { amountMinor: true },
      });

      const perCreatorCap = rules.perCreatorCapMinor === null ? null : BigInt(rules.perCreatorCapMinor);
      const creatorRemaining =
        perCreatorCap === null ? campaignRemaining : perCreatorCap - (creatorAllocated._sum.amountMinor ?? 0n);

      if (creatorRemaining <= 0n || campaignRemaining <= 0n) continue;

      const result = calculateCpmReward({
        eligibleViews: snapshot.metricValue,
        ratePerThousandMinor: BigInt(rules.ratePerThousandMinor),
        perSubmissionCapMinor:
          rules.perSubmissionCapMinor === null ? null : BigInt(rules.perSubmissionCapMinor),
        previouslyAllocatedGrossMinor: previouslyAllocatedGross,
        creatorRemainingMinor: creatorRemaining,
        campaignRemainingMinor: campaignRemaining,
        minimumEligibleViews: rules.minimumEligibleViews,
      });

      if (!result.eligible || result.allocationMinor <= 0n) continue;

      const calculation = await tx.rewardCalculation.create({
        data: {
          id: newId("rewardCalculation"),
          submissionId: submission.id,
          campaignId,
          ruleVersionId: ruleVersion.id,
          calculationVersion: CALCULATION_VERSION,
          eligibleViews: result.eligibleViews,
          grossMinor: result.allocationMinor,
          creatorFeeMinor: result.creatorFeeMinor,
          deductionsMinor: 0n,
          netMinor: result.netMinor,
          status: "ALLOCATED",
        },
      });

      const allocationId = newId("rewardAllocation");
      const journal = await postRewardAllocation({
        tx,
        createdBy: actorId,
        campaignId,
        creatorId: submission.creatorId,
        submissionId: submission.id,
        allocationId,
        grossMinor: result.allocationMinor,
        creatorFeeMinor: result.creatorFeeMinor,
        netMinor: result.netMinor,
        calculationVersion: CALCULATION_VERSION,
      });

      await tx.rewardAllocation.create({
        data: {
          id: allocationId,
          submissionId: submission.id,
          campaignId,
          payoutRoundId: round.id,
          calculationId: calculation.id,
          amountMinor: result.allocationMinor,
          ledgerTransactionId: journal.transactionId,
          idempotencyKey: `allocation:${allocationId}`,
        },
      });

      await tx.earning.create({
        data: {
          id: newId("earning"),
          creatorId: submission.creatorId,
          campaignId,
          submissionId: submission.id,
          status: "PENDING_SETTLEMENT",
          grossMinor: result.allocationMinor,
          feeMinor: result.creatorFeeMinor,
          netMinor: result.netMinor,
        },
      });

      campaignRemaining -= result.allocationMinor;
      totalGross += result.allocationMinor;
      totalNet += result.netMinor;
      allocationCount += 1;
    }

    await tx.campaign.update({
      where: { id: campaignId },
      data: {
        allocatedMinor: { increment: totalGross },
        status: campaign.status === "ACTIVE" ? "SUBMISSIONS_CLOSED" : campaign.status,
        version: { increment: 1 },
      },
    });

    await tx.payoutRound.update({
      where: { id: round.id },
      data: {
        status: "POSTED",
        totalGrossMinor: totalGross,
        totalNetMinor: totalNet,
        closedAt: now,
      },
    });

    await tx.auditLog.create({
      data: {
        id: newId("auditLog"),
        actorType: "USER",
        actorId,
        action: "PAYOUT_ROUND_POSTED",
        targetType: "PAYOUT_ROUND",
        targetId: round.id,
        after: { totalGross: totalGross.toString(), totalNet: totalNet.toString(), allocationCount },
      },
    });

    return {
      payoutRoundId: round.id,
      campaignId,
      allocations: allocationCount,
      grossMinor: totalGross.toString(),
      netMinor: totalNet.toString(),
      status: "POSTED",
    };
  });
}

export async function releasePayoutRound(roundId: string, actorId: string): Promise<{ releasedCreators: number; netMinor: string }> {
  return prisma.$transaction(async (tx) => {
    const round = await tx.payoutRound.findUnique({ where: { id: roundId } });
    if (!round) throw new DomainError("INTERNAL_ERROR", "Payout round not found");
    if (round.status === "CLOSED") {
      return { releasedCreators: 0, netMinor: "0" };
    }
    if (round.status !== "POSTED") {
      throw new DomainError("INVALID_CAMPAIGN_TRANSITION", "Only a posted round can be released");
    }

    const postedBy = await tx.auditLog.findFirst({
      where: { action: "PAYOUT_ROUND_POSTED", targetType: "PAYOUT_ROUND", targetId: roundId },
      orderBy: { createdAt: "desc" },
    });
    if (postedBy?.actorId === actorId) {
      throw new DomainError(
        "MAKER_CHECKER_REQUIRED",
        "A second operator must release this payout round.",
      );
    }

    const allocations = await tx.rewardAllocation.findMany({
      where: { payoutRoundId: roundId },
      include: { calculation: { include: { submission: true } } },
    });

    const byCreator = new Map<string, bigint>();
    for (const allocation of allocations) {
      const creatorId = allocation.calculation.submission.creatorId;
      byCreator.set(creatorId, (byCreator.get(creatorId) ?? 0n) + allocation.calculation.netMinor);
    }

    let released = 0;
    let total = 0n;
    for (const [creatorId, netMinor] of byCreator) {
      if (netMinor <= 0n) continue;
      await postSettlement({
        tx,
        createdBy: actorId,
        creatorId,
        settlementId: `${roundId}:${creatorId}`,
        amountMinor: netMinor,
      });
      await tx.earning.updateMany({
        where: { creatorId, campaignId: round.campaignId, status: "PENDING_SETTLEMENT" },
        data: { status: "AVAILABLE", availableAt: new Date() },
      });
      released += 1;
      total += netMinor;
    }

    await tx.payoutRound.update({ where: { id: roundId }, data: { status: "CLOSED" } });
    await tx.auditLog.create({
      data: {
        id: newId("auditLog"),
        actorType: "USER",
        actorId,
        action: "PAYOUT_ROUND_RELEASED",
        targetType: "PAYOUT_ROUND",
        targetId: roundId,
        after: { released, total: total.toString() },
      },
    });

    return { releasedCreators: released, netMinor: total.toString() };
  });
}

export type RewardTransaction = Prisma.TransactionClient;
