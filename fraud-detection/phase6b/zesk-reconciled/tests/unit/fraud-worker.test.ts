import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@clipx/database", () => ({ prisma: { submission: { findUnique: vi.fn() }, $executeRaw: vi.fn() } }));
vi.mock("@clipx/reward-engine", () => ({ releasePayoutRound: vi.fn(), settleCampaign: vi.fn() }));
vi.mock("@clipx/utilities", () => ({ newId: () => "riskAssessment_test" }));
vi.mock("../../apps/worker/src/fraud-service-client.mjs", () => ({ deliverSyntheticEvent: vi.fn() }));
import { prisma } from "@clipx/database";
import { deliverSyntheticEvent } from "../../apps/worker/src/fraud-service-client.mjs";
import { handleFraudSubmission } from "../../apps/worker/src/handlers.js";

const db = prisma as unknown as { submission: { findUnique: ReturnType<typeof vi.fn> }; $executeRaw: ReturnType<typeof vi.fn> };
const client = vi.mocked(deliverSyntheticEvent);
const original = {
  mode: process.env.ZESK_MODE,
  enabled: process.env.ZESK_FRAUD_INTEGRATION_ENABLED,
  disabled: process.env.ZESK_FRAUD_EMERGENCY_DISABLED,
};
afterEach(() => {
  vi.clearAllMocks();
  if (original.mode === undefined) delete process.env.ZESK_MODE; else process.env.ZESK_MODE = original.mode;
  if (original.enabled === undefined) delete process.env.ZESK_FRAUD_INTEGRATION_ENABLED; else process.env.ZESK_FRAUD_INTEGRATION_ENABLED = original.enabled;
  if (original.disabled === undefined) delete process.env.ZESK_FRAUD_EMERGENCY_DISABLED; else process.env.ZESK_FRAUD_EMERGENCY_DISABLED = original.disabled;
});
const enable = () => {
  process.env.ZESK_MODE = "synthetic-integration";
  process.env.ZESK_FRAUD_INTEGRATION_ENABLED = "1";
  delete process.env.ZESK_FRAUD_EMERGENCY_DISABLED;
};
const job = (eventType = "submission.verification_required", fixtureId = "clip_a_review") => ({
  id: "outboxEvent_stable", topic: "fraud.submission_requested",
  payload: { submissionId: "submission_from_db", eventType, fixtureId, occurredAt: "2026-12-03T10:05:00.000Z" }, attempts: 1,
});
const syntheticSubmission = {
  id: "submission_from_db", platform: "YOUTUBE", externalContentId: "synthetic_shadow_a",
  submittedAt: new Date("2026-12-03T10:00:00Z"), campaign: { isDemo: true },
  snapshots: [{ observedAt: new Date("2026-12-03T10:05:00Z") }],
};

describe("synthetic fraud outbox worker", () => {
  it("sends a stable server-derived event and persists only its receipt projection", async () => {
    enable();
    db.submission.findUnique.mockResolvedValue(syntheticSubmission);
    client.mockResolvedValue({ schema_version: 2, event_id: "synthetic_event_from_service", receipt_id: "synthetic_receipt_1", correlation_id: "synthetic_correlation_1", status: "accepted", advisory_status: "Review required", synthetic: true });
    db.$executeRaw.mockResolvedValue(1);
    await handleFraudSubmission(job());
    expect(client).toHaveBeenCalledWith(expect.objectContaining({
      event_type: "submission.verification_required", fixture_id: "clip_a_review",
      occurred_at: "2026-12-03T10:05:00.000Z",
    }));
    const sent = client.mock.calls[0]![0];
    expect(sent.event_id).toMatch(/^synthetic_/);
    expect(sent).not.toHaveProperty("tenant_id");
    expect(db.$executeRaw).toHaveBeenCalledOnce();
  });

  it("sends a corrected evidence revision using its durable outbox timestamp", async () => {
    enable();
    db.submission.findUnique.mockResolvedValue(syntheticSubmission);
    client.mockResolvedValue({ schema_version: 2, event_id: "synthetic_corrected", receipt_id: "synthetic_receipt_2", correlation_id: "synthetic_correlation_1", status: "accepted", advisory_status: "No unusual activity detected", synthetic: true });
    db.$executeRaw.mockResolvedValue(1);
    await handleFraudSubmission(job("provider.observation_corrected", "clip_a_correction"));
    expect(client.mock.calls[0]![0]).toMatchObject({ event_type: "provider.observation_corrected", fixture_id: "clip_a_correction" });
  });

  it("fails visibly when disabled, malformed, or outside the demo allowlist", async () => {
    await expect(handleFraudSubmission(job())).rejects.toThrow(/disabled/);
    enable();
    await expect(handleFraudSubmission(job("provider.observation_corrected", "clip_b_missing"))).rejects.toThrow(/mismatch/);
    db.submission.findUnique.mockResolvedValue({ ...syntheticSubmission, campaign: { isDemo: false } });
    await expect(handleFraudSubmission(job())).rejects.toThrow(/allowlist/);
    expect(client).not.toHaveBeenCalled();
  });
});
