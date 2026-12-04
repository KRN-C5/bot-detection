import { randomUUID } from "node:crypto";

export const ID_PREFIXES = {
  user: "usr",
  profile: "prf",
  session: "ses",
  authIdentity: "aid",
  authChallenge: "ach",
  refreshToken: "rft",
  organization: "org",
  member: "mem",
  brand: "brd",
  campaign: "cmp",
  ruleVersion: "crv",
  campaignMember: "cmm",
  application: "app",
  submission: "sub",
  review: "rev",
  snapshot: "snp",
  ledgerAccount: "lac",
  ledgerTransaction: "ltx",
  ledgerEntry: "len",
  rewardCalculation: "rcl",
  rewardAllocation: "ral",
  payoutRound: "prd",
  earning: "ern",
  paymentOrder: "pay",
  paymentQuote: "quo",
  withdrawal: "wdr",
  payoutAccount: "pac",
  fraudCase: "frd",
  notification: "ntf",
  auditLog: "aud",
  outboxEvent: "obx",
  webhookEvent: "whe",
  socialAccount: "soc",
  analyticsReport: "yar",
  analyticsJob: "asj",
  asset: "ast",
  ticket: "tkt",
  inquiry: "inq",
  draft: "drf",
  draftRevision: "drv",
  draftReview: "drw",
  role: "rol",
  invitation: "inv",
  trending: "trd",
  userRole: "uro",
  riskAssessment: "rsk",
  note: "nte",
  syncJob: "syn",
} as const;

export type IdKind = keyof typeof ID_PREFIXES;

/** Sortable, prefixed identifier. Not a UUID, not guessable, no meaning. */
export function newId(kind: IdKind): string {
  return `${ID_PREFIXES[kind]}_${randomUUID().replaceAll("-", "")}`;
}

/** Validate that an identifier carries the expected prefix. */
export function isIdOfKind(value: string, kind: IdKind): boolean {
  return value.startsWith(`${ID_PREFIXES[kind]}_`) && value.length > ID_PREFIXES[kind].length + 10;
}

export function slugify(input: string): string {
  return input
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^\w\s-]/g, "")
    .trim()
    .replace(/[\s_]+/g, "-")
    .replace(/-+/g, "-")
    .slice(0, 80)
    .replace(/^-|-$/g, "");
}

/** Mask an account number or UPI ID for display. */
export function maskAccount(value: string): string {
  const trimmed = value.trim();
  if (trimmed.length <= 4) return "****";
  return `****${trimmed.slice(-4)}`;
}

/** Mask an email for logs and generic responses. */
export function maskEmail(email: string): string {
  const [local, domain] = email.split("@");
  if (!local || !domain) return "***";
  const visible = local.slice(0, 1);
  return `${visible}***@${domain}`;
}
