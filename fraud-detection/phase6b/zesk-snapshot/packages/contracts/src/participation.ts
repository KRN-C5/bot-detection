/**
 * Creator participation rules shared by the API (enforcement) and the web app
 * (which CTA to show). One function decides the state so Discover, the campaign
 * page, Overview and My campaigns can never disagree.
 */
import type { ErrorCode } from "./errors";

export type CampaignClosedReason = "NOT_ACTIVE" | "NOT_STARTED" | "ENDED" | "BUDGET_EXHAUSTED";

export interface ParticipationCampaign {
  status: string;
  visibility: string;
  startsAt?: string | Date | null;
  endsAt?: string | Date | null;
  /** Reward budget minus allocated and reserved, in paise. Omit when unknown. */
  remainingMinor?: string | bigint | null;
  requiresDraftReview?: boolean;
}

export interface ParticipationRecord {
  status: string;
}

function toTime(value: string | Date | null | undefined): number | null {
  if (!value) return null;
  const time = typeof value === "string" ? Date.parse(value) : value.getTime();
  return Number.isNaN(time) ? null : time;
}

function toBigInt(value: string | bigint | null | undefined): bigint | null {
  if (value === null || value === undefined) return null;
  try {
    return typeof value === "bigint" ? value : BigInt(value);
  } catch {
    return null;
  }
}

/** Why a campaign does not accept new participants or content, or null when it does. */
export function campaignClosedReason(
  campaign: ParticipationCampaign,
  now: Date = new Date(),
): CampaignClosedReason | null {
  if (campaign.status !== "ACTIVE") return "NOT_ACTIVE";
  const start = toTime(campaign.startsAt);
  if (start !== null && start > now.getTime()) return "NOT_STARTED";
  const end = toTime(campaign.endsAt);
  if (end !== null && end <= now.getTime()) return "ENDED";
  const remaining = toBigInt(campaign.remainingMinor);
  if (remaining !== null && remaining <= 0n) return "BUDGET_EXHAUSTED";
  return null;
}

export const CLOSED_REASON_COPY: Record<CampaignClosedReason, string> = {
  NOT_ACTIVE: "This campaign is not open.",
  NOT_STARTED: "This campaign has not started yet.",
  ENDED: "This campaign has closed.",
  BUDGET_EXHAUSTED: "This campaign's reward budget is fully used.",
};

export type ParticipationState =
  | "SIGNED_OUT"
  | "NOT_CREATOR"
  | "CLOSED"
  | "CAN_JOIN"
  | "CAN_APPLY"
  | "APPLICATION_PENDING"
  | "APPLICATION_DECLINED"
  | "JOINED";

export type CtaKind =
  | "SIGN_IN"
  | "JOIN"
  | "APPLY"
  | "APPLICATION_PENDING"
  | "APPLICATION_DECLINED"
  | "SUBMIT_CONTENT"
  | "SUBMIT_DRAFT"
  | "CLOSED"
  | "VIEW";

export interface ParticipationCta {
  kind: CtaKind;
  label: string;
  /** False when the CTA describes a state rather than an action the viewer can take. */
  actionable: boolean;
}

export interface Participation {
  state: ParticipationState;
  closedReason: CampaignClosedReason | null;
  cta: ParticipationCta;
}

export interface ParticipationInput {
  campaign: ParticipationCampaign;
  /** null when signed out. */
  viewer: { isCreator: boolean } | null;
  membership: ParticipationRecord | null;
  application: ParticipationRecord | null;
  now?: Date;
}

const CTA: Record<CtaKind, ParticipationCta> = {
  SIGN_IN: { kind: "SIGN_IN", label: "Sign in to join", actionable: true },
  JOIN: { kind: "JOIN", label: "Join", actionable: true },
  APPLY: { kind: "APPLY", label: "Apply", actionable: true },
  APPLICATION_PENDING: { kind: "APPLICATION_PENDING", label: "Application pending", actionable: false },
  APPLICATION_DECLINED: { kind: "APPLICATION_DECLINED", label: "Application declined", actionable: false },
  SUBMIT_CONTENT: { kind: "SUBMIT_CONTENT", label: "Submit content", actionable: true },
  SUBMIT_DRAFT: { kind: "SUBMIT_DRAFT", label: "Submit draft", actionable: true },
  CLOSED: { kind: "CLOSED", label: "Campaign closed", actionable: false },
  VIEW: { kind: "VIEW", label: "View campaign", actionable: true },
};

/**
 * The single source of truth for "what can this viewer do with this campaign".
 * Membership wins over closure: a member of a closed campaign still sees their
 * state, they just cannot submit.
 */
export function resolveParticipation(input: ParticipationInput): Participation {
  const { campaign, viewer, membership, application } = input;
  const closedReason = campaignClosedReason(campaign, input.now);
  const closed = closedReason !== null;

  if (viewer && viewer.isCreator && membership && membership.status === "ACTIVE") {
    if (closed) return { state: "JOINED", closedReason, cta: CTA.CLOSED };
    return {
      state: "JOINED",
      closedReason,
      cta: campaign.requiresDraftReview ? CTA.SUBMIT_DRAFT : CTA.SUBMIT_CONTENT,
    };
  }

  if (closed) return { state: "CLOSED", closedReason, cta: CTA.CLOSED };
  if (!viewer) {
    // Signed-out visitors see the action the campaign offers; the page asks them to sign in.
    return {
      state: "SIGNED_OUT",
      closedReason,
      cta: campaign.visibility === "APPLICATION" ? CTA.APPLY : CTA.JOIN,
    };
  }
  if (!viewer.isCreator) return { state: "NOT_CREATOR", closedReason, cta: CTA.VIEW };

  if (campaign.visibility === "APPLICATION") {
    if (application?.status === "ACCEPTED") return { state: "CAN_JOIN", closedReason, cta: CTA.JOIN };
    if (application?.status === "PENDING") {
      return { state: "APPLICATION_PENDING", closedReason, cta: CTA.APPLICATION_PENDING };
    }
    if (application?.status === "DECLINED") {
      return { state: "APPLICATION_DECLINED", closedReason, cta: CTA.APPLICATION_DECLINED };
    }
    return { state: "CAN_APPLY", closedReason, cta: CTA.APPLY };
  }
  return { state: "CAN_JOIN", closedReason, cta: CTA.JOIN };
}

/* ------------------------------------------------------------ enforcement */

export type Decision<T extends string> =
  | { outcome: T }
  | { outcome: "REJECT"; code: ErrorCode; message: string };

export interface JoinInput {
  campaign: ParticipationCampaign & { activeRuleVersionId: string | null };
  acceptedRuleVersionId: string;
  isCreator: boolean;
  membership: ParticipationRecord | null;
  application: ParticipationRecord | null;
  now?: Date;
}

/**
 * Join is idempotent: an existing membership is returned as-is, whatever the
 * campaign's current state, so a retried request never fails after it succeeded.
 */
export function evaluateJoin(input: JoinInput): Decision<"CREATE" | "ALREADY_JOINED"> {
  if (!input.isCreator) {
    return { outcome: "REJECT", code: "PERMISSION_DENIED", message: "Only creator accounts can join campaigns." };
  }
  if (input.membership) {
    if (input.membership.status !== "ACTIVE") {
      return { outcome: "REJECT", code: "CREATOR_NOT_ELIGIBLE", message: "Your membership in this campaign was removed." };
    }
    return { outcome: "ALREADY_JOINED" };
  }
  const closed = campaignClosedReason(input.campaign, input.now);
  if (closed) return { outcome: "REJECT", code: "CAMPAIGN_NOT_ACTIVE", message: CLOSED_REASON_COPY[closed] };
  if (!input.campaign.activeRuleVersionId || input.campaign.activeRuleVersionId !== input.acceptedRuleVersionId) {
    return {
      outcome: "REJECT",
      code: "CAMPAIGN_VERSION_CONFLICT",
      message: "The campaign rules changed. Reload and accept the new terms.",
    };
  }
  if (input.campaign.visibility === "PRIVATE") {
    return { outcome: "REJECT", code: "CREATOR_NOT_ELIGIBLE", message: "This campaign is invite only." };
  }
  if (input.campaign.visibility === "APPLICATION" && input.application?.status !== "ACCEPTED") {
    return {
      outcome: "REJECT",
      code: "APPLICATION_REQUIRED",
      message:
        input.application?.status === "PENDING"
          ? "Your application is still being reviewed."
          : "This campaign requires an approved application.",
    };
  }
  return { outcome: "CREATE" };
}

export interface ApplyInput {
  campaign: ParticipationCampaign;
  isCreator: boolean;
  membership: ParticipationRecord | null;
  application: ParticipationRecord | null;
  now?: Date;
}

/** Apply is idempotent: a pending or accepted application is returned unchanged. */
export function evaluateApply(input: ApplyInput): Decision<"CREATE" | "REOPEN" | "EXISTING"> {
  if (!input.isCreator) {
    return { outcome: "REJECT", code: "PERMISSION_DENIED", message: "Only creator accounts can apply to campaigns." };
  }
  if (input.campaign.visibility !== "APPLICATION") {
    return { outcome: "REJECT", code: "VALIDATION_FAILED", message: "This campaign does not take applications. Join it directly." };
  }
  if (input.membership) return { outcome: "EXISTING" };
  const status = input.application?.status;
  if (status === "PENDING" || status === "ACCEPTED") return { outcome: "EXISTING" };
  if (status === "DECLINED") {
    return { outcome: "REJECT", code: "CREATOR_NOT_ELIGIBLE", message: "The brand declined your application for this campaign." };
  }
  const closed = campaignClosedReason(input.campaign, input.now);
  if (closed) return { outcome: "REJECT", code: "CAMPAIGN_NOT_ACTIVE", message: CLOSED_REASON_COPY[closed] };
  return { outcome: status === "WITHDRAWN" || status === "EXPIRED" ? "REOPEN" : "CREATE" };
}

/** Share of the minimum qualifying views reached, 0 to 100. */
export function qualificationPercent(views: bigint | number | null, minimum: number): number {
  if (views === null) return 0;
  const value = typeof views === "bigint" ? Number(views) : views;
  if (minimum <= 0) return value > 0 ? 100 : 0;
  return Math.max(0, Math.min(100, Math.floor((value / minimum) * 100)));
}

export interface NextActionInput {
  participation: Participation;
  slug: string;
  requiresDraftReview: boolean;
  /** Count of the creator's drafts for this campaign, keyed by draft status. */
  drafts: Partial<Record<string, number>>;
}

export interface NextAction {
  label: string;
  href: string | null;
  tone: "action" | "waiting" | "done";
}

/** The single next step a creator should take for a campaign they are part of. */
export function campaignNextAction(input: NextActionInput): NextAction {
  const { participation, slug, drafts } = input;
  const campaignHref = `/campaigns/${slug}`;
  const count = (record: Partial<Record<string, number>>, key: string) => record[key] ?? 0;

  if (participation.state === "APPLICATION_PENDING") {
    return { label: "Application pending", href: null, tone: "waiting" };
  }
  if (participation.state === "APPLICATION_DECLINED") {
    return { label: "Application declined", href: null, tone: "done" };
  }
  if (participation.state === "CAN_JOIN") return { label: "Join", href: `${campaignHref}#join-panel`, tone: "action" };
  if (participation.state === "CAN_APPLY") return { label: "Apply", href: `${campaignHref}#join-panel`, tone: "action" };
  if (participation.state !== "JOINED") return { label: "View campaign", href: campaignHref, tone: "done" };
  if (participation.closedReason) return { label: "Campaign closed", href: campaignHref, tone: "done" };

  if (input.requiresDraftReview) {
    if (count(drafts, "APPROVED") > 0) {
      return { label: "Add live post link", href: "/app/drafts?status=APPROVED", tone: "action" };
    }
    if (count(drafts, "NEEDS_CHANGES") > 0) {
      return { label: "Upload a revision", href: "/app/drafts?status=NEEDS_CHANGES", tone: "action" };
    }
    if (count(drafts, "PENDING") > 0) {
      return { label: "Draft in review", href: "/app/drafts?status=PENDING", tone: "waiting" };
    }
    return { label: "Submit draft", href: `/app/drafts?new=${encodeURIComponent(slug)}`, tone: "action" };
  }

  // Clips already in review do not block another post: creators can submit several.
  return { label: "Submit content", href: `${campaignHref}#join-panel`, tone: "action" };
}
