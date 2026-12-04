import { prisma } from "@clipx/database";
import { releasePayoutRound, settleCampaign } from "@clipx/reward-engine";
import { newId } from "@clipx/utilities";
import { createHash } from "node:crypto";

export interface JobRecord {
  id: string;
  topic: string;
  payload: Record<string, unknown>;
  attempts: number;
}

const SYSTEM_ACTOR = "system_worker";

function payloadString(payload: Record<string, unknown>, key: string): string {
  const value = payload[key];
  return typeof value === "string" ? value : "";
}

async function notifyAdmins(title: string, body: string, href: string, dedupeKey: string): Promise<void> {
  const admins = await prisma.user.findMany({
    where: {
      status: "ACTIVE",
      userRoles: { some: { role: { key: { in: ["PLATFORM_ADMIN", "SUPER_ADMIN", "RISK_REVIEWER"] } } } },
    },
    select: { id: true },
  });
  if (admins.length === 0) return;
  await prisma.notification.createMany({
    data: admins.map((admin) => ({
      id: newId("notification"),
      userId: admin.id,
      type: "SYSTEM",
      title,
      body,
      href,
      dedupeKey: `${dedupeKey}:${admin.id}`,
    })),
    skipDuplicates: true,
  });
}

export async function handleVerificationRequired(job: JobRecord): Promise<void> {
  const submissionId = payloadString(job.payload, "submissionId");
  if (!submissionId) return;
  const submission = await prisma.submission.findUnique({
    where: { id: submissionId },
    include: { campaign: true, creator: { include: { profile: true } } },
  });
  if (!submission) return;
  if (submission.reviewStatus !== "VERIFICATION_REQUIRED") return;

  await notifyAdmins(
    "Clip waiting for verification",
    `${submission.creator.profile?.displayName ?? "A creator"} submitted a ${submission.platform} clip for “${submission.campaign.title}”. Social APIs are not connected, so verify it manually.`,
    `/admin/submissions?status=VERIFICATION_REQUIRED`,
    `verify:${submission.id}`,
  );
}

export async function handleMetricSync(job: JobRecord): Promise<void> {
  const submissionId = payloadString(job.payload, "submissionId");
  if (!submissionId) return;
  const submission = await prisma.submission.findUnique({ where: { id: submissionId } });
  if (!submission || submission.reviewStatus !== "APPROVED") return;

  // No fabricated metrics. Without platform credentials the correct outcome is
  // an explicit "not retrieved" state, surfaced to admins for manual entry.
  await notifyAdmins(
    "Metric sync needs manual entry",
    "YouTube and Meta credentials are not configured on this deployment. Enter the latest view count from the verification queue.",
    `/admin/submissions?status=APPROVED`,
    `metric-sync:${submission.id}`,
  );
}

export async function handleCampaignEnded(job: JobRecord): Promise<void> {
  const campaignId = payloadString(job.payload, "campaignId");
  if (!campaignId) return;
  const campaign = await prisma.campaign.findUnique({ where: { id: campaignId } });
  if (!campaign || campaign.status !== "ACTIVE") return;
  const summary = await settleCampaign(campaignId, SYSTEM_ACTOR);
  await notifyAdmins(
    "Settlement calculated",
    `Payout round ${summary.payoutRoundId} is ready for release.`,
    "/admin",
    `settlement:${summary.payoutRoundId}`,
  );
}

export async function handlePayoutRelease(job: JobRecord): Promise<void> {
  const roundId = payloadString(job.payload, "payoutRoundId");
  if (!roundId) return;
  const round = await prisma.payoutRound.findUnique({ where: { id: roundId } });
  if (!round || round.status !== "CLOSED") return;
  await releasePayoutRound(roundId, SYSTEM_ACTOR);
}

export async function handleNotification(job: JobRecord): Promise<void> {
  // In-app notifications are written by the originating transaction. Email is
  // deliberately disabled until SES is configured; the event stays recorded.
  const title = payloadString(job.payload, "title");
  console.log(`[worker] notification queued: ${title || job.topic}`);
}

/** Synthetic-only delivery from the transactional Zesk submission outbox. */
export async function handleFraudSubmission(job: JobRecord): Promise<void> {
  if (process.env.ZESK_MODE !== "synthetic-integration" || process.env.ZESK_FRAUD_INTEGRATION_ENABLED !== "1" || process.env.ZESK_FRAUD_EMERGENCY_DISABLED === "1") {
    throw new Error("Synthetic fraud integration is disabled; event remains visible for bounded retry");
  }
  const submissionId = payloadString(job.payload, "submissionId");
  const fixtureId = payloadString(job.payload, "fixtureId");
  const eventType = payloadString(job.payload, "eventType");
  const occurredAt = payloadString(job.payload, "occurredAt");
  const allowed = { synthetic_shadow_a: ["clip_a_review", "clip_a_correction"], synthetic_shadow_b: ["clip_b_missing"] } as const;
  if (!submissionId || !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/.test(occurredAt) ||
      !Number.isFinite(Date.parse(occurredAt)) || !["clip_a_review", "clip_a_correction", "clip_b_missing"].includes(fixtureId) ||
      (eventType !== "submission.verification_required" && eventType !== "provider.observation_corrected")) {
    throw new Error("Invalid synthetic fraud outbox payload");
  }
  const typedFixtureId = fixtureId as "clip_a_review" | "clip_a_correction" | "clip_b_missing";
  if ((typedFixtureId === "clip_b_missing" && eventType !== "submission.verification_required") ||
      (typedFixtureId === "clip_a_correction") !== (eventType === "provider.observation_corrected")) {
    throw new Error("Synthetic fraud fixture and event type mismatch");
  }

  const submission = await prisma.submission.findUnique({
    where: { id: submissionId },
    include: { campaign: { select: { isDemo: true } } },
  });
  if (!submission?.campaign.isDemo || submission.platform !== "YOUTUBE" ||
      !allowed[submission.externalContentId as keyof typeof allowed]?.includes(typedFixtureId as never)) {
    throw new Error("Submission is outside synthetic fraud allowlist");
  }

  const suffix = createHash("sha256").update(job.id).digest("hex").slice(0, 24);
  const event = {
    schema_version: 2,
    event_id: `synthetic_${suffix}`,
    event_type: eventType,
    fixture_id: typedFixtureId,
    occurred_at: occurredAt,
    correlation_id: `synthetic_${createHash("sha256").update(submission.id).digest("hex").slice(0, 24)}`,
  } as const;
  const client = await import("./fraud-service-client.mjs");
  const receipt = await client.deliverSyntheticEvent(event);
  await prisma.$executeRaw`
    INSERT INTO fraud_advisory_projections
      (id, "submissionId", "eventId", "correlationId", "receiptId", "advisoryStatus")
    VALUES (${newId("riskAssessment")}, ${submission.id}, ${receipt.event_id}, ${receipt.correlation_id}, ${receipt.receipt_id}, ${receipt.advisory_status})
    ON CONFLICT ("eventId") DO NOTHING
  `;
}

export const HANDLERS: Record<string, (job: JobRecord) => Promise<void>> = {
  "submission.verification_required": handleVerificationRequired,
  "submission.metric_sync": handleMetricSync,
  "campaign.ended": handleCampaignEnded,
  "payout.round.release": handlePayoutRelease,
  "notification.send": handleNotification,
  "fraud.submission_requested": handleFraudSubmission,
};
