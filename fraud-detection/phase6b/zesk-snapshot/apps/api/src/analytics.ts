/**
 * Creator analytics aggregation. Pure: the route loads rows, this turns them into a
 * daily series. Kept free of Prisma so it can be unit tested.
 *
 * Views and engagement come only from verified submission evidence
 * (SubmissionMetricSnapshot rows on VERIFIED submissions). Snapshots are cumulative
 * readings, so a day's value is the increase since the submission's previous reading.
 * A day with no reading is `null` (unavailable), which is different from a reading
 * that showed no growth (`0`, measured zero).
 *
 * Earnings come from the ledger: ALLOCATION journals that credit the creator's pending
 * account (2100). Settlement and withdrawals only move that money, so they are not
 * counted again here.
 */

export const ENGAGEMENT_METRICS = ["views", "likes", "comments", "shares"] as const;
export type EngagementMetric = (typeof ENGAGEMENT_METRICS)[number];

/** India Standard Time. Days are bucketed in the creator's market time zone. */
export const IST_OFFSET_MINUTES = 330;
export const MAX_RANGE_DAYS = 366;

export interface AnalyticsSubmission {
  id: string;
  platform: string;
  submittedAt: Date;
  reviewStatus: string;
  verificationStatus: string;
}

export interface AnalyticsSnapshot {
  submissionId: string;
  metricName: string;
  metricValue: bigint;
  observedAt: Date;
}

export interface AnalyticsEarning {
  amountMinor: bigint;
  effectiveAt: Date;
  submissionId: string | null;
}

export interface AnalyticsDay {
  date: string;
  views: number | null;
  likes: number | null;
  comments: number | null;
  shares: number | null;
  earnedMinor: string;
  submissions: number;
  approved: number;
}

export interface CreatorAnalytics {
  from: string;
  to: string;
  platform: string | null;
  platforms: string[];
  days: AnalyticsDay[];
  totals: {
    views: number | null;
    likes: number | null;
    comments: number | null;
    shares: number | null;
    earnedMinor: string;
    submissions: number;
    approved: number;
  };
  /** True when the metric has ever been measured for the selected platform, in any range. */
  available: Record<EngagementMetric, boolean>;
  verifiedSubmissions: number;
  lastObservedAt: string | null;
  timeZone: string;
}

export function dayKey(date: Date, offsetMinutes = IST_OFFSET_MINUTES): string {
  return new Date(date.getTime() + offsetMinutes * 60_000).toISOString().slice(0, 10);
}

/** Start of a YYYY-MM-DD day in the offset zone, as a UTC instant. */
export function startOfDay(key: string, offsetMinutes = IST_OFFSET_MINUTES): Date {
  return new Date(Date.parse(`${key}T00:00:00.000Z`) - offsetMinutes * 60_000);
}

export function endOfDay(key: string, offsetMinutes = IST_OFFSET_MINUTES): Date {
  return new Date(startOfDay(key, offsetMinutes).getTime() + 86_400_000 - 1);
}

export function isDayKey(value: unknown): value is string {
  return typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(`${value}T00:00:00Z`));
}

export function dayKeysBetween(from: string, to: string): string[] {
  const keys: string[] = [];
  let cursor = Date.parse(`${from}T00:00:00Z`);
  const end = Date.parse(`${to}T00:00:00Z`);
  while (cursor <= end && keys.length < MAX_RANGE_DAYS) {
    keys.push(new Date(cursor).toISOString().slice(0, 10));
    cursor += 86_400_000;
  }
  return keys;
}

export function buildCreatorAnalytics(input: {
  submissions: AnalyticsSubmission[];
  snapshots: AnalyticsSnapshot[];
  earnings: AnalyticsEarning[];
  from: string;
  to: string;
  platform?: string | null;
  offsetMinutes?: number;
}): CreatorAnalytics {
  const offset = input.offsetMinutes ?? IST_OFFSET_MINUTES;
  const platform = input.platform ?? null;
  const platforms = [...new Set(input.submissions.map((submission) => submission.platform))].sort();
  const submissions = platform
    ? input.submissions.filter((submission) => submission.platform === platform)
    : input.submissions;
  const byId = new Map(submissions.map((submission) => [submission.id, submission]));

  const keys = dayKeysBetween(input.from, input.to);
  const index = new Map(keys.map((key, position) => [key, position]));
  const days: AnalyticsDay[] = keys.map((date) => ({
    date,
    views: null,
    likes: null,
    comments: null,
    shares: null,
    earnedMinor: "0",
    submissions: 0,
    approved: 0,
  }));
  const earned = keys.map(() => 0n);

  for (const submission of submissions) {
    const position = index.get(dayKey(submission.submittedAt, offset));
    if (position === undefined) continue;
    days[position]!.submissions += 1;
    if (submission.reviewStatus === "APPROVED") days[position]!.approved += 1;
  }

  const available: Record<EngagementMetric, boolean> = { views: false, likes: false, comments: false, shares: false };
  let lastObserved: Date | null = null;
  const verified = new Set(
    submissions.filter((submission) => submission.verificationStatus === "VERIFIED").map((submission) => submission.id),
  );

  // Group readings per submission and metric, oldest first, so each reading can be
  // turned into the growth since the one before it.
  const series = new Map<string, AnalyticsSnapshot[]>();
  for (const snapshot of input.snapshots) {
    if (!verified.has(snapshot.submissionId)) continue;
    if (!(ENGAGEMENT_METRICS as readonly string[]).includes(snapshot.metricName)) continue;
    const key = `${snapshot.submissionId}\u0000${snapshot.metricName}`;
    const list = series.get(key) ?? [];
    list.push(snapshot);
    series.set(key, list);
  }

  for (const list of series.values()) {
    list.sort((a, b) => a.observedAt.getTime() - b.observedAt.getTime());
    const metric = list[0]!.metricName as EngagementMetric;
    available[metric] = true;
    let previous = 0n;
    for (const snapshot of list) {
      const delta = snapshot.metricValue > previous ? snapshot.metricValue - previous : 0n;
      if (snapshot.metricValue > previous) previous = snapshot.metricValue;
      const position = index.get(dayKey(snapshot.observedAt, offset));
      if (position === undefined) continue;
      const day = days[position]!;
      day[metric] = (day[metric] ?? 0) + Number(delta);
      if (!lastObserved || snapshot.observedAt > lastObserved) lastObserved = snapshot.observedAt;
    }
  }

  for (const earning of input.earnings) {
    if (platform) {
      if (!earning.submissionId || !byId.has(earning.submissionId)) continue;
    }
    const position = index.get(dayKey(earning.effectiveAt, offset));
    if (position === undefined) continue;
    earned[position] = earned[position]! + earning.amountMinor;
  }
  days.forEach((day, position) => {
    day.earnedMinor = earned[position]!.toString();
  });

  const total = (metric: EngagementMetric): number | null => {
    let sum: number | null = null;
    for (const day of days) {
      const value = day[metric];
      if (value !== null) sum = (sum ?? 0) + value;
    }
    return sum;
  };

  return {
    from: keys[0] ?? input.from,
    to: keys.at(-1) ?? input.to,
    platform,
    platforms,
    days,
    totals: {
      views: total("views"),
      likes: total("likes"),
      comments: total("comments"),
      shares: total("shares"),
      earnedMinor: earned.reduce((sum, value) => sum + value, 0n).toString(),
      submissions: days.reduce((sum, day) => sum + day.submissions, 0),
      approved: days.reduce((sum, day) => sum + day.approved, 0),
    },
    available,
    verifiedSubmissions: verified.size,
    lastObservedAt: lastObserved ? (lastObserved as Date).toISOString() : null,
    timeZone: "Asia/Kolkata",
  };
}
