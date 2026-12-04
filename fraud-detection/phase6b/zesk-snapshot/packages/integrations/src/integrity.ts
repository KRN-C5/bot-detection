/**
 * Content integrity rules, version 1.
 *
 * A decision-support tool for reviewers. It reads stored, verified readings and platform
 * metadata and reports which checks pass, which need a look, and which cannot be answered
 * with the evidence on hand. It does not identify bots or individual viewers, it never
 * produces a probability, and nothing here changes an earning: a person decides.
 *
 * Pure functions only, so every rule can be unit tested and re-run on old data.
 */

export const INTEGRITY_RULE_VERSION = "integrity-v1";

export type CheckState = "PASSED" | "FAILED" | "WARNING" | "PENDING" | "UNAVAILABLE" | "NOT_APPLICABLE";
export type RiskClassification = "LOW" | "MODERATE" | "HIGH" | "INSUFFICIENT_DATA" | "MANUAL_REVIEW";

export const CHECK_KEYS = [
  "availability",
  "platform",
  "url",
  "ownership",
  "eligibility",
  "published",
  "deadline",
  "duplicate",
  "requirements",
  "hashtags",
  "mentions",
  "duration",
  "engagement",
  "growth",
  "activity",
  "payout",
] as const;
export type CheckKey = (typeof CHECK_KEYS)[number];

export interface CheckResult {
  key: CheckKey;
  title: string;
  state: CheckState;
  /** One short sentence for the reviewer. */
  detail: string;
  /** Facts behind the result. Shown on demand. */
  evidence: Array<[string, string]>;
}

export interface RiskSignal {
  key: string;
  severity: "moderate" | "high";
  summary: string;
  evidence: Array<[string, string]>;
}

export interface Reading {
  at: Date;
  value: number;
}

export interface IntegrityInput {
  now: Date;
  submission: {
    platform: string;
    canonicalUrl: string;
    externalContentId: string;
    submittedAt: Date;
    publishedAt: Date | null;
    reviewStatus: string;
    verificationStatus: string;
    caption: string | null;
    held: boolean;
    escalated: boolean;
    lastDecision: { decision: string; reasonCode: string | null } | null;
  };
  campaign: {
    startsAt: Date | null;
    endsAt: Date | null;
    platforms: readonly string[];
    requiredHashtags: readonly string[];
    requiredMentions: readonly string[];
    minimumEligibleViews: number;
    remainingBudgetMinor: bigint;
    memberActive: boolean;
  };
  creator: { accountActive: boolean };
  video: { availability: string; embeddable: boolean | null; title: string | null; authorName: string | null; authorUrl: string | null; durationSeconds: number | null } | null;
  social: { handle: string; ownershipVerifiedAt: Date | null } | null;
  series: { views: Reading[]; likes: Reading[]; comments: Reading[]; shares: Reading[]; saves: Reading[] };
  baselines: {
    /** Median latest verified views of the creator's other verified posts. */
    creatorMedianViews: number | null;
    creatorPosts: number;
    /** Median interaction rate (fraction) of other posts in this campaign that have engagement readings. */
    campaignMedianEngagement: number | null;
    campaignPosts: number;
  };
  openFraudCase: boolean;
  /** Whether the deployment can fetch metadata for this platform at all. */
  canFetchMetadata: boolean;
  /** A post in a demo campaign: fictional, so there may be no real video behind the link. */
  demo?: boolean;
}

export interface IntegrityResult {
  ruleVersion: string;
  classification: RiskClassification;
  checks: CheckResult[];
  signals: RiskSignal[];
  missing: string[];
  recommendation: string;
  passedCount: number;
  attentionCount: number;
}

/* ------------------------------------------------------------------ */
/* Metric helpers                                                      */
/* ------------------------------------------------------------------ */

const sorted = (readings: readonly Reading[]) => [...readings].sort((a, b) => a.at.getTime() - b.at.getTime());
const latest = (readings: readonly Reading[]): Reading | null => sorted(readings).at(-1) ?? null;

export function median(values: readonly number[]): number | null {
  if (values.length === 0) return null;
  const list = [...values].sort((a, b) => a - b);
  const mid = Math.floor(list.length / 2);
  return list.length % 2 ? list[mid]! : (list[mid - 1]! + list[mid]!) / 2;
}

export type InteractionKind = "likes" | "comments" | "shares" | "saves";

export interface EngagementSummary {
  /** Interactions ÷ views × 100. null when views are missing or zero, or no interaction is measured. */
  ratePercent: number | null;
  interactions: number | null;
  /** The interaction kinds that were actually measured and went into the rate. */
  basis: InteractionKind[];
  reason: "OK" | "NO_VIEWS" | "ZERO_VIEWS" | "NO_INTERACTIONS";
}

/**
 * The one engagement-rate definition used everywhere in Zesk:
 *
 *   rate = (likes + comments + shares + saves, counting only the kinds that have a reading) ÷ views × 100
 *
 * `basis` says which kinds were counted, so two posts are only compared like for like.
 * Missing is never treated as zero, and zero views never divides.
 */
export function engagementRate(values: { views: number | null; likes: number | null; comments: number | null; shares: number | null; saves: number | null }): EngagementSummary {
  const kinds: InteractionKind[] = ["likes", "comments", "shares", "saves"];
  const basis = kinds.filter((kind) => values[kind] !== null);
  if (basis.length === 0) return { ratePercent: null, interactions: null, basis, reason: "NO_INTERACTIONS" };
  const interactions = basis.reduce((sum, kind) => sum + (values[kind] ?? 0), 0);
  if (values.views === null) return { ratePercent: null, interactions, basis, reason: "NO_VIEWS" };
  if (values.views === 0) return { ratePercent: null, interactions, basis, reason: "ZERO_VIEWS" };
  return { ratePercent: Math.round((interactions / values.views) * 10_000) / 100, interactions, basis, reason: "OK" };
}

const HOUR = 3_600_000;
const SPIKE_FACTOR = 8;
const EARLY_WINDOW_HOURS = 48;
const CREATOR_DEVIATION_FACTOR = 20;
const ENGAGEMENT_BAND = 6;

const whole = (value: number) => Math.round(value).toLocaleString("en-IN");
const handleOf = (value: string) =>
  value
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\/[^/]+\//, "")
    .replace(/^@/, "")
    .replace(/\/.*$/, "");

/** Looks for a late, sharp jump in views and for readings that went down. */
export function analyseGrowth(views: readonly Reading[], reference: Date, floor: number): { state: "OK" | "SPIKE" | "DROP" | "TOO_FEW"; evidence: Array<[string, string]> } {
  const list = sorted(views);
  if (list.length < 3) return { state: "TOO_FEW", evidence: [["Readings", String(list.length)]] };
  for (let index = 1; index < list.length; index += 1) {
    if (list[index]!.value < list[index - 1]!.value) {
      return { state: "DROP", evidence: [["Earlier reading", whole(list[index - 1]!.value)], ["Later reading", whole(list[index]!.value)], ["Later reading taken", list[index]!.at.toISOString()]] };
    }
  }
  const rates: Array<{ rate: number; gain: number; end: Date }> = [];
  for (let index = 1; index < list.length; index += 1) {
    const hours = Math.max(1, (list[index]!.at.getTime() - list[index - 1]!.at.getTime()) / HOUR);
    const gain = list[index]!.value - list[index - 1]!.value;
    rates.push({ rate: gain / hours, gain, end: list[index]!.at });
  }
  const last = rates.at(-1)!;
  const earlier = rates.slice(0, -1).map((entry) => entry.rate);
  const typical = median(earlier);
  // Fast growth in the first two days is what a post taking off looks like; it is not a signal.
  const late = (last.end.getTime() - reference.getTime()) / HOUR > EARLY_WINDOW_HOURS;
  if (late && typical !== null && typical > 0 && last.rate > typical * SPIKE_FACTOR && last.gain > Math.max(5_000, floor)) {
    return {
      state: "SPIKE",
      evidence: [["Latest gain", `${whole(last.gain)} views`], ["Latest pace", `${whole(last.rate)} / hour`], ["Typical earlier pace", `${whole(typical)} / hour`], ["Multiple", `${(last.rate / typical).toFixed(1)}×`]],
    };
  }
  return { state: "OK", evidence: [["Readings", String(list.length)], ["Latest pace", `${whole(last.rate)} / hour`]] };
}

/* ------------------------------------------------------------------ */
/* The checks                                                          */
/* ------------------------------------------------------------------ */

const missingTags = (text: string, tags: readonly string[]) => {
  const haystack = text.toLowerCase();
  return tags.filter((tag) => !haystack.includes(tag.trim().toLowerCase()));
};

export function runIntegrity(input: IntegrityInput): IntegrityResult {
  const { submission, campaign, video, social, series, baselines } = input;
  const checks: CheckResult[] = [];
  const signals: RiskSignal[] = [];
  const missing: string[] = [];
  const add = (key: CheckKey, title: string, state: CheckState, detail: string, evidence: Array<[string, string]> = []) => checks.push({ key, title, state, detail, evidence });

  // 1. Availability
  if (video?.availability === "AVAILABLE") add("availability", "Post available", "PASSED", video.embeddable === false ? "Live on the platform; the owner turned embedding off." : "Live on the platform.");
  else if (video?.availability === "UNAVAILABLE") {
    add("availability", "Post available", "FAILED", "The platform reports this post as removed, private or not found.");
    signals.push({ key: "availability", severity: "high", summary: "The post is no longer available on its platform.", evidence: [] });
  } else if (input.demo) add("availability", "Post available", "NOT_APPLICABLE", "Demo post. There may be no real video behind this link.");
  else if (input.canFetchMetadata) add("availability", "Post available", "PENDING", "Not checked with the platform yet.");
  else {
    add("availability", "Post available", "UNAVAILABLE", "This platform is not connected, so availability cannot be confirmed automatically.");
    missing.push("Platform metadata");
  }

  // 2–3. Platform and link
  add("platform", "Platform accepted", campaign.platforms.includes(submission.platform) ? "PASSED" : "FAILED", campaign.platforms.includes(submission.platform) ? "The campaign accepts this platform." : "The campaign's frozen rules do not list this platform.");
  add("url", "Valid link", submission.externalContentId && submission.canonicalUrl.startsWith("https://") ? "PASSED" : "FAILED", "Resolved to a single post on the platform.", [["Post id", submission.externalContentId]]);

  // 4. Ownership
  if (!social) {
    add("ownership", "Creator ownership", "UNAVAILABLE", "No social account is attached to this post.");
    missing.push("Creator account ownership");
  } else {
    const author = video?.authorUrl ? handleOf(video.authorUrl) : video?.authorName ? handleOf(video.authorName) : null;
    const handle = handleOf(social.handle);
    const evidence: Array<[string, string]> = [["Creator's account", `@${handle}`], ...(author ? ([["Posted by", `@${author}`]] as Array<[string, string]>) : [])];
    if (author && author !== handle) {
      add("ownership", "Creator ownership", "WARNING", "The post's author does not match the creator's account.", evidence);
      signals.push({ key: "ownership", severity: "moderate", summary: "The post was published by a different account than the creator's.", evidence });
    } else if (author && author === handle) add("ownership", "Creator ownership", "PASSED", "The post's author matches the creator's account.", evidence);
    else if (social.ownershipVerifiedAt) add("ownership", "Creator ownership", "PASSED", "The creator's account was verified; the post's author could not be read.", evidence);
    else {
      add("ownership", "Creator ownership", "UNAVAILABLE", "The account is not verified and the post's author could not be read.", evidence);
      missing.push("Creator account ownership");
    }
  }

  // 5. Eligibility
  const eligible = campaign.memberActive && input.creator.accountActive;
  add("eligibility", "Campaign eligibility", eligible ? "PASSED" : "FAILED", eligible ? "Active member, account in good standing." : !input.creator.accountActive ? "The creator's account is not active." : "The creator is not an active member of this campaign.");

  // 6. Publication date
  if (!submission.publishedAt) add("published", "Publication date", submission.verificationStatus === "VERIFIED" ? "UNAVAILABLE" : "PENDING", "Recorded when the post is verified.");
  else if (campaign.startsAt && submission.publishedAt.getTime() < campaign.startsAt.getTime()) add("published", "Publication date", "WARNING", "Published before the campaign opened.", [["Published", submission.publishedAt.toISOString()], ["Campaign opened", campaign.startsAt.toISOString()]]);
  else add("published", "Publication date", "PASSED", "Published during the campaign.", [["Published", submission.publishedAt.toISOString()]]);

  // 7. Deadline
  const late = campaign.endsAt !== null && submission.submittedAt.getTime() > campaign.endsAt.getTime();
  add("deadline", "Submission deadline", late ? "FAILED" : "PASSED", late ? "Submitted after the campaign closed." : "Submitted inside the window.", [["Submitted", submission.submittedAt.toISOString()]]);

  // 8. Duplicate
  add("duplicate", "Duplicate submission", "PASSED", "This post is submitted once across Zesk. The database refuses a second.");

  // 9. Brief
  const decision = submission.lastDecision;
  if (submission.reviewStatus === "APPROVED") add("requirements", "Content requirements", "PASSED", "A reviewer approved it against the brief.");
  else if (submission.reviewStatus === "REJECTED" && decision && ["OFF_BRIEF", "MISSING_REQUIREMENT", "LOW_QUALITY", "REQUIREMENTS_NOT_MET", "WRONG_PLATFORM"].includes(decision.reasonCode ?? "")) add("requirements", "Content requirements", "FAILED", "A reviewer found it did not meet the brief.");
  else add("requirements", "Content requirements", "PENDING", "A reviewer confirms this by watching the post.");

  // 10–11. Tags and mentions
  const captionText = [submission.caption, video?.title].filter(Boolean).join(" ");
  const tagCheck = (key: "hashtags" | "mentions", title: string, required: readonly string[]) => {
    if (required.length === 0) return add(key, title, "NOT_APPLICABLE", "The campaign does not require any.");
    if (!captionText) {
      missing.push("Post caption");
      return add(key, title, "UNAVAILABLE", "The caption could not be read from the platform. Check it on the post.", [["Required", required.join(" ")]]);
    }
    const absent = missingTags(captionText, required);
    // A platform title is not always the full caption, so an absent tag is a prompt to look, not a failure.
    if (absent.length === 0) add(key, title, "PASSED", "All present in the caption.", [["Required", required.join(" ")]]);
    else add(key, title, "WARNING", `Not found in the readable caption: ${absent.join(" ")}`, [["Required", required.join(" ")], ["Caption read", captionText.slice(0, 200)]]);
  };
  tagCheck("hashtags", "Required hashtags", campaign.requiredHashtags);
  tagCheck("mentions", "Required mentions", campaign.requiredMentions);

  // 12. Duration (no campaign in Zesk sets a length rule yet)
  add("duration", "Content duration", "NOT_APPLICABLE", video?.durationSeconds ? `No length rule on this campaign. The post runs ${video.durationSeconds}s.` : "No length rule on this campaign.");

  // 13. Engagement consistency
  const lastOf = (list: Reading[]) => latest(list)?.value ?? null;
  const views = lastOf(series.views);
  const engagement = engagementRate({ views, likes: lastOf(series.likes), comments: lastOf(series.comments), shares: lastOf(series.shares), saves: lastOf(series.saves) });
  if (engagement.ratePercent === null) {
    add("engagement", "Engagement consistency", "UNAVAILABLE", engagement.reason === "NO_INTERACTIONS" ? "No likes, comments or shares have been recorded for this post." : "Needs a verified view reading above zero.");
    if (engagement.reason === "NO_INTERACTIONS") missing.push("Engagement readings");
  } else {
    const rate = engagement.ratePercent / 100;
    const evidence: Array<[string, string]> = [["Rate", `${engagement.ratePercent}%`], ["Counted", engagement.basis.join(", ")], ["Interactions", whole(engagement.interactions ?? 0)], ["Views", whole(views ?? 0)]];
    const base = baselines.campaignPosts >= 5 ? baselines.campaignMedianEngagement : null;
    if (base !== null) evidence.push(["Campaign median", `${(base * 100).toFixed(2)}% over ${baselines.campaignPosts} posts`]);
    if (rate > 1) {
      add("engagement", "Engagement consistency", "WARNING", "More interactions than views were recorded.", evidence);
      signals.push({ key: "engagement", severity: "moderate", summary: "Recorded interactions exceed recorded views.", evidence });
    } else if (base !== null && base > 0 && (rate < base / ENGAGEMENT_BAND || rate > base * ENGAGEMENT_BAND)) {
      const low = rate < base;
      add("engagement", "Engagement consistency", "WARNING", low ? "Far fewer interactions per view than other posts in this campaign." : "Far more interactions per view than other posts in this campaign.", evidence);
      signals.push({ key: "engagement", severity: "moderate", summary: low ? "Interaction rate is well below the campaign's median." : "Interaction rate is well above the campaign's median.", evidence });
    } else add("engagement", "Engagement consistency", "PASSED", base === null ? "Within plausible bounds. No campaign baseline yet to compare against." : "In line with other posts in this campaign.", evidence);
  }

  // 14. View growth
  const growth = analyseGrowth(series.views, submission.publishedAt ?? submission.submittedAt, campaign.minimumEligibleViews);
  if (growth.state === "TOO_FEW") add("growth", "View growth", "UNAVAILABLE", "Needs at least three verified readings.", growth.evidence);
  else if (growth.state === "DROP") {
    add("growth", "View growth", "WARNING", "A later reading is lower than an earlier one.", growth.evidence);
    signals.push({ key: "growth_drop", severity: "moderate", summary: "Verified views went down between two readings.", evidence: growth.evidence });
  } else if (growth.state === "SPIKE") {
    add("growth", "View growth", "WARNING", "A sharp late jump compared with the post's own earlier pace.", growth.evidence);
    signals.push({ key: "growth_spike", severity: "moderate", summary: "Views jumped sharply well after publication.", evidence: growth.evidence });
  } else add("growth", "View growth", "PASSED", "Readings rise at a steady pace.", growth.evidence);

  // 15. Unusual activity relative to the creator's own history
  if (input.openFraudCase) {
    add("activity", "Unusual activity", "FAILED", "An open case covers this post. Its views are excluded until the case is resolved.");
  } else if (views !== null && baselines.creatorPosts >= 3 && baselines.creatorMedianViews !== null && baselines.creatorMedianViews > 0) {
    const multiple = views / baselines.creatorMedianViews;
    const evidence: Array<[string, string]> = [["This post", `${whole(views)} views`], ["Creator's median", `${whole(baselines.creatorMedianViews)} over ${baselines.creatorPosts} posts`], ["Multiple", `${multiple.toFixed(1)}×`]];
    if (multiple > CREATOR_DEVIATION_FACTOR) {
      add("activity", "Unusual activity", "WARNING", "Far above this creator's usual reach. Posts do go viral; confirm with the evidence.", evidence);
      signals.push({ key: "creator_deviation", severity: "moderate", summary: "Views are far above the creator's own history.", evidence });
    } else add("activity", "Unusual activity", "PASSED", "Consistent with the creator's history.", evidence);
  } else add("activity", "Unusual activity", "UNAVAILABLE", "Not enough history for this creator to compare against.");

  // 16. Payout eligibility
  if (submission.reviewStatus === "REJECTED" || submission.reviewStatus === "INVALIDATED" || submission.reviewStatus === "WITHDRAWN") add("payout", "Payout eligibility", "FAILED", "Not approved, so it earns nothing.");
  else if (input.openFraudCase) add("payout", "Payout eligibility", "FAILED", "Excluded from earnings while a case is open.");
  else if (submission.held) add("payout", "Payout eligibility", "PENDING", "On hold. Release the hold to continue.");
  else if (submission.reviewStatus !== "APPROVED" || submission.verificationStatus !== "VERIFIED") add("payout", "Payout eligibility", "PENDING", "Earns after views are verified and the post is approved.");
  else if (views === null || views < campaign.minimumEligibleViews) add("payout", "Payout eligibility", "WARNING", "Below the campaign's minimum eligible views.", [["Verified views", views === null ? "none" : whole(views)], ["Minimum", whole(campaign.minimumEligibleViews)]]);
  else if (campaign.remainingBudgetMinor <= 0n) add("payout", "Payout eligibility", "WARNING", "The campaign budget is fully allocated.");
  else add("payout", "Payout eligibility", "PASSED", "Counts at the next settlement.", [["Verified views", whole(views)]]);

  const passedCount = checks.filter((check) => check.state === "PASSED").length;
  const attentionCount = checks.filter((check) => check.state === "FAILED" || check.state === "WARNING").length;

  let classification: RiskClassification;
  let recommendation: string;
  const high = signals.some((signal) => signal.severity === "high");
  if (input.openFraudCase || submission.held || submission.escalated) {
    classification = "MANUAL_REVIEW";
    recommendation = input.openFraudCase ? "A case is open. Wait for it to be resolved." : submission.held ? "On hold. A reviewer should look before any decision." : "Escalated to Zesk. A reviewer should look before any decision.";
  } else if (high || signals.length >= 2) {
    classification = "HIGH";
    recommendation = "Look at the evidence and the post before deciding. Signals are prompts, not proof.";
  } else if (signals.length === 1) {
    classification = "MODERATE";
    recommendation = "One thing to look at. Check its evidence, then decide as usual.";
  } else if (series.views.length < 3) {
    classification = "INSUFFICIENT_DATA";
    recommendation = "Too few verified readings to compare. Decide on the post and the evidence.";
  } else {
    classification = "LOW";
    recommendation = "Nothing unusual in the recorded data.";
  }

  return { ruleVersion: INTEGRITY_RULE_VERSION, classification, checks, signals, missing: [...new Set(missing)], recommendation, passedCount, attentionCount };
}

/* ------------------------------------------------------------------ */
/* What a creator is told                                              */
/* ------------------------------------------------------------------ */

export type CreatorStatus = "SUBMITTED" | "UNDER_REVIEW" | "VERIFIED" | "APPROVED" | "NEEDS_ATTENTION" | "REJECTED";

/** Plain status for the creator. Holds, escalations and risk findings never change it. */
export function creatorStatus(input: { reviewStatus: string; verificationStatus: string; clarificationOpen: boolean }): CreatorStatus {
  if (input.reviewStatus === "APPROVED") return "APPROVED";
  if (input.reviewStatus === "REJECTED" || input.reviewStatus === "INVALIDATED" || input.reviewStatus === "WITHDRAWN") return "REJECTED";
  if (input.clarificationOpen) return "NEEDS_ATTENTION";
  if (input.reviewStatus === "PENDING_REVIEW") return input.verificationStatus === "VERIFIED" ? "VERIFIED" : "UNDER_REVIEW";
  if (input.reviewStatus === "SUBMITTED") return "SUBMITTED";
  return "UNDER_REVIEW";
}
