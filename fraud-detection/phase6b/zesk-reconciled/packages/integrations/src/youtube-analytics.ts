import { YouTubeError, googleJson, type OAuthFetch } from "./youtube-oauth.js";

/**
 * The YouTube Analytics API (reports.query), read as the channel owner.
 *
 * A separate permission from connecting a channel: the owner grants `yt-analytics.readonly` on
 * top of `youtube.readonly`. The monetary scope is never requested, so revenue cannot be read.
 * Every number here is what YouTube returned. Nothing is summed, averaged or derived: the totals
 * come from YouTube's own totals report, the daily rows from its daily report.
 */

export const YOUTUBE_ANALYTICS_SCOPE = "https://www.googleapis.com/auth/yt-analytics.readonly";

const ENDPOINT = "https://youtubeanalytics.googleapis.com/v2/reports";

export const ANALYTICS_METRICS = ["views", "engagedViews", "estimatedMinutesWatched", "averageViewDuration", "likes", "comments", "shares"] as const;
export type AnalyticsMetric = (typeof ANALYTICS_METRICS)[number];

/** A whole number as text, or null when YouTube did not return that metric. Null is never zero. */
export type AnalyticsValues = Record<AnalyticsMetric, string | null>;
export interface AnalyticsDay extends AnalyticsValues {
  /** YYYY-MM-DD, in YouTube's reporting time zone (Pacific). */
  day: string;
}

export interface AnalyticsReport {
  startDate: string;
  endDate: string;
  /** The metrics YouTube accepted for this report. */
  metrics: AnalyticsMetric[];
  /** Null when YouTube has no data for the period. */
  totals: AnalyticsValues | null;
  /** One row per day YouTube has finished processing; recent days are absent, not zero. */
  daily: AnalyticsDay[];
}

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const VIDEO_ID = /^[A-Za-z0-9_-]{6,20}$/;

const record = (value: unknown): Record<string, unknown> => (value && typeof value === "object" ? (value as Record<string, unknown>) : {});
const empty = (): AnalyticsValues => ({ views: null, engagedViews: null, estimatedMinutesWatched: null, averageViewDuration: null, likes: null, comments: null, shares: null });
const whole = (value: unknown): string | null => (typeof value === "number" && Number.isFinite(value) && value >= 0 && value < Number.MAX_SAFE_INTEGER ? String(Math.round(value)) : null);

async function query(accessToken: string, params: Record<string, string>, fetchImpl: OAuthFetch, timeoutMs: number): Promise<Record<string, unknown>> {
  const { status, body } = await googleJson(
    fetchImpl,
    `${ENDPOINT}?${new URLSearchParams(params).toString()}`,
    { method: "GET", headers: { authorization: `Bearer ${accessToken}`, accept: "application/json" } },
    timeoutMs,
  );
  if (status === 200) return body;
  if (status === 401) throw new YouTubeError("UNAUTHORIZED", "YouTube refused the access token");
  if (status === 400) throw new YouTubeError("UNSUPPORTED", "YouTube Analytics does not support this report");
  if (status === 403 || status === 429) {
    const reason = JSON.stringify(body["error"] ?? "");
    if (status === 429 || /quota|rateLimit|RESOURCE_EXHAUSTED/i.test(reason)) throw new YouTubeError("QUOTA", "YouTube Analytics quota reached");
    // Missing scope, or a channel the token does not own.
    throw new YouTubeError("FORBIDDEN", "YouTube did not allow this analytics report");
  }
  throw new YouTubeError("UNAVAILABLE", `YouTube Analytics answered ${status}`);
}

function rowsOf(body: Record<string, unknown>): { names: string[]; rows: unknown[][] } {
  const headers = Array.isArray(body["columnHeaders"]) ? body["columnHeaders"] : [];
  const names = headers.map((header) => (typeof record(header)["name"] === "string" ? (record(header)["name"] as string) : ""));
  const rows = (Array.isArray(body["rows"]) ? body["rows"] : []).filter((row): row is unknown[] => Array.isArray(row));
  return { names, rows };
}

function valuesFrom(names: string[], row: unknown[]): AnalyticsValues {
  const values = empty();
  for (const metric of ANALYTICS_METRICS) {
    const index = names.indexOf(metric);
    if (index >= 0) values[metric] = whole(row[index]);
  }
  return values;
}

/**
 * Totals and daily rows for the whole channel, or for one of its videos.
 * `engagedViews` is newer than the rest; if YouTube rejects the report with it, the report is
 * asked again without it and that metric stays null.
 */
export async function fetchAnalyticsReport(
  accessToken: string,
  input: { videoId?: string | undefined; startDate: string; endDate: string },
  fetchImpl: OAuthFetch,
  timeoutMs = 10_000,
): Promise<AnalyticsReport> {
  if (!DAY.test(input.startDate) || !DAY.test(input.endDate)) throw new YouTubeError("UNSUPPORTED", "Report dates must be YYYY-MM-DD");
  if (input.videoId !== undefined && !VIDEO_ID.test(input.videoId)) throw new YouTubeError("UNSUPPORTED", "Not a YouTube video id");

  const run = async (metrics: readonly AnalyticsMetric[]): Promise<AnalyticsReport> => {
    const base: Record<string, string> = { ids: "channel==MINE", startDate: input.startDate, endDate: input.endDate, metrics: metrics.join(",") };
    if (input.videoId) base["filters"] = `video==${input.videoId}`;
    const totalsBody = await query(accessToken, base, fetchImpl, timeoutMs);
    const dailyBody = await query(accessToken, { ...base, dimensions: "day", sort: "day" }, fetchImpl, timeoutMs);

    const totals = rowsOf(totalsBody);
    const daily = rowsOf(dailyBody);
    const dayIndex = daily.names.indexOf("day");
    const days: AnalyticsDay[] = [];
    for (const row of daily.rows) {
      const day = dayIndex >= 0 && typeof row[dayIndex] === "string" && DAY.test(row[dayIndex] as string) ? (row[dayIndex] as string) : null;
      if (day) days.push({ day, ...valuesFrom(daily.names, row) });
    }
    return {
      startDate: input.startDate,
      endDate: input.endDate,
      metrics: metrics.filter((metric) => totals.names.includes(metric) || daily.names.includes(metric)),
      totals: totals.rows[0] ? valuesFrom(totals.names, totals.rows[0]) : null,
      daily: days,
    };
  };

  try {
    return await run(ANALYTICS_METRICS);
  } catch (error) {
    if (!(error instanceof YouTubeError) || error.reason !== "UNSUPPORTED") throw error;
    return run(ANALYTICS_METRICS.filter((metric) => metric !== "engagedViews"));
  }
}
