import { describe, expect, it } from "vitest";
import {
  campaignClosedReason,
  campaignNextAction,
  evaluateApply,
  evaluateJoin,
  qualificationPercent,
  resolveParticipation,
  type ParticipationCampaign,
} from "../../packages/contracts/src/participation";

const now = new Date("2026-12-02T10:00:00Z");
const open: ParticipationCampaign = {
  status: "ACTIVE",
  visibility: "PUBLIC",
  startsAt: "2026-11-20T00:00:00Z",
  endsAt: "2026-12-20T00:00:00Z",
  remainingMinor: "500000",
};
const joinBase = {
  campaign: { ...open, activeRuleVersionId: "crv_1" },
  acceptedRuleVersionId: "crv_1",
  isCreator: true,
  membership: null,
  application: null,
  now,
};

describe("campaign closure", () => {
  it("is open while active, started, not ended and funded", () => {
    expect(campaignClosedReason(open, now)).toBeNull();
  });
  it("names the reason it is closed", () => {
    expect(campaignClosedReason({ ...open, status: "PAUSED" }, now)).toBe("NOT_ACTIVE");
    expect(campaignClosedReason({ ...open, startsAt: "2026-12-05T00:00:00Z" }, now)).toBe("NOT_STARTED");
    expect(campaignClosedReason({ ...open, endsAt: "2026-12-01T00:00:00Z" }, now)).toBe("ENDED");
    expect(campaignClosedReason({ ...open, remainingMinor: "0" }, now)).toBe("BUDGET_EXHAUSTED");
  });
});

describe("join is idempotent and validated on the server", () => {
  it("creates a membership for an eligible creator", () => {
    expect(evaluateJoin(joinBase)).toEqual({ outcome: "CREATE" });
  });
  it("returns the existing membership instead of failing on a repeat", () => {
    expect(evaluateJoin({ ...joinBase, membership: { status: "ACTIVE" } })).toEqual({ outcome: "ALREADY_JOINED" });
  });
  it("stays idempotent after the campaign closes", () => {
    const closed = { ...joinBase.campaign, endsAt: "2026-12-01T00:00:00Z" };
    expect(evaluateJoin({ ...joinBase, campaign: closed, membership: { status: "ACTIVE" } }).outcome).toBe("ALREADY_JOINED");
    expect(evaluateJoin({ ...joinBase, campaign: closed })).toMatchObject({ outcome: "REJECT", code: "CAMPAIGN_NOT_ACTIVE" });
  });
  it("refuses brand and admin accounts", () => {
    expect(evaluateJoin({ ...joinBase, isCreator: false })).toMatchObject({ outcome: "REJECT", code: "PERMISSION_DENIED" });
  });
  it("refuses a removed member", () => {
    expect(evaluateJoin({ ...joinBase, membership: { status: "REMOVED" } })).toMatchObject({ code: "CREATOR_NOT_ELIGIBLE" });
  });
  it("requires the current rule version", () => {
    expect(evaluateJoin({ ...joinBase, acceptedRuleVersionId: "crv_old" })).toMatchObject({ code: "CAMPAIGN_VERSION_CONFLICT" });
  });
  it("requires an accepted application on application campaigns", () => {
    const campaign = { ...joinBase.campaign, visibility: "APPLICATION" };
    expect(evaluateJoin({ ...joinBase, campaign })).toMatchObject({ code: "APPLICATION_REQUIRED" });
    expect(evaluateJoin({ ...joinBase, campaign, application: { status: "PENDING" } })).toMatchObject({
      code: "APPLICATION_REQUIRED",
      message: "Your application is still being reviewed.",
    });
    expect(evaluateJoin({ ...joinBase, campaign, application: { status: "ACCEPTED" } })).toEqual({ outcome: "CREATE" });
  });
  it("never lets anyone join a private campaign directly", () => {
    expect(evaluateJoin({ ...joinBase, campaign: { ...joinBase.campaign, visibility: "PRIVATE" } })).toMatchObject({
      code: "CREATOR_NOT_ELIGIBLE",
    });
  });
});

describe("apply is idempotent", () => {
  const applyBase = { campaign: { ...open, visibility: "APPLICATION" }, isCreator: true, membership: null, application: null, now };
  it("creates, then returns the same pending application on repeat", () => {
    expect(evaluateApply(applyBase)).toEqual({ outcome: "CREATE" });
    expect(evaluateApply({ ...applyBase, application: { status: "PENDING" } })).toEqual({ outcome: "EXISTING" });
    expect(evaluateApply({ ...applyBase, application: { status: "ACCEPTED" } })).toEqual({ outcome: "EXISTING" });
  });
  it("reopens a withdrawn application and refuses a declined one", () => {
    expect(evaluateApply({ ...applyBase, application: { status: "WITHDRAWN" } })).toEqual({ outcome: "REOPEN" });
    expect(evaluateApply({ ...applyBase, application: { status: "DECLINED" } })).toMatchObject({ code: "CREATOR_NOT_ELIGIBLE" });
  });
  it("refuses campaigns that do not take applications", () => {
    expect(evaluateApply({ ...applyBase, campaign: open })).toMatchObject({ code: "VALIDATION_FAILED" });
  });
});

describe("one CTA everywhere", () => {
  const creator = { isCreator: true };
  const cta = (input: Partial<Parameters<typeof resolveParticipation>[0]>) =>
    resolveParticipation({ campaign: open, viewer: creator, membership: null, application: null, now, ...input }).cta.label;

  it("maps every participation state to its label", () => {
    expect(cta({})).toBe("Join");
    expect(cta({ campaign: { ...open, visibility: "APPLICATION" } })).toBe("Apply");
    expect(cta({ campaign: { ...open, visibility: "APPLICATION" }, application: { status: "PENDING" } })).toBe("Application pending");
    expect(cta({ membership: { status: "ACTIVE" } })).toBe("Submit content");
    expect(cta({ membership: { status: "ACTIVE" }, campaign: { ...open, requiresDraftReview: true } })).toBe("Submit draft");
    expect(cta({ campaign: { ...open, endsAt: "2026-12-01T00:00:00Z" } })).toBe("Campaign closed");
    expect(cta({ membership: { status: "ACTIVE" }, campaign: { ...open, status: "COMPLETED" } })).toBe("Campaign closed");
  });
  it("shows the campaign's own action to signed-out visitors", () => {
    expect(cta({ viewer: null })).toBe("Join");
    expect(cta({ viewer: null, campaign: { ...open, visibility: "APPLICATION" } })).toBe("Apply");
  });

  it("points joined creators at the right next step", () => {
    const participation = resolveParticipation({
      campaign: { ...open, requiresDraftReview: true },
      viewer: creator,
      membership: { status: "ACTIVE" },
      application: null,
      now,
    });
    const next = (drafts: Record<string, number>) =>
      campaignNextAction({ participation, slug: "glow", requiresDraftReview: true, drafts }).label;
    expect(next({})).toBe("Submit draft");
    expect(next({ PENDING: 1 })).toBe("Draft in review");
    expect(next({ NEEDS_CHANGES: 1, PENDING: 1 })).toBe("Upload a revision");
    expect(next({ APPROVED: 1, NEEDS_CHANGES: 1 })).toBe("Add live post link");
  });
});

describe("qualification progress", () => {
  it("is a floored percentage capped at 100", () => {
    expect(qualificationPercent(null, 1000)).toBe(0);
    expect(qualificationPercent(999n, 1000)).toBe(99);
    expect(qualificationPercent(5000n, 1000)).toBe(100);
    expect(qualificationPercent(1, 0)).toBe(100);
  });
});
