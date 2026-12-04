export const ROLE_PERMISSIONS: Record<string, readonly string[]> = {
  CREATOR: [
    "profile:read:self",
    "profile:write:self",
    "creator:self",
    "campaign:read",
    "campaign:join",
    "submission:create",
    "submission:read",
    "wallet:self",
    "social:read",
    "social:connect",
  ],
  BRAND_OWNER: [
    "profile:read:self",
    "profile:write:self",
    "campaign:create",
    "campaign:read",
    "campaign:update",
    "campaign:delete",
    "campaign:join",
    "application:decide",
    "submission:read",
    "submission:review",
    "analytics:read",
    "export:create",
    "finance:read",
    "finance:write",
    "team:invite",
    "team:remove",
  ],
  BRAND_ADMIN: [
    "profile:read:self",
    "profile:write:self",
    "campaign:create",
    "campaign:read",
    "campaign:update",
    "campaign:delete",
    "application:decide",
    "submission:read",
    "submission:review",
    "analytics:read",
    "export:create",
    "finance:read",
    "finance:write",
    "team:invite",
    "team:remove",
  ],
  BRAND_MODERATOR: [
    "profile:read:self",
    "profile:write:self",
    "campaign:read",
    "application:decide",
    "submission:read",
    "submission:review",
    "analytics:read",
  ],
  BRAND_ANALYST: [
    "profile:read:self",
    "profile:write:self",
    "campaign:read",
    "submission:read",
    "analytics:read",
    "export:create",
  ],
  BRAND_MEMBER: ["profile:read:self", "profile:write:self", "campaign:read", "submission:read"],
  AGENCY_OWNER: [
    "profile:read:self",
    "profile:write:self",
    "campaign:create",
    "campaign:read",
    "campaign:update",
    "application:decide",
    "submission:read",
    "submission:review",
    "analytics:read",
    "export:create",
    "finance:read",
    "team:invite",
    "team:remove",
  ],
  AGENCY_MANAGER: [
    "profile:read:self",
    "profile:write:self",
    "campaign:read",
    "campaign:update",
    "application:decide",
    "submission:read",
    "submission:review",
    "analytics:read",
  ],
  SUPPORT_AGENT: [
    "profile:read:self",
    "campaign:read",
    "submission:read",
    "audit:read",
    "users:view",
    "brands:view",
    "campaigns:view",
    "submissions:view",
    "reports:view",
    "audit:view",
    "verification:view",
  ],
  CAMPAIGN_MANAGER: [
    "profile:read:self",
    "campaign:read",
    "submission:read",
    "brands:view",
    "campaigns:view",
    "campaigns:edit",
    "campaigns:approve",
    "campaigns:reject",
    "campaigns:manage",
    "submissions:view",
    "analytics:view",
  ],
  CONTENT_REVIEWER: [
    "profile:read:self",
    "campaign:read",
    "submission:read",
    "campaigns:view",
    "submissions:view",
    "submissions:approve",
    "submissions:reject",
    "reviews:view",
    "reviews:approve",
    "reviews:reject",
    "verification:view",
    "verification:edit",
  ],
  ANALYTICS_VIEWER: [
    "profile:read:self",
    "campaign:read",
    "campaigns:view",
    "analytics:view",
    "reports:view",
  ],
  FINANCE_ADMIN: [
    "profile:read:self",
    "campaign:read",
    "finance:read",
    "finance:write",
    "refund:approve",
    "withdrawal:approve",
    "payout:release",
    "ledger:read",
    "ledger:adjust",
    "analytics:read",
    "audit:read",
    "campaigns:view",
    "finance:view",
    "finance:export",
    "finance:manage",
    "payouts:view",
    "payouts:approve",
    "payouts:reject",
    "reports:view",
    "reports:export",
    "analytics:view",
    "audit:view",
  ],
  RISK_REVIEWER: [
    "profile:read:self",
    "campaign:read",
    "submission:read",
    "fraud:read",
    "fraud:decide",
    "kyc:read",
    "kyc:decide",
    "audit:read",
    "users:view",
    "campaigns:view",
    "submissions:view",
    "audit:view",
    "verification:view",
    "verification:edit",
    "verification:manage",
  ],
  PLATFORM_ADMIN: [
    "profile:read:self",
    "campaign:read",
    "campaign:update",
    "campaign:delete",
    "campaign:approve",
    "submission:read",
    "submission:review",
    "submission:override",
    "analytics:read",
    "finance:read",
    "payout:release",
    "ledger:read",
    "fraud:read",
    "fraud:decide",
    "kyc:read",
    "kyc:decide",
    "user:suspend",
    "settings:write",
    "flag:write",
    "audit:read",
    "job:retry",
    "users:view",
    "users:edit",
    "users:manage",
    "brands:view",
    "brands:edit",
    "brands:manage",
    "campaigns:view",
    "campaigns:edit",
    "campaigns:approve",
    "campaigns:reject",
    "campaigns:manage",
    "submissions:view",
    "submissions:approve",
    "submissions:reject",
    "reviews:view",
    "reviews:approve",
    "reviews:reject",
    "finance:view",
    "payouts:view",
    "payouts:approve",
    "payouts:manage",
    "reports:view",
    "reports:export",
    "analytics:view",
    "analytics:export",
    "team:view",
    "team:create",
    "team:edit",
    "settings:view",
    "settings:edit",
    "audit:view",
    "verification:view",
    "verification:edit",
    "verification:manage",
    "verification:approve",
  ],
  SUPER_ADMIN: ["*"],
};

export const PLATFORM_ROLES = new Set([
  "CAMPAIGN_MANAGER",
  "CONTENT_REVIEWER",
  "ANALYTICS_VIEWER",
  "SUPPORT_AGENT",
  "FINANCE_ADMIN",
  "RISK_REVIEWER",
  "PLATFORM_ADMIN",
  "SUPER_ADMIN",
]);

export function permissionsForRoles(roles: readonly string[]): Set<string> {
  const result = new Set<string>();
  for (const role of roles) {
    const permissions = ROLE_PERMISSIONS[role] ?? [];
    for (const permission of permissions) result.add(permission);
  }
  return result;
}

export function hasPermission(roles: readonly string[], permission: string): boolean {
  const permissions = permissionsForRoles(roles);
  return permissions.has("*") || permissions.has(permission);
}

export function isAdminRole(role: string): boolean {
  return PLATFORM_ROLES.has(role);
}

/* ------------------------------------------------------------------ */
/* Admin console permission catalogue                                  */
/* ------------------------------------------------------------------ */

export const CONSOLE_ACTIONS = ["view", "create", "edit", "approve", "reject", "manage", "delete", "export"] as const;
export type ConsoleAction = (typeof CONSOLE_ACTIONS)[number];

export interface ConsoleArea {
  key: string;
  label: string;
  description: string;
  /** Only the actions that mean something for this area. */
  actions: Partial<Record<ConsoleAction, string>>;
}

/**
 * The permission matrix shown in the role builder. Each cell is one permission key
 * `area:action`; the text explains what the cell allows.
 */
export const CONSOLE_AREAS: readonly ConsoleArea[] = [
  {
    key: "users",
    label: "Users",
    description: "Creator accounts",
    actions: { view: "See accounts", edit: "Edit profiles", manage: "Suspend and restore", export: "Export lists" },
  },
  {
    key: "brands",
    label: "Brands",
    description: "Brand workspaces",
    actions: { view: "See workspaces", edit: "Edit details", manage: "Suspend and restore" },
  },
  {
    key: "campaigns",
    label: "Campaigns",
    description: "Catalog and moderation",
    actions: {
      view: "See all campaigns",
      edit: "Edit visibility",
      approve: "Approve for funding",
      reject: "Reject with a reason",
      manage: "Pause, resume, feature",
      delete: "Archive",
    },
  },
  {
    key: "submissions",
    label: "Submissions",
    description: "Verification queue",
    actions: { view: "See submissions", approve: "Record verification", reject: "Fail verification", manage: "Invalidate" },
  },
  {
    key: "verification",
    label: "Verification",
    description: "Checks, risk and holds",
    actions: { view: "See checks and risk", edit: "Hold, note, recheck, record metrics", manage: "Investigate: history and evidence", approve: "Override a decision" },
  },
  {
    key: "reviews",
    label: "Reviews",
    description: "Brand review decisions",
    actions: { view: "See review history", approve: "Approve on behalf", reject: "Reject on behalf" },
  },
  {
    key: "finance",
    label: "Financial records",
    description: "Ledger and journals",
    actions: { view: "Read the ledger", manage: "Post adjustments", export: "Export journals" },
  },
  {
    key: "payouts",
    label: "Payouts",
    description: "Settlement and release",
    actions: { view: "See payout rounds", approve: "Release as second operator", reject: "Hold a payout", manage: "Run settlement" },
  },
  {
    key: "reports",
    label: "Reports",
    description: "Inquiries and reports",
    actions: { view: "Read reports", export: "Export reports" },
  },
  {
    key: "analytics",
    label: "Analytics",
    description: "Platform metrics",
    actions: { view: "See analytics", export: "Export data" },
  },
  {
    key: "team",
    label: "Team",
    description: "Employees and roles",
    actions: { view: "See the team", create: "Invite people", edit: "Change roles", delete: "Remove access", manage: "Create and edit roles" },
  },
  {
    key: "settings",
    label: "Platform settings",
    description: "Fees, flags, content",
    actions: { view: "See settings", edit: "Change settings" },
  },
  {
    key: "audit",
    label: "Audit logs",
    description: "Immutable history",
    actions: { view: "Read the audit trail", export: "Export the audit trail" },
  },
];

export const CONSOLE_PERMISSION_KEYS: ReadonlySet<string> = new Set(
  CONSOLE_AREAS.flatMap((area) => Object.keys(area.actions).map((action) => `${area.key}:${action}`)),
);

/**
 * What a console permission additionally unlocks in the older, route-level vocabulary.
 * A custom role only ever stores console keys; this is how it reaches the existing guards.
 */
const CONSOLE_GRANTS: Record<string, readonly string[]> = {
  "users:manage": ["user:suspend"],
  "campaigns:view": ["campaign:read"],
  "campaigns:edit": ["campaign:update"],
  "campaigns:approve": ["campaign:approve"],
  "campaigns:delete": ["campaign:delete"],
  "submissions:view": ["submission:read"],
  "submissions:approve": ["submission:override"],
  "reviews:approve": ["submission:review"],
  "reviews:reject": ["submission:review"],
  "finance:view": ["finance:read", "ledger:read"],
  "finance:manage": ["ledger:adjust"],
  "payouts:approve": ["payout:release", "withdrawal:approve"],
  "analytics:view": ["analytics:read"],
  "settings:edit": ["settings:write", "flag:write"],
  "audit:view": ["audit:read"],
};

/** Expands stored console keys into the full effective permission set. Unknown keys are dropped. */
export function expandConsolePermissions(keys: Iterable<string>): Set<string> {
  const result = new Set<string>(["profile:read:self"]);
  for (const key of keys) {
    if (!CONSOLE_PERMISSION_KEYS.has(key)) continue;
    result.add(key);
    for (const granted of CONSOLE_GRANTS[key] ?? []) result.add(granted);
  }
  return result;
}

export function permissionSetAllows(permissions: Iterable<string>, permission: string): boolean {
  const set = permissions instanceof Set ? (permissions as Set<string>) : new Set(permissions);
  return set.has("*") || set.has(permission);
}

/**
 * Privilege-escalation guard: an operator may only hand out permissions they hold themselves.
 * Returns the keys the actor is missing; an empty list means the grant is allowed.
 */
export function ungrantablePermissions(actorPermissions: Iterable<string>, requested: Iterable<string>): string[] {
  const actor = actorPermissions instanceof Set ? (actorPermissions as Set<string>) : new Set(actorPermissions);
  if (actor.has("*")) return [];
  const missing: string[] = [];
  for (const key of requested) if (!actor.has(key)) missing.push(key);
  return missing;
}

/** Display names for the built-in platform roles. */
export const SYSTEM_ROLE_LABELS: Record<string, { name: string; description: string }> = {
  SUPER_ADMIN: { name: "Super Admin", description: "Everything, including team and roles." },
  PLATFORM_ADMIN: { name: "Platform Manager", description: "Runs the platform day to day." },
  CAMPAIGN_MANAGER: { name: "Campaign Manager", description: "Approves and moderates campaigns." },
  FINANCE_ADMIN: { name: "Finance Manager", description: "Ledger, settlement and payout release." },
  CONTENT_REVIEWER: { name: "Content Reviewer", description: "Verifies and reviews submissions." },
  SUPPORT_AGENT: { name: "Customer Support", description: "Read-only access to help people." },
  ANALYTICS_VIEWER: { name: "Analytics Viewer", description: "Reports and analytics only." },
  RISK_REVIEWER: { name: "Risk Reviewer", description: "Fraud and KYC decisions." },
};
