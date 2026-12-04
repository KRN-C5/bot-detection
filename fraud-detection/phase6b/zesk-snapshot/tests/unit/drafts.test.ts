import { describe, expect, it } from "vitest";
import { DRAFT_STATUSES, draftNextStep, nextDraftStatus, type DraftAction } from "../../packages/contracts/src/drafts";

describe("draft transitions", () => {
  it("follows the review loop", () => {
    expect(nextDraftStatus("PENDING", "REQUEST_CHANGES", "BRAND")).toEqual({ ok: true, to: "NEEDS_CHANGES" });
    expect(nextDraftStatus("NEEDS_CHANGES", "REVISE", "CREATOR")).toEqual({ ok: true, to: "PENDING" });
    expect(nextDraftStatus("PENDING", "APPROVE", "BRAND")).toEqual({ ok: true, to: "APPROVED" });
    expect(nextDraftStatus("APPROVED", "POST", "CREATOR")).toEqual({ ok: true, to: "POSTED" });
    expect(nextDraftStatus("PENDING", "REJECT", "BRAND")).toEqual({ ok: true, to: "REJECTED" });
  });

  it("keeps creators and brands to their own actions", () => {
    expect(nextDraftStatus("PENDING", "APPROVE", "CREATOR")).toMatchObject({ ok: false, reason: "WRONG_ACTOR" });
    expect(nextDraftStatus("APPROVED", "POST", "BRAND")).toMatchObject({ ok: false, reason: "WRONG_ACTOR" });
    expect(nextDraftStatus("NEEDS_CHANGES", "REVISE", "BRAND")).toMatchObject({ ok: false, reason: "WRONG_ACTOR" });
  });

  it("allows exactly one action out of each open state and none out of terminal states", () => {
    const actions: DraftAction[] = ["REVISE", "APPROVE", "REQUEST_CHANGES", "REJECT", "POST"];
    const legal = (status: string) =>
      actions.filter(
        (action) =>
          nextDraftStatus(status, action, "CREATOR").ok || nextDraftStatus(status, action, "BRAND").ok,
      );
    expect(legal("PENDING")).toEqual(["APPROVE", "REQUEST_CHANGES", "REJECT"]);
    expect(legal("NEEDS_CHANGES")).toEqual(["REVISE"]);
    expect(legal("APPROVED")).toEqual(["POST"]);
    expect(legal("POSTED")).toEqual([]);
    expect(legal("REJECTED")).toEqual([]);
  });

  it("cannot post before approval or approve twice", () => {
    expect(nextDraftStatus("PENDING", "POST", "CREATOR")).toMatchObject({ ok: false, reason: "INVALID_STATE" });
    expect(nextDraftStatus("APPROVED", "APPROVE", "BRAND")).toMatchObject({ ok: false, reason: "INVALID_STATE" });
    expect(nextDraftStatus("NEEDS_CHANGES", "POST", "CREATOR")).toMatchObject({ ok: false, reason: "INVALID_STATE" });
  });

  it("gives an approved draft an immediate next action", () => {
    expect(draftNextStep("APPROVED").action).toBe("POST");
    expect(draftNextStep("NEEDS_CHANGES").action).toBe("REVISE");
    for (const status of DRAFT_STATUSES) expect(draftNextStep(status).label.length).toBeGreaterThan(0);
  });
});
