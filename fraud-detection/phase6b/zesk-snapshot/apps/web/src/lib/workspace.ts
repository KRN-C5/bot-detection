/** Shapes returned by GET /submissions/:id/workspace and /analytics. The server decides what each role receives. */

export interface EmbedConfig {
  provider: "youtube" | "tiktok" | "instagram" | "facebook";
  src: string;
  allow: string;
  commands: "youtube" | "tiktok" | null;
  speedControl: boolean;
}

export type VideoState = "PLAYABLE" | "UNAVAILABLE" | "EMBED_DISABLED" | "DEMO" | "NO_PLAYER" | "UNCHECKED";

export interface VideoInfo {
  state: VideoState;
  embed: EmbedConfig | null;
  posterUrl: string | null;
  title: string | null;
  author: string | null;
  durationSeconds: number | null;
  orientation: "portrait" | "landscape";
  checkedAt: string | null;
  checkable: boolean;
}

export type Metric = { state: "MEASURED"; value: string; observedAt: string } | { state: "UNAVAILABLE"; value: null; observedAt: null };
export type MetricName = "views" | "likes" | "comments" | "shares" | "saves";
export type CheckState = "PASSED" | "FAILED" | "WARNING" | "PENDING" | "UNAVAILABLE" | "NOT_APPLICABLE";

export interface Check {
  key: string;
  title: string;
  state: CheckState;
  detail: string;
  evidence: Array<[string, string]>;
}

export interface ReviewNote {
  id: string;
  kind: string;
  body: string;
  audience: string;
  author: string;
  createdAt: string;
}

export interface Workspace {
  viewer: {
    role: "creator" | "brand" | "admin";
    can: Record<"review" | "hold" | "clarify" | "escalate" | "note" | "recheck" | "reply" | "verification" | "investigate" | "override" | "recordMetrics", boolean>;
  };
  submission: {
    id: string;
    url: string;
    platform: string;
    status: "SUBMITTED" | "UNDER_REVIEW" | "VERIFIED" | "APPROVED" | "NEEDS_ATTENTION" | "REJECTED";
    reviewStatus: string;
    verificationStatus: string;
    verificationSource: string;
    submittedAt: string;
    publishedAt: string | null;
    version: number;
    fromDraft: boolean;
    caption: string | null;
    lastDecision: { decision: string; reasonCode: string | null; note: string | null; createdAt: string } | null;
  };
  campaign: {
    id: string;
    slug: string;
    title: string;
    brand: string;
    isDemo: boolean;
    status: string;
    requirements: string[];
    requiredTags: string[];
    ratePerThousandMinor: string | null;
    minimumEligibleViews: number | null;
    perSubmissionCapMinor: string | null;
  };
  creator: { displayName: string; avatarUrl: string | null; handle: string | null };
  video: VideoInfo;
  metrics: Record<MetricName, Metric> & { source: string | null };
  engagement: { ratePercent: number | null; interactions: number | null; basis: string[]; reason: "OK" | "NO_VIEWS" | "ZERO_VIEWS" | "NO_INTERACTIONS" };
  earnings: { currency: string; approvedMinor: string; settledMinor: string; accruedMinor: string; payoutStatus: string };
  freshness: { state: "LIVE" | "RECENT" | "AGING" | "STALE" | "NEVER"; lastReadingAt: string | null; lastSyncedAt: string | null; syncing: boolean; statsSource: "PLATFORM" | "REVIEWER"; lastSyncFailed: boolean };
  clarification: { open: boolean; thread: Array<{ id: string; kind: string; body: string; createdAt: string }> };
  history: Array<{ at: string; kind: string; title: string; detail: string | null }>;
  verification?: {
    status: string;
    risk: { classification: "LOW" | "MODERATE" | "HIGH" | "INSUFFICIENT_DATA" | "MANUAL_REVIEW"; recommendation: string; signals: Array<{ key: string; severity: "moderate" | "high"; summary: string; evidence: Array<[string, string]> }>; missing: string[]; ruleVersion: string; checkedAt: string } | null;
    checks: Check[];
    passed: number;
    attention: number;
    hold: { at: string; by: "ZESK" | "BRAND"; reason: string | null; releasable: boolean } | null;
    escalatedAt: string | null;
    openCase: boolean;
    notes: ReviewNote[];
    budget: { remainingMinor: string; perSubmissionCapMinor: string | null; thisPostAccruedMinor: string | null };
    syncError: string | null;
  };
  investigation?: {
    assessments: Array<{ id: string; classification: string; trigger: string; ruleVersion: string; attention: number; passed: number; signals: string[]; createdAt: string }>;
    syncJobs: Array<{ id: string; trigger: string; status: string; attempts: number; error: string | null; createdAt: string; finishedAt: string | null }>;
    audit: Array<{ id: string; action: string; actor: string; reason: string | null; createdAt: string }>;
    fraudCases: Array<{ id: string; status: string; riskBand: string; createdAt: string; resolution: string | null }>;
    otherSubmissions: Array<{ id: string; platform: string; reviewStatus: string; campaign: string; submittedAt: string; verifiedViews: string | null }>;
    creatorId: string;
    creatorStatus: string;
  };
}

export interface SeriesPoint {
  at: string;
  value: number;
}

export interface SubmissionAnalytics {
  range: { key: string; from: string; to: string };
  ranges: Array<{ key: "24h" | "7d" | "30d" | "campaign" | "custom"; available: boolean }>;
  metrics: Record<MetricName, { available: boolean; points: SeriesPoint[]; growth: { from: string; to: string; delta: string; percent: number | null } | null }>;
  engagement: Array<{ at: string; ratePercent: number; interactions: number; basis: string[] }>;
  earnings: Array<{ at: string; settledMinor: string }>;
  unavailable: string[];
  formula: string;
}

/** The queue a reviewer came from, so the workspace can step to the next post. Session only. */
const QUEUE_KEY = "zesk:review-queue";

export function rememberQueue(base: string, ids: string[]): void {
  try {
    sessionStorage.setItem(QUEUE_KEY, JSON.stringify({ base, ids: ids.slice(0, 400) }));
  } catch {
    // Private mode: stepping is simply not offered.
  }
}

export function readQueue(base: string, id: string): { previous: string | null; next: string | null; position: number; total: number } | null {
  try {
    const stored = JSON.parse(sessionStorage.getItem(QUEUE_KEY) ?? "null") as { base: string; ids: string[] } | null;
    if (!stored || stored.base !== base) return null;
    const index = stored.ids.indexOf(id);
    if (index < 0) return null;
    return { previous: stored.ids[index - 1] ?? null, next: stored.ids[index + 1] ?? null, position: index + 1, total: stored.ids.length };
  } catch {
    return null;
  }
}
