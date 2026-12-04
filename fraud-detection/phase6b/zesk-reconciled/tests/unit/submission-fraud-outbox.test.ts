import { afterEach, describe, expect, it, vi } from "vitest";

const sequence = vi.hoisted(() => ({ value: 0 }));
vi.mock("@clipx/database", () => ({ prisma: {} }));
vi.mock("@clipx/utilities", () => ({ newId: (kind: string) => `${kind}_synthetic_test_${++sequence.value}` }));
import { writeSubmission } from "../../apps/api/src/routes/submissions.js";

const original = {
  mode: process.env.ZESK_MODE,
  enabled: process.env.ZESK_FRAUD_INTEGRATION_ENABLED,
  disabled: process.env.ZESK_FRAUD_EMERGENCY_DISABLED,
};
afterEach(() => {
  if (original.mode === undefined) delete process.env.ZESK_MODE; else process.env.ZESK_MODE = original.mode;
  if (original.enabled === undefined) delete process.env.ZESK_FRAUD_INTEGRATION_ENABLED; else process.env.ZESK_FRAUD_INTEGRATION_ENABLED = original.enabled;
  if (original.disabled === undefined) delete process.env.ZESK_FRAUD_EMERGENCY_DISABLED; else process.env.ZESK_FRAUD_EMERGENCY_DISABLED = original.disabled;
});

describe("actual submission writer integration boundary", () => {
  it("writes the existing workflow event and fraud event in the same caller transaction", async () => {
    process.env.ZESK_MODE = "synthetic-integration";
    process.env.ZESK_FRAUD_INTEGRATION_ENABLED = "1";
    delete process.env.ZESK_FRAUD_EMERGENCY_DISABLED;
    const created = { id: "submission_synthetic", submittedAt: new Date("2026-12-03T12:00:00Z") };
    const calls: unknown[] = [];
    const tx = {
      submission: {
        create: vi.fn().mockResolvedValue(created),
        findUnique: vi.fn().mockResolvedValue({ platform: "YOUTUBE", externalContentId: "synthetic_shadow_a", campaign: { isDemo: true } }),
      },
      auditLog: { create: vi.fn().mockResolvedValue(undefined) },
      outboxEvent: { create: vi.fn(async (input) => { calls.push(input.data); return undefined; }) },
    };
    const result = await writeSubmission(tx as never, {
      campaignId: "campaign_test", creatorId: "creator_test", ruleVersionId: "rules_test", socialAccountId: null,
      platform: "YOUTUBE", canonicalUrl: "https://youtube.example/synthetic", externalContentId: "synthetic_shadow_a",
    }, { actorId: "actor_test", requestId: "request_test", draftId: null });
    expect(result).toBe(created);
    expect(tx.submission.create).toHaveBeenCalledOnce();
    expect(calls).toHaveLength(2);
    expect(calls).toContainEqual(expect.objectContaining({ topic: "submission.verification_required" }));
    expect(calls).toContainEqual(expect.objectContaining({
      topic: "fraud.submission_requested",
      payload: { submissionId: created.id, eventType: "submission.verification_required", fixtureId: "clip_a_review", occurredAt: "2026-12-03T12:00:00.000Z" },
    }));
  });
});
