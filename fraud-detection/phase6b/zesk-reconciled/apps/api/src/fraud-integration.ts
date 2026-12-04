import type { Prisma } from "@clipx/database";
import { newId } from "@clipx/utilities";

const FIXTURES: Record<string, string> = {
  synthetic_shadow_a: "clip_a_review",
  synthetic_shadow_b: "clip_b_missing",
};

/** Queue only explicitly allowlisted synthetic demo content; callers cannot supply fixture or tenant IDs. */
export async function enqueueSyntheticFraudEvent(
  tx: Prisma.TransactionClient,
  submissionId: string,
  eventType: "submission.verification_required" | "provider.observation_corrected",
  occurredAt: Date = new Date(),
): Promise<void> {
  if (process.env.ZESK_MODE !== "synthetic-integration" ||
      process.env.ZESK_FRAUD_INTEGRATION_ENABLED !== "1" ||
      process.env.ZESK_FRAUD_EMERGENCY_DISABLED === "1") return;

  const submission = await tx.submission.findUnique({
    where: { id: submissionId },
    select: { platform: true, externalContentId: true, campaign: { select: { isDemo: true } } },
  });
  if (!submission?.campaign.isDemo || submission.platform !== "YOUTUBE") return;
  const baseFixture = FIXTURES[submission.externalContentId];
  if (!baseFixture || (baseFixture === "clip_b_missing" && eventType !== "submission.verification_required")) return;
  const fixtureId = eventType === "provider.observation_corrected" ? "clip_a_correction" : baseFixture;
  await tx.outboxEvent.create({
    data: {
      id: newId("outboxEvent"),
      topic: "fraud.submission_requested",
      payload: { submissionId, eventType, fixtureId, occurredAt: occurredAt.toISOString() },
    },
  });
}
