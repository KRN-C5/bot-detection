import { z } from "zod";

/** Amount in paise, transported as a decimal string. */
export const moneyString = z
  .string()
  .regex(/^(0|[1-9]\d{0,15})$/, "amount must be an integer string of paise");

export const idString = z.string().min(8).max(80);

export const paginationQuery = z.object({
  limit: z.coerce.number().int().min(1).max(100).default(24),
  cursor: z.string().max(200).optional(),
});

export const emailSchema = z.string().trim().toLowerCase().email().max(254);

export const passwordSchema = z
  .string()
  .min(10, "password must be at least 10 characters")
  .max(128)
  .regex(/[a-z]/, "password needs a lowercase letter")
  .regex(/[A-Z]/, "password needs an uppercase letter")
  .regex(/\d/, "password needs a number");

export const registerSchema = z.object({
  email: emailSchema,
  password: passwordSchema,
  displayName: z.string().trim().min(2).max(60),
  role: z.enum(["CREATOR", "BRAND"]).default("CREATOR"),
  organizationName: z.string().trim().min(2).max(80).optional(),
});

export const loginSchema = z.object({
  email: emailSchema,
  password: z.string().min(1).max(128),
});

export const socialPlatform = z.enum(["YOUTUBE", "INSTAGRAM", "TIKTOK", "X", "FACEBOOK"]);
export const rewardModel = z.enum(["CPM", "FIXED_POST", "RETAINER", "POOL"]);
export const contentType = z.enum([
  "CLIPPING",
  "UGC",
  "LOGO_PLACEMENT",
  "SOUND_PROMOTION",
  "SLIDESHOW",
  "SPONSORED_ORIGINAL",
  "CUSTOM",
]);
export const visibility = z.enum(["PUBLIC", "APPLICATION", "PRIVATE"]);

export const campaignListQuery = paginationQuery.extend({
  search: z.string().trim().max(80).optional(),
  platform: socialPlatform.optional(),
  rewardModel: rewardModel.optional(),
  contentType: contentType.optional(),
  sort: z.enum(["recommended", "newest", "budget", "rate", "ending", "beginner"]).default("recommended"),
  specialty: z.string().trim().max(40).optional(),
  category: z.string().trim().max(40).optional(),
  closingWithinDays: z.coerce.number().int().min(1).max(90).optional(),
  minRateMinor: moneyString.optional(),
  minimumViewsAtMost: z.coerce.number().int().min(0).optional(),
});

export const cpmRulesSchema = z.object({
  type: z.literal("CPM"),
  ratePerThousandMinor: moneyString,
  perSubmissionCapMinor: moneyString.nullable().default(null),
  perCreatorCapMinor: moneyString.nullable().default(null),
  minimumEligibleViews: z.coerce.number().int().min(0).default(0),
  trackingPeriodDays: z.coerce.number().int().min(1).max(90).default(30),
  requiredHashtags: z.array(z.string().trim().max(40)).max(10).default([]),
  requiredMentions: z.array(z.string().trim().max(40)).max(10).default([]),
});

export const CAMPAIGN_CATEGORIES = [
  "Fashion",
  "Technology",
  "Gaming",
  "Entertainment",
  "Fitness",
  "Lifestyle",
  "Food",
  "Automotive",
  "Finance",
  "Education",
  "Consumer products",
  "Travel",
  "Digital products",
] as const;

export const campaignCreateSchema = z.object({
  title: z.string().trim().min(4).max(100),
  description: z.string().trim().min(20).max(4000),
  contentType,
  rewardModel: z.literal("CPM"),
  visibility,
  platforms: z.array(socialPlatform).min(1).max(5),
  rewardBudgetMinor: moneyString,
  startsAt: z.string().datetime().optional(),
  endsAt: z.string().datetime().optional(),
  rules: cpmRulesSchema,
  /** Editorial vertical, from the fixed list in CAMPAIGN_CATEGORIES. */
  category: z.enum(CAMPAIGN_CATEGORIES).optional(),
  contentRequirements: z.array(z.string().trim().min(3).max(140)).max(8).default([]),
  requiresDraftReview: z.boolean().default(false),
  /** A cover previously returned by the upload endpoint. Arbitrary URLs are refused. */
  coverImageUrl: z
    .string()
    .regex(/^\/api\/v1\/uploads\/[a-f0-9]{32}\.(png|jpg|webp)$/)
    .nullable()
    .optional(),
  resources: z
    .array(
      z.object({
        title: z.string().trim().min(2).max(80),
        url: z.string().trim().min(8).max(600),
        kind: z.enum(["DRIVE", "NOTION", "DROPBOX", "BRAND_ASSETS", "VIDEO", "GUIDELINES", "BRIEF", "LOGO", "LINK"]).optional(),
        description: z.string().trim().max(200).optional(),
        membersOnly: z.boolean().default(true),
      }),
    )
    .max(12)
    .default([]),
});

export const campaignUpdateSchema = campaignCreateSchema.partial().extend({
  expectedVersion: z.coerce.number().int().min(0),
});

export const campaignTransitionSchema = z.object({
  expectedVersion: z.coerce.number().int().min(0),
  reason: z.string().trim().max(500).optional(),
});

export const joinCampaignSchema = z.object({
  acceptedRuleVersionId: idString,
});

export const submissionCreateSchema = z.object({
  url: z.string().trim().url().max(500),
  socialAccountId: idString.optional(),
  acceptedRuleVersionId: idString,
});

export const applyCampaignSchema = z.object({
  message: z.string().trim().max(1000).optional(),
  portfolioUrl: z
    .string()
    .trim()
    .url("Enter a full link starting with https://.")
    .max(500)
    .optional()
    .or(z.literal("").transform(() => undefined)),
});

const draftMediaUrl = z
  .string()
  .trim()
  .url("Paste a full link to the draft video, starting with https://.")
  .max(500)
  .refine((value) => /^https:\/\//i.test(value), "Use a secure https:// link.");

export const draftCreateSchema = z.object({
  title: z.string().trim().min(3, "Give the draft a short title.").max(100),
  mediaUrl: draftMediaUrl,
  notes: z.string().trim().max(1000).optional(),
});

export const draftRevisionSchema = z.object({
  mediaUrl: draftMediaUrl,
  notes: z.string().trim().max(1000).optional(),
  expectedVersion: z.coerce.number().int().min(0),
});

export const draftReviewSchema = z
  .object({
    decision: z.enum(["APPROVE", "REQUEST_CHANGES", "REJECT"]),
    note: z.string().trim().max(1000).optional(),
    expectedVersion: z.coerce.number().int().min(0),
  })
  .refine((value) => value.decision === "APPROVE" || (value.note?.length ?? 0) >= 5, {
    message: "Tell the creator what to change (at least 5 characters).",
    path: ["note"],
  });

export const sampleClipSchema = z.object({
  isSample: z.boolean(),
  posterUrl: z
    .string()
    .trim()
    .max(500)
    .regex(/^(https:\/\/|\/)/, "Use an https:// link or a site path.")
    .nullable()
    .optional(),
});

export const draftPostSchema = z.object({
  url: z.string().trim().url().max(500),
  expectedVersion: z.coerce.number().int().min(0),
});

export const reviewDecisionSchema = z.object({
  expectedVersion: z.coerce.number().int().min(0),
  reasonCode: z.string().trim().max(60).optional(),
  note: z.string().trim().max(1000).optional(),
});

export const manualVerificationSchema = z.object({
  evidenceUrl: z.string().url().max(1000),
  observedViews: z.coerce.number().int().min(0),
  publishedAt: z.string().datetime(),
  note: z.string().trim().min(10).max(1000),
});

export const fundingQuoteSchema = z.object({
  rewardBudgetMinor: moneyString,
});

export const fundingOrderSchema = z.object({
  quoteId: idString,
  method: z.enum(["SANDBOX", "RAZORPAY"]).default("SANDBOX"),
});

export const withdrawalQuoteSchema = z.object({
  amountMinor: moneyString,
});

export const withdrawalCreateSchema = z.object({
  amountMinor: moneyString,
  payoutAccountId: idString,
});

export const payoutAccountSchema = z.object({
  accountHolderName: z.string().trim().min(2).max(120),
  accountNumber: z.string().trim().regex(/^\d{9,18}$/),
  ifsc: z.string().trim().regex(/^[A-Z]{4}0[A-Z0-9]{6}$/),
  accountType: z.enum(["SAVINGS", "CURRENT"]).default("SAVINGS"),
});

export const profileUpdateSchema = z.object({
  displayName: z.string().trim().min(2).max(60).optional(),
  username: z
    .string()
    .trim()
    .toLowerCase()
    .regex(/^[a-z0-9_]{3,30}$/)
    .optional(),
  bio: z.string().trim().max(280).optional(),
  niche: z.array(z.string().trim().max(30)).max(8).optional(),
  languages: z.array(z.string().trim().max(30)).max(8).optional(),
});

export const adminCampaignDecisionSchema = z.object({
  expectedVersion: z.coerce.number().int().min(0),
  reason: z.string().trim().min(5).max(500),
});

export const cursorPageMeta = z.object({
  nextCursor: z.string().nullable(),
  hasMore: z.boolean(),
});

export type RegisterInput = z.infer<typeof registerSchema>;
export type LoginInput = z.infer<typeof loginSchema>;
export type CampaignCreateInput = z.infer<typeof campaignCreateSchema>;
export type CampaignUpdateInput = z.infer<typeof campaignUpdateSchema>;
export type SubmissionCreateInput = z.infer<typeof submissionCreateSchema>;
export type ReviewDecisionInput = z.infer<typeof reviewDecisionSchema>;
export type CpmRules = z.infer<typeof cpmRulesSchema>;
export type DraftReviewInput = z.infer<typeof draftReviewSchema>;
export type PayoutAccountInput = z.infer<typeof payoutAccountSchema>;

/* ----------------------------- inquiries ----------------------------- */

const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .optional()
    .transform((value) => (value ? value : undefined));

export const INQUIRY_RANGES = [
  "Under ₹1 lakh",
  "₹1 to 5 lakh",
  "₹5 to 25 lakh",
  "₹25 lakh to 1 crore",
  "Over ₹1 crore",
  "Prefer not to say",
] as const;

export const INQUIRY_INTERESTS = ["CLIPPING", "ORGANIC_UGC", "BOTH", "NOT_SURE"] as const;
export const INQUIRY_TIMELINES = ["This month", "In 1 to 3 months", "Later this year", "Just exploring"] as const;
export const INQUIRY_YES_NO = ["Yes", "No", "Not sure"] as const;

/** A call or demo request from the public site. Sensitive money fields are optional. */
export const inquirySchema = z.object({
  audience: z.enum(["BRAND", "AGENCY"]),
  submissionKey: z.string().uuid(),
  name: z.string().trim().min(2, "Enter your name.").max(80),
  email: emailSchema,
  phone: z
    .string()
    .trim()
    .regex(/^\+?[0-9 ()-]{7,20}$/, "Enter a phone number with 7 to 20 digits.")
    .optional()
    .or(z.literal("").transform(() => undefined)),
  companyName: z.string().trim().min(2, "Enter the business name.").max(120),
  website: z
    .string()
    .trim()
    .max(200)
    .regex(/^(https?:\/\/)?[a-z0-9-]+(\.[a-z0-9-]+)+(\/\S*)?$/i, "Enter a website like example.com.")
    .optional()
    .or(z.literal("").transform(() => undefined)),
  businessType: optionalText(80),
  industry: optionalText(80),
  monthlyRevenueRange: z.enum(INQUIRY_RANGES).optional(),
  monthlyBudgetRange: z.enum(INQUIRY_RANGES).optional(),
  clientCampaignSpend: z.enum(INQUIRY_RANGES).optional(),
  mainGoal: optionalText(300),
  referralSource: optionalText(120),
  campaignInterest: z.enum(INQUIRY_INTERESTS),
  hasContent: z.enum(INQUIRY_YES_NO).optional(),
  ranSimilarCampaigns: z.enum(INQUIRY_YES_NO).optional(),
  exampleUrl: z
    .string()
    .trim()
    .max(300)
    .url("Enter a full link starting with https://.")
    .optional()
    .or(z.literal("").transform(() => undefined)),
  launchTimeline: z.enum(INQUIRY_TIMELINES).optional(),
  notes: optionalText(2000),
});

export type InquiryInput = z.input<typeof inquirySchema>;
