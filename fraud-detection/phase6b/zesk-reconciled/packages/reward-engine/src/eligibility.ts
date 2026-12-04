import type { Prisma } from "@clipx/database";

/**
 * Which posts may be paid, and which view readings may be paid on. One definition, used by
 * settlement (which moves money) and by campaign insights (which shows what settlement would do),
 * so the two can never disagree.
 *
 * A post counts only when a person approved it, its views were verified, nobody has parked it,
 * no fraud case is open or upheld against it, and its creator's account is active. Connecting a
 * channel, proving ownership, or a platform statistic arriving changes none of those by itself.
 */
export const BLOCKING_FRAUD_STATUSES = ["OPEN", "INVESTIGATING", "HOLD_PLACED", "RESOLVED_CONFIRMED"] as const;

export function payableSubmissionWhere(campaignId: string): Prisma.SubmissionWhereInput {
  return {
    campaignId,
    reviewStatus: "APPROVED",
    verificationStatus: "VERIFIED",
    holdAt: null,
    creator: { status: "ACTIVE" },
    fraudCases: { none: { status: { in: [...BLOCKING_FRAUD_STATUSES] } } },
  };
}

/**
 * A reading that may be paid on: a view count that was actually retrieved, recorded by a reviewer
 * with evidence or by a platform API. Authorized analytics live in their own table and are never read here.
 */
export const PAYABLE_VIEWS_WHERE = {
  metricName: "views",
  retrievalStatus: "OK",
  verificationSource: { in: ["API", "MANUAL"] },
} as const satisfies Prisma.SubmissionMetricSnapshotWhereInput;
