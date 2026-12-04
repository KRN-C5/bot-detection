import type { Prisma } from "@clipx/database";
import { postJournal, type PostedJournal } from "./ledger.js";
import { ACCOUNTS } from "./accounts.js";

interface BaseJournal {
  tx: Prisma.TransactionClient;
  createdBy: string;
  effectiveAt?: Date;
}

export async function postFunding(
  params: BaseJournal & {
    organizationId: string;
    campaignId: string;
    paymentId: string;
    rewardBudgetMinor: bigint;
    brandFeeMinor: bigint;
    totalMinor: bigint;
  },
): Promise<PostedJournal> {
  return postJournal(params.tx, {
    kind: "FUNDING",
    referenceType: "PAYMENT_ORDER",
    referenceId: params.paymentId,
    idempotencyKey: `funding:${params.paymentId}`,
    createdBy: params.createdBy,
    effectiveAt: params.effectiveAt,
    metadata: { campaignId: params.campaignId, organizationId: params.organizationId },
    entries: [
      { code: ACCOUNTS.RAZORPAY_CLEARING, direction: "DEBIT", amountMinor: params.totalMinor },
      {
        code: ACCOUNTS.CAMPAIGN_UNALLOCATED,
        subledgerKey: params.campaignId,
        direction: "CREDIT",
        amountMinor: params.rewardBudgetMinor,
      },
      ...(params.brandFeeMinor > 0n
        ? [
            {
              code: ACCOUNTS.DEFERRED_PLATFORM_FEES,
              subledgerKey: params.campaignId,
              direction: "CREDIT" as const,
              amountMinor: params.brandFeeMinor,
            },
          ]
        : []),
    ],
  });
}

export async function postRewardAllocation(
  params: BaseJournal & {
    campaignId: string;
    creatorId: string;
    submissionId: string;
    allocationId: string;
    grossMinor: bigint;
    creatorFeeMinor: bigint;
    netMinor: bigint;
    calculationVersion: string;
  },
): Promise<PostedJournal> {
  return postJournal(params.tx, {
    kind: "ALLOCATION",
    referenceType: "REWARD_ALLOCATION",
    referenceId: params.allocationId,
    idempotencyKey: `allocation:${params.allocationId}`,
    createdBy: params.createdBy,
    effectiveAt: params.effectiveAt,
    calculationVersion: params.calculationVersion,
    metadata: {
      campaignId: params.campaignId,
      creatorId: params.creatorId,
      submissionId: params.submissionId,
    },
    entries: [
      {
        code: ACCOUNTS.CAMPAIGN_UNALLOCATED,
        subledgerKey: params.campaignId,
        direction: "DEBIT",
        amountMinor: params.grossMinor,
      },
      {
        code: ACCOUNTS.CREATOR_PENDING,
        subledgerKey: params.creatorId,
        direction: "CREDIT",
        amountMinor: params.netMinor,
      },
      ...(params.creatorFeeMinor > 0n
        ? [
            {
              code: ACCOUNTS.CREATOR_FEE_REVENUE,
              subledgerKey: params.campaignId,
              direction: "CREDIT" as const,
              amountMinor: params.creatorFeeMinor,
            },
          ]
        : []),
    ],
  });
}

export async function postSettlement(
  params: BaseJournal & { creatorId: string; settlementId: string; amountMinor: bigint },
): Promise<PostedJournal> {
  return postJournal(params.tx, {
    kind: "SETTLEMENT",
    referenceType: "SETTLEMENT",
    referenceId: params.settlementId,
    idempotencyKey: `settlement:${params.settlementId}`,
    createdBy: params.createdBy,
    effectiveAt: params.effectiveAt,
    entries: [
      {
        code: ACCOUNTS.CREATOR_PENDING,
        subledgerKey: params.creatorId,
        direction: "DEBIT",
        amountMinor: params.amountMinor,
      },
      {
        code: ACCOUNTS.CREATOR_AVAILABLE,
        subledgerKey: params.creatorId,
        direction: "CREDIT",
        amountMinor: params.amountMinor,
      },
    ],
  });
}

export async function postHold(
  params: BaseJournal & { creatorId: string; holdId: string; amountMinor: bigint },
): Promise<PostedJournal> {
  return postJournal(params.tx, {
    kind: "HOLD",
    referenceType: "PAYOUT_HOLD",
    referenceId: params.holdId,
    idempotencyKey: `hold:${params.holdId}`,
    createdBy: params.createdBy,
    effectiveAt: params.effectiveAt,
    entries: [
      {
        code: ACCOUNTS.CREATOR_PENDING,
        subledgerKey: params.creatorId,
        direction: "DEBIT",
        amountMinor: params.amountMinor,
      },
      {
        code: ACCOUNTS.CREATOR_HELD,
        subledgerKey: params.creatorId,
        direction: "CREDIT",
        amountMinor: params.amountMinor,
      },
    ],
  });
}

export async function postHoldRelease(
  params: BaseJournal & { creatorId: string; holdId: string; amountMinor: bigint },
): Promise<PostedJournal> {
  return postJournal(params.tx, {
    kind: "HOLD_RELEASE",
    referenceType: "PAYOUT_HOLD",
    referenceId: params.holdId,
    idempotencyKey: `hold-release:${params.holdId}`,
    createdBy: params.createdBy,
    effectiveAt: params.effectiveAt,
    entries: [
      {
        code: ACCOUNTS.CREATOR_HELD,
        subledgerKey: params.creatorId,
        direction: "DEBIT",
        amountMinor: params.amountMinor,
      },
      {
        code: ACCOUNTS.CREATOR_PENDING,
        subledgerKey: params.creatorId,
        direction: "CREDIT",
        amountMinor: params.amountMinor,
      },
    ],
  });
}

export async function postWithdrawalReservation(
  params: BaseJournal & { creatorId: string; withdrawalId: string; amountMinor: bigint },
): Promise<PostedJournal> {
  return postJournal(params.tx, {
    kind: "WITHDRAWAL_RESERVATION",
    referenceType: "WITHDRAWAL",
    referenceId: params.withdrawalId,
    idempotencyKey: `withdrawal-reservation:${params.withdrawalId}`,
    createdBy: params.createdBy,
    effectiveAt: params.effectiveAt,
    entries: [
      {
        code: ACCOUNTS.CREATOR_AVAILABLE,
        subledgerKey: params.creatorId,
        direction: "DEBIT",
        amountMinor: params.amountMinor,
      },
      {
        code: ACCOUNTS.CREATOR_WITHDRAWALS_PAYABLE,
        subledgerKey: params.creatorId,
        direction: "CREDIT",
        amountMinor: params.amountMinor,
      },
    ],
  });
}

export async function postPayoutSuccess(
  params: BaseJournal & { creatorId: string; withdrawalId: string; amountMinor: bigint },
): Promise<PostedJournal> {
  return postJournal(params.tx, {
    kind: "PAYOUT_SUCCESS",
    referenceType: "WITHDRAWAL",
    referenceId: params.withdrawalId,
    idempotencyKey: `payout-success:${params.withdrawalId}`,
    createdBy: params.createdBy,
    effectiveAt: params.effectiveAt,
    entries: [
      {
        code: ACCOUNTS.CREATOR_WITHDRAWALS_PAYABLE,
        subledgerKey: params.creatorId,
        direction: "DEBIT",
        amountMinor: params.amountMinor,
      },
      {
        code: ACCOUNTS.RAZORPAYX_CLEARING,
        direction: "CREDIT",
        amountMinor: params.amountMinor,
      },
    ],
  });
}

export async function postPayoutFailure(
  params: BaseJournal & { creatorId: string; withdrawalId: string; amountMinor: bigint },
): Promise<PostedJournal> {
  return postJournal(params.tx, {
    kind: "PAYOUT_FAILURE",
    referenceType: "WITHDRAWAL",
    referenceId: params.withdrawalId,
    idempotencyKey: `payout-failure:${params.withdrawalId}`,
    createdBy: params.createdBy,
    effectiveAt: params.effectiveAt,
    entries: [
      {
        code: ACCOUNTS.CREATOR_WITHDRAWALS_PAYABLE,
        subledgerKey: params.creatorId,
        direction: "DEBIT",
        amountMinor: params.amountMinor,
      },
      {
        code: ACCOUNTS.CREATOR_AVAILABLE,
        subledgerKey: params.creatorId,
        direction: "CREDIT",
        amountMinor: params.amountMinor,
      },
    ],
  });
}

export async function postRefund(
  params: BaseJournal & { campaignId: string; refundId: string; amountMinor: bigint },
): Promise<PostedJournal> {
  return postJournal(params.tx, {
    kind: "REFUND",
    referenceType: "REFUND",
    referenceId: params.refundId,
    idempotencyKey: `refund:${params.refundId}`,
    createdBy: params.createdBy,
    effectiveAt: params.effectiveAt,
    entries: [
      {
        code: ACCOUNTS.CAMPAIGN_UNALLOCATED,
        subledgerKey: params.campaignId,
        direction: "DEBIT",
        amountMinor: params.amountMinor,
      },
      {
        code: ACCOUNTS.REFUND_LIABILITY,
        direction: "CREDIT",
        amountMinor: params.amountMinor,
      },
    ],
  });
}
