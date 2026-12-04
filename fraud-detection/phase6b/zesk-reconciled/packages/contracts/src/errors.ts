export const ERROR_CODES = {
  AUTH_REQUIRED: 401,
  INVALID_CREDENTIALS: 401,
  PERMISSION_DENIED: 403,
  NOT_FOUND: 404,
  ACCOUNT_SUSPENDED: 403,
  ORGANIZATION_ACCESS_DENIED: 403,
  EMAIL_NOT_VERIFIED: 403,
  CSRF_INVALID: 403,
  CAMPAIGN_NOT_ACTIVE: 409,
  CAMPAIGN_NOT_FUNDED: 409,
  CAMPAIGN_BUDGET_EXHAUSTED: 422,
  CAMPAIGN_VERSION_CONFLICT: 409,
  INVALID_CAMPAIGN_TRANSITION: 409,
  ALREADY_JOINED: 409,
  APPLICATION_REQUIRED: 403,
  CREATOR_NOT_ELIGIBLE: 403,
  UNSUPPORTED_PLATFORM: 422,
  INVALID_CONTENT_URL: 422,
  SOCIAL_ACCOUNT_NOT_CONNECTED: 422,
  SOCIAL_OWNERSHIP_MISMATCH: 422,
  SOCIAL_METRICS_UNAVAILABLE: 503,
  SUBMISSION_WINDOW_EXPIRED: 422,
  DUPLICATE_SUBMISSION: 409,
  INVALID_SUBMISSION_TRANSITION: 409,
  REJECTION_REASON_REQUIRED: 422,
  INVALID_DRAFT_TRANSITION: 409,
  DRAFT_REVIEW_REQUIRED: 422,
  INSUFFICIENT_AVAILABLE_BALANCE: 422,
  KYC_REQUIRED: 403,
  PAYOUT_ACCOUNT_UNVERIFIED: 403,
  PAYOUT_ON_HOLD: 409,
  MAKER_CHECKER_REQUIRED: 403,
  WITHDRAWAL_ALREADY_PROCESSED: 409,
  PAYMENT_AMOUNT_MISMATCH: 422,
  INVALID_WEBHOOK_SIGNATURE: 401,
  IDEMPOTENCY_CONFLICT: 409,
  PROVIDER_UNAVAILABLE: 503,
  LIVE_PAYMENTS_DISABLED: 403,
  VALIDATION_FAILED: 400,
  RATE_LIMITED: 429,
  INTERNAL_ERROR: 500,
} as const;

export type ErrorCode = keyof typeof ERROR_CODES;

export class DomainError extends Error {
  readonly code: ErrorCode;
  readonly status: number;
  readonly details?: unknown;

  constructor(code: ErrorCode, message: string, details?: unknown) {
    super(message);
    this.name = "DomainError";
    this.code = code;
    this.status = ERROR_CODES[code];
    this.details = details;
  }
}

export interface ApiSuccess<T> {
  success: true;
  data: T;
  meta: { requestId: string; timestamp: string };
}

export interface ApiFailure {
  success: false;
  error: {
    code: ErrorCode;
    message: string;
    details?: unknown;
    requestId: string;
  };
}

export interface PublicCampaign {
  id: string;
  slug: string;
  title: string;
  description: string;
  contentType: string;
  rewardModel: string;
  visibility: string;
  status: string;
  currency: string;
  rewardBudgetMinor: string;
  allocatedMinor: string;
  reservedMinor: string;
  startsAt: string | null;
  endsAt: string | null;
  brand: { id: string; name: string; logoUrl: string | null };
  platforms: string[];
  rateLabel: string;
  rules: {
    ratePerThousandMinor: string;
    perSubmissionCapMinor: string | null;
    minimumEligibleViews: number;
    trackingPeriodDays: number;
    requiredHashtags: string[];
    requiredMentions: string[];
  } | null;
  ruleVersionId: string | null;
  creatorCount: number;
  capacityPercent: number;
  isDemo: boolean;
  version: number;
  /** Creator specialties the brand tagged, e.g. "Gaming". */
  specialties?: string[];
  /** Plain-language content requirements beyond hashtags and mentions. */
  contentRequirements?: string[];
  /** True when drafts must be approved before the creator publishes. */
  requiresDraftReview?: boolean;
  publishedAt?: string | null;
  /** Reward budget minus allocated and reserved, in paise. */
  remainingMinor?: string;
  /** Count of verified, approved submissions. */
  approvedSubmissionCount?: number;
  /** Editorial vertical, e.g. "Fashion". */
  category?: string | null;
  coverImageUrl?: string | null;
  featured?: boolean;
}

export interface WalletSummary {
  availableMinor: string;
  pendingMinor: string;
  heldMinor: string;
  processingMinor: string;
  lifetimeMinor: string;
  thisMonthMinor: string;
  nextSettlementAt: string | null;
  currency: string;
}

export interface SessionUser {
  id: string;
  email: string;
  displayName: string;
  avatarUrl: string | null;
  roles: string[];
  activeWorkspace: {
    id: string;
    name: string;
    type: string;
    role: string;
  } | null;
  creatorUsername: string | null;
  isAdmin: boolean;
  permissions: string[];
}
