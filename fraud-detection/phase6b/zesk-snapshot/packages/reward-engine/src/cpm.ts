import { cpmRulesSchema, type CpmRules } from "@clipx/contracts";
import { allocateCpm, applyBps, cpmGrossMinor } from "@clipx/utilities";

export const CALCULATION_VERSION = "cpm-v1";
export const CREATOR_SERVICE_FEE_BPS = 500;

export interface CpmRewardInput {
  eligibleViews: bigint;
  ratePerThousandMinor: bigint;
  perSubmissionCapMinor: bigint | null;
  previouslyAllocatedGrossMinor: bigint;
  creatorRemainingMinor: bigint;
  campaignRemainingMinor: bigint;
  minimumEligibleViews: number;
}

export interface CpmRewardResult {
  eligible: boolean;
  eligibleViews: bigint;
  cumulativeGrossMinor: bigint;
  cappedCumulativeMinor: bigint;
  newGrossMinor: bigint;
  allocationMinor: bigint;
  creatorFeeMinor: bigint;
  netMinor: bigint;
  calculationVersion: string;
}

export function calculateCpmReward(input: CpmRewardInput): CpmRewardResult {
  const eligible = input.eligibleViews >= BigInt(input.minimumEligibleViews) && input.eligibleViews > 0n;

  if (!eligible) {
    return {
      eligible: false,
      eligibleViews: input.eligibleViews,
      cumulativeGrossMinor: 0n,
      cappedCumulativeMinor: 0n,
      newGrossMinor: 0n,
      allocationMinor: 0n,
      creatorFeeMinor: 0n,
      netMinor: 0n,
      calculationVersion: CALCULATION_VERSION,
    };
  }

  const cumulative = cpmGrossMinor(input.eligibleViews, input.ratePerThousandMinor);
  const result = allocateCpm({
    eligibleViews: input.eligibleViews,
    ratePerThousandMinor: input.ratePerThousandMinor,
    capMinor: input.perSubmissionCapMinor,
    previouslyAllocatedGrossMinor: input.previouslyAllocatedGrossMinor,
    creatorRemainingMinor: input.creatorRemainingMinor,
    campaignRemainingMinor: input.campaignRemainingMinor,
  });

  const creatorFeeMinor = applyBps(result.allocationMinor, CREATOR_SERVICE_FEE_BPS);
  const netMinor = result.allocationMinor - creatorFeeMinor;

  return {
    eligible: true,
    eligibleViews: input.eligibleViews,
    cumulativeGrossMinor: cumulative,
    cappedCumulativeMinor: result.cappedMinor,
    newGrossMinor: result.grossMinor,
    allocationMinor: result.allocationMinor,
    creatorFeeMinor,
    netMinor,
    calculationVersion: CALCULATION_VERSION,
  };
}

export function parseCpmRules(value: unknown): CpmRules {
  const parsed = cpmRulesSchema.safeParse(value);
  if (!parsed.success) {
    throw new Error(`Invalid CPM rules: ${parsed.error.issues.map((issue) => issue.message).join(", ")}`);
  }
  return parsed.data;
}
