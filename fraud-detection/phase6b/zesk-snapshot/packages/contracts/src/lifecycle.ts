/**
 * Campaign lifecycle. One table, used by the brand routes and the admin console,
 * so a transition is either listed here or impossible.
 */
export type CampaignLifecycleAction = "pause" | "resume" | "close" | "suspend" | "reinstate" | "archive" | "cancel";
export type CampaignLifecycleActor = "owner" | "admin";

interface Transition {
  from: readonly string[];
  to: string;
  actors: readonly CampaignLifecycleActor[];
  /** A written reason is recorded in the audit trail. */
  reasonRequired: boolean;
}

export const CAMPAIGN_TRANSITIONS: Record<CampaignLifecycleAction, Transition> = {
  pause: { from: ["ACTIVE"], to: "PAUSED", actors: ["owner", "admin"], reasonRequired: false },
  resume: { from: ["PAUSED"], to: "ACTIVE", actors: ["owner", "admin"], reasonRequired: false },
  close: { from: ["ACTIVE", "PAUSED"], to: "SUBMISSIONS_CLOSED", actors: ["owner", "admin"], reasonRequired: false },
  suspend: { from: ["ACTIVE", "PAUSED"], to: "SUSPENDED", actors: ["admin"], reasonRequired: true },
  reinstate: { from: ["SUSPENDED"], to: "ACTIVE", actors: ["admin"], reasonRequired: true },
  archive: { from: ["COMPLETED", "REJECTED", "CANCELLED"], to: "ARCHIVED", actors: ["owner", "admin"], reasonRequired: false },
  cancel: { from: ["DRAFT"], to: "CANCELLED", actors: ["owner"], reasonRequired: false },
};

export type LifecycleResult =
  | { ok: true; to: string }
  | { ok: false; reason: "UNKNOWN_ACTION" | "ACTOR_NOT_ALLOWED" | "INVALID_FROM_STATE" | "REASON_REQUIRED" | "ENDED" };

export function nextCampaignStatus(input: {
  from: string;
  action: string;
  actor: CampaignLifecycleActor;
  reason?: string | undefined;
  endsAt?: Date | null;
  now?: Date;
}): LifecycleResult {
  const transition = CAMPAIGN_TRANSITIONS[input.action as CampaignLifecycleAction];
  if (!transition) return { ok: false, reason: "UNKNOWN_ACTION" };
  if (!transition.actors.includes(input.actor)) return { ok: false, reason: "ACTOR_NOT_ALLOWED" };
  if (!transition.from.includes(input.from)) return { ok: false, reason: "INVALID_FROM_STATE" };
  if (transition.reasonRequired && !input.reason?.trim()) return { ok: false, reason: "REASON_REQUIRED" };
  // A campaign past its end date cannot be put back on sale.
  if (transition.to === "ACTIVE" && input.endsAt && input.endsAt.getTime() <= (input.now ?? new Date()).getTime()) {
    return { ok: false, reason: "ENDED" };
  }
  return { ok: true, to: transition.to };
}

/** The actions a given actor could take from a state, for building menus. */
export function availableCampaignActions(from: string, actor: CampaignLifecycleActor): CampaignLifecycleAction[] {
  return (Object.keys(CAMPAIGN_TRANSITIONS) as CampaignLifecycleAction[]).filter((action) => {
    const transition = CAMPAIGN_TRANSITIONS[action];
    return transition.actors.includes(actor) && transition.from.includes(from);
  });
}

/** Statuses in which a creator may join or submit. */
export const JOINABLE_STATUSES: ReadonlySet<string> = new Set(["ACTIVE"]);
