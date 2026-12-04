/**
 * Business defaults. Every value here is a launch default that an admin can
 * override through platform_settings. Nothing in this file is a legal or
 * commercial commitment.
 */

export const CURRENCY = "INR" as const;

export const MONEY = {
  /** ₹5,000 */
  MIN_CAMPAIGN_BUDGET_MINOR: 500_000n,
  /** ₹100 */
  MIN_WITHDRAWAL_MINOR: 10_000n,
  PAISE_PER_RUPEE: 100n,
  VIEWS_PER_CPM: 1_000n,
} as const;

export const FEES = {
  BRAND_PLATFORM_FEE_BPS: 1_000, // 10.00%
  CREATOR_SERVICE_FEE_BPS: 500, // 5.00%
  VERIFIED_AGENCY_FEE_BPS: 800, // 8.00%
  BPS_DENOMINATOR: 10_000n,
} as const;

export const TIMING = {
  SUBMISSION_WINDOW_MINUTES: 30,
  CPM_TRACKING_PERIOD_DAYS: 30,
  SETTLEMENT_EARNING_PERIOD_DAYS: 7,
  POST_SETTLEMENT_HOLD_DAYS: 3,
  REVIEW_DEADLINE_HOURS: 48,
  PAYOUT_ACCOUNT_COOLING_HOURS: 24,
  APPEAL_WINDOW_DAYS: 30,
} as const;

export const RISK_BANDS = {
  LOW_MAX: 29,
  MEDIUM_MAX: 59,
  HIGH_MIN: 60,
} as const;

export const PAGINATION = {
  DEFAULT_LIMIT: 24,
  MAX_LIMIT: 100,
} as const;

export const PLATFORMS = ["YOUTUBE", "INSTAGRAM", "TIKTOK", "X", "FACEBOOK"] as const;
export type Platform = (typeof PLATFORMS)[number];

export const REWARD_MODELS = ["CPM", "FIXED_POST", "RETAINER", "POOL"] as const;
export type RewardModel = (typeof REWARD_MODELS)[number];

export const CONTENT_TYPES = [
  "CLIPPING",
  "UGC",
  "LOGO_PLACEMENT",
  "SOUND_PROMOTION",
  "SLIDESHOW",
  "SPONSORED_ORIGINAL",
  "CUSTOM",
] as const;
export type ContentType = (typeof CONTENT_TYPES)[number];

export const ALLOWED_CONTENT_DOMAINS = [
  "youtube.com",
  "www.youtube.com",
  "m.youtube.com",
  "youtu.be",
  "instagram.com",
  "www.instagram.com",
  "tiktok.com",
  "www.tiktok.com",
  "x.com",
  "www.x.com",
  "twitter.com",
  "www.twitter.com",
  "facebook.com",
  "www.facebook.com",
] as const;

export const RATE_LIMITS = {
  AUTH_PER_MINUTE: 10,
  OTP_PER_MINUTE: 3,
  SUBMISSION_PER_HOUR: 20,
  DEFAULT_PER_MINUTE: 120,
} as const;
