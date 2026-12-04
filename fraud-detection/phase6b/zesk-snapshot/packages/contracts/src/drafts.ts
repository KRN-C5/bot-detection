/**
 * Pre-publication draft review. A creator uploads a draft, the brand approves,
 * asks for changes or rejects it, and once approved the creator adds the live
 * post link, which becomes a normal submission.
 *
 *   PENDING ──approve──▶ APPROVED ──post──▶ POSTED
 *      │  └──request changes──▶ NEEDS_CHANGES ──revise──▶ PENDING
 *      └──reject──▶ REJECTED
 */
export const DRAFT_STATUSES = ["NEEDS_CHANGES", "PENDING", "APPROVED", "POSTED", "REJECTED"] as const;
export type DraftStatus = (typeof DRAFT_STATUSES)[number];

export type DraftAction = "REVISE" | "APPROVE" | "REQUEST_CHANGES" | "REJECT" | "POST";
export type DraftActor = "CREATOR" | "BRAND";

interface TransitionRule {
  from: DraftStatus;
  to: DraftStatus;
  actor: DraftActor;
}

export const DRAFT_TRANSITIONS: Record<DraftAction, TransitionRule> = {
  REVISE: { from: "NEEDS_CHANGES", to: "PENDING", actor: "CREATOR" },
  APPROVE: { from: "PENDING", to: "APPROVED", actor: "BRAND" },
  REQUEST_CHANGES: { from: "PENDING", to: "NEEDS_CHANGES", actor: "BRAND" },
  REJECT: { from: "PENDING", to: "REJECTED", actor: "BRAND" },
  POST: { from: "APPROVED", to: "POSTED", actor: "CREATOR" },
};

export type DraftTransition =
  | { ok: true; to: DraftStatus }
  | { ok: false; reason: "WRONG_ACTOR" | "INVALID_STATE"; message: string };

const ACTION_COPY: Record<DraftAction, string> = {
  REVISE: "Only a draft that needs changes can take a revision.",
  APPROVE: "Only a draft waiting for review can be approved.",
  REQUEST_CHANGES: "Only a draft waiting for review can be sent back for changes.",
  REJECT: "Only a draft waiting for review can be rejected.",
  POST: "Add the live post link after the brand approves the draft.",
};

export function nextDraftStatus(from: string, action: DraftAction, actor: DraftActor): DraftTransition {
  const rule = DRAFT_TRANSITIONS[action];
  if (rule.actor !== actor) {
    return {
      ok: false,
      reason: "WRONG_ACTOR",
      message: actor === "CREATOR" ? "Only the brand can review drafts." : "Only the creator can change their draft.",
    };
  }
  if (rule.from !== from) return { ok: false, reason: "INVALID_STATE", message: ACTION_COPY[action] };
  return { ok: true, to: rule.to };
}

/** The one next step for a creator looking at a draft in this state. */
export function draftNextStep(status: string): { label: string; action: "REVISE" | "POST" | null } {
  switch (status) {
    case "NEEDS_CHANGES":
      return { label: "Upload a revision", action: "REVISE" };
    case "PENDING":
      return { label: "Waiting for the brand to review", action: null };
    case "APPROVED":
      return { label: "Publish it, then add the live post link", action: "POST" };
    case "POSTED":
      return { label: "Live post submitted for verification", action: null };
    case "REJECTED":
      return { label: "Closed. Start a new draft if the campaign is still open", action: null };
    default:
      return { label: "", action: null };
  }
}
