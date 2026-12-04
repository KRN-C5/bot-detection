import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@clipx/utilities", () => ({ newId: () => "outboxEvent_test" }));
import { enqueueSyntheticFraudEvent } from "../../apps/api/src/fraud-integration.js";

const old = {
  mode: process.env.ZESK_MODE,
  enabled: process.env.ZESK_FRAUD_INTEGRATION_ENABLED,
  disabled: process.env.ZESK_FRAUD_EMERGENCY_DISABLED,
};
const txFor = (row: unknown) => ({
  submission: { findUnique: vi.fn().mockResolvedValue(row) },
  outboxEvent: { create: vi.fn().mockResolvedValue(undefined) },
});

afterEach(() => {
  if (old.mode === undefined) delete process.env.ZESK_MODE; else process.env.ZESK_MODE = old.mode;
  if (old.enabled === undefined) delete process.env.ZESK_FRAUD_INTEGRATION_ENABLED; else process.env.ZESK_FRAUD_INTEGRATION_ENABLED = old.enabled;
  if (old.disabled === undefined) delete process.env.ZESK_FRAUD_EMERGENCY_DISABLED; else process.env.ZESK_FRAUD_EMERGENCY_DISABLED = old.disabled;
});

describe("synthetic fraud outbox intake", () => {
  const enable = () => {
    process.env.ZESK_MODE = "synthetic-integration";
    process.env.ZESK_FRAUD_INTEGRATION_ENABLED = "1";
    delete process.env.ZESK_FRAUD_EMERGENCY_DISABLED;
  };
  const safeSubmission = { platform: "YOUTUBE", externalContentId: "synthetic_shadow_a", campaign: { isDemo: true } };

  it("adds only a server-mapped demo event", async () => {
    enable();
    const tx = txFor(safeSubmission);
    await enqueueSyntheticFraudEvent(tx as never, "submission_from_database", "submission.verification_required", new Date("2026-12-03T12:00:00Z"));
    expect(tx.submission.findUnique).toHaveBeenCalledWith({
      where: { id: "submission_from_database" },
      select: { platform: true, externalContentId: true, campaign: { select: { isDemo: true } } },
    });
    expect(tx.outboxEvent.create).toHaveBeenCalledWith({ data: {
      id: "outboxEvent_test", topic: "fraud.submission_requested",
      payload: { submissionId: "submission_from_database", eventType: "submission.verification_required", fixtureId: "clip_a_review", occurredAt: "2026-12-03T12:00:00.000Z" },
    } });
  });

  it("maps corrections to the correction fixture in the same transaction", async () => {
    enable();
    const tx = txFor(safeSubmission);
    await enqueueSyntheticFraudEvent(tx as never, "submission_from_database", "provider.observation_corrected", new Date("2026-12-03T12:05:00Z"));
    expect(tx.outboxEvent.create).toHaveBeenCalledWith({ data: expect.objectContaining({
      topic: "fraud.submission_requested",
      payload: { submissionId: "submission_from_database", eventType: "provider.observation_corrected", fixtureId: "clip_a_correction", occurredAt: "2026-12-03T12:05:00.000Z" },
    }) });
  });

  it("does not enqueue non-demo, non-YouTube, or unlisted content", async () => {
    enable();
    for (const row of [
      { ...safeSubmission, campaign: { isDemo: false } },
      { ...safeSubmission, platform: "TIKTOK" },
      { ...safeSubmission, externalContentId: "real-content-id" },
    ]) {
      const tx = txFor(row);
      await enqueueSyntheticFraudEvent(tx as never, "id", "submission.verification_required");
      expect(tx.outboxEvent.create).not.toHaveBeenCalled();
    }
  });

  it("fails closed when disabled and rejects unsupported corrections", async () => {
    process.env.ZESK_MODE = "production";
    process.env.ZESK_FRAUD_INTEGRATION_ENABLED = "1";
    const disabled = txFor(safeSubmission);
    await enqueueSyntheticFraudEvent(disabled as never, "id", "submission.verification_required");
    expect(disabled.submission.findUnique).not.toHaveBeenCalled();
    enable();
    const missing = txFor({ ...safeSubmission, externalContentId: "synthetic_shadow_b" });
    await enqueueSyntheticFraudEvent(missing as never, "id", "provider.observation_corrected");
    expect(missing.outboxEvent.create).not.toHaveBeenCalled();
  });
});
