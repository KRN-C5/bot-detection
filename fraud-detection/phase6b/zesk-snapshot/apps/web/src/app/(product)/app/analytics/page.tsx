"use client";

import { NativeSelect } from "@/components/os/select";
import * as React from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { AlertTriangle, RotateCw } from "lucide-react";
import { AppShell } from "@/components/app-shell";
import { MetricChart, type ChartPoint } from "@/components/insights/metric-chart";
import { usePreferences } from "@/components/preferences";
import { Button, EmptyState, Skeleton } from "@/components/ui";
import { api, ApiError } from "@/lib/api";
import {
  RANGE_PRESETS,
  addDays,
  formatCompact,
  formatCount,
  formatDateTime,
  formatDayKey,
  formatDayKeyLong,
  isDayKey,
  platformLabel,
  presetRange,
  todayKey,
  type RangePreset,
} from "@/lib/insights";
import { rupees, rupeesCompact } from "@/lib/utils";
import "@/app/styles/creator-insights.css";

type Metric = "views" | "earned" | "submissions" | "approved" | "likes" | "comments" | "shares";
type Mode = "daily" | "cumulative";

interface AnalyticsDay {
  date: string;
  views: number | null;
  likes: number | null;
  comments: number | null;
  shares: number | null;
  earnedMinor: string;
  submissions: number;
  approved: number;
}

interface AnalyticsResponse {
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
  available: Record<"views" | "likes" | "comments" | "shares", boolean>;
  verifiedSubmissions: number;
  lastObservedAt: string | null;
  timeZone: string;
}

const METRIC_META: Record<Metric, { label: string; unit: string; source: string }> = {
  views: { label: "Views", unit: "views", source: "Verified view readings on your submissions" },
  earned: { label: "Earned", unit: "₹", source: "Earnings posted to your ledger" },
  submissions: { label: "Submissions", unit: "submissions", source: "Links you submitted, by submission date" },
  approved: { label: "Approved", unit: "approved", source: "Submissions now approved, by submission date" },
  likes: { label: "Likes", unit: "likes", source: "Verified like readings" },
  comments: { label: "Comments", unit: "comments", source: "Verified comment readings" },
  shares: { label: "Shares", unit: "shares", source: "Verified share readings" },
};

const ENGAGEMENT: Array<"likes" | "comments" | "shares"> = ["likes", "comments", "shares"];
const METRICS: Metric[] = ["views", "earned", "submissions", "approved", ...ENGAGEMENT];
const PRESETS = new Set<RangePreset>(["7d", "30d", "90d", "365d", "custom"]);

function dailyValue(day: AnalyticsDay, metric: Metric): number | null {
  switch (metric) {
    case "earned":
      return Number(BigInt(day.earnedMinor)) / 100;
    case "submissions":
      return day.submissions;
    case "approved":
      return day.approved;
    default:
      return day[metric];
  }
}

function seriesFor(days: AnalyticsDay[], metric: Metric, mode: Mode): ChartPoint[] {
  const daily = days.map((day) => ({ date: day.date, value: dailyValue(day, metric) }));
  if (mode === "daily") return daily;
  // Running total. Days before the first reading stay unavailable; after it, a day
  // with no reading carries the last known total forward.
  let running: number | null = null;
  return daily.map((point) => {
    if (point.value !== null) running = (running ?? 0) + point.value;
    return { date: point.date, value: running };
  });
}

function formatValue(metric: Metric, value: number): string {
  return metric === "earned" ? rupees(BigInt(Math.round(value * 100))) : formatCount(value);
}

function formatAxis(metric: Metric, value: number): string {
  return metric === "earned" ? rupeesCompact(BigInt(Math.round(value * 100))) : formatCompact(value);
}

export default function AnalyticsPage() {
  return (
    <AppShell
      section="creator"
      title="Analytics"
      subtitle="Views from verified evidence and earnings from your ledger, day by day."
    >
      <React.Suspense fallback={<AnalyticsSkeleton />}>
        <AnalyticsView />
      </React.Suspense>
    </AppShell>
  );
}

function AnalyticsView() {
  const params = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const { reducedMotion } = usePreferences();

  const today = todayKey();
  const rawPreset = params.get("range") as RangePreset | null;
  const preset: RangePreset = rawPreset && PRESETS.has(rawPreset) ? rawPreset : "30d";
  const customFrom = params.get("from");
  const customTo = params.get("to");
  const range =
    preset === "custom" && isDayKey(customFrom) && isDayKey(customTo) && customFrom <= customTo
      ? { from: customFrom, to: customTo }
      : (presetRange(preset === "custom" ? "30d" : preset, today) ?? { from: addDays(today, -29), to: today });
  const platform = params.get("platform") ?? "ALL";
  const rawMetric = params.get("metric") as Metric | null;
  const metric: Metric = rawMetric && METRICS.includes(rawMetric) ? rawMetric : "views";
  const mode: Mode = params.get("mode") === "cumulative" ? "cumulative" : "daily";

  const update = React.useCallback(
    (changes: Record<string, string | null>) => {
      const next = new URLSearchParams(params.toString());
      for (const [key, value] of Object.entries(changes)) {
        if (value === null) next.delete(key);
        else next.set(key, value);
      }
      const query = next.toString();
      router.replace(query ? `${pathname}?${query}` : pathname, { scroll: false });
    },
    [params, pathname, router],
  );

  const analytics = useQuery({
    queryKey: ["creator", "analytics", range.from, range.to, platform],
    queryFn: () =>
      api<AnalyticsResponse>(
        `/creator/analytics?${new URLSearchParams({ from: range.from, to: range.to, platform }).toString()}`,
      ),
    placeholderData: keepPreviousData,
  });

  const data = analytics.data;
  const refreshing = analytics.isFetching && !analytics.isLoading;
  const engagement = ENGAGEMENT.filter((key) => data?.available[key]);
  // A metric that is not offered for this data falls back to views.
  const selected: Metric = ENGAGEMENT.includes(metric as (typeof ENGAGEMENT)[number]) && !engagement.includes(metric as never) ? "views" : metric;

  return (
    <div className="ci-analytics" aria-busy={analytics.isFetching}>
      <Filters
        preset={preset}
        range={range}
        platform={platform}
        platforms={data?.platforms ?? []}
        today={today}
        onChange={update}
      />

      {analytics.isError && !data ? (
        <ErrorPanel error={analytics.error} onRetry={() => void analytics.refetch()} />
      ) : analytics.isLoading || !data ? (
        <AnalyticsSkeleton />
      ) : data.platforms.length === 0 && BigInt(data.totals.earnedMinor) === 0n ? (
        <EmptyState
          title="Nothing to measure yet"
          description="Analytics fill in after your first submission is verified. Join a campaign and submit a link to start."
          action={
            <Button asChild variant="primary">
              <Link href="/discover">Find a campaign</Link>
            </Button>
          }
        />
      ) : (
        <>
          <p className="ci-status" role="status">
            {refreshing ? "Updating…" : `Showing ${formatDayKey(data.from)} to ${formatDayKey(data.to)}${data.platform ? ` on ${platformLabel(data.platform)}` : ""}.`}
          </p>

          <div className="ci-tiles" role="group" aria-label="Choose a measure for the chart">
            <Tile metric="views" selected={selected} data={data} onSelect={(value) => update({ metric: value })} />
            <Tile metric="earned" selected={selected} data={data} onSelect={(value) => update({ metric: value })} />
            <Tile metric="submissions" selected={selected} data={data} onSelect={(value) => update({ metric: value })} />
            <Tile metric="approved" selected={selected} data={data} onSelect={(value) => update({ metric: value })} />
            {engagement.map((key) => (
              <Tile key={key} metric={key} selected={selected} data={data} onSelect={(value) => update({ metric: value })} />
            ))}
          </div>
          {engagement.length === 0 ? (
            <p className="ci-note">
              Likes, comments and shares appear here once a platform reports them for your verified submissions. Only
              view counts are verified today.
            </p>
          ) : null}

          <ChartPanel data={data} metric={selected} mode={mode} onMode={(value) => update({ mode: value })} reducedMotion={reducedMotion} />
        </>
      )}
    </div>
  );
}

function Filters({
  preset,
  range,
  platform,
  platforms,
  today,
  onChange,
}: {
  preset: RangePreset;
  range: { from: string; to: string };
  platform: string;
  platforms: string[];
  today: string;
  onChange: (changes: Record<string, string | null>) => void;
}) {
  const [custom, setCustom] = React.useState(range);
  React.useEffect(() => setCustom(range), [range.from, range.to]);
  const invalid = custom.from > custom.to;

  return (
    <div className="ci-toolbar">
      <div className="ci-field">
        <span className="ci-field-label" id="analytics-range-label">
          Date range
        </span>
        <div className="ci-segment" role="group" aria-labelledby="analytics-range-label">
          {RANGE_PRESETS.map((entry) => (
            <button
              key={entry.value}
              type="button"
              aria-pressed={preset === entry.value}
              onClick={() => onChange({ range: entry.value, from: null, to: null })}
            >
              {entry.label}
            </button>
          ))}
          <button type="button" aria-pressed={preset === "custom"} onClick={() => onChange({ range: "custom", from: range.from, to: range.to })}>
            Custom
          </button>
        </div>
      </div>

      {preset === "custom" ? (
        <form
          className="ci-dates"
          onSubmit={(event) => {
            event.preventDefault();
            if (!invalid) onChange({ range: "custom", from: custom.from, to: custom.to });
          }}
        >
          <label>
            <span className="ci-field-label">From</span>
            <input
              type="date"
              className="app-input"
              value={custom.from}
              max={today}
              aria-invalid={invalid}
              onChange={(event) => setCustom((value) => ({ ...value, from: event.target.value }))}
            />
          </label>
          <label>
            <span className="ci-field-label">To</span>
            <input
              type="date"
              className="app-input"
              value={custom.to}
              max={today}
              aria-invalid={invalid}
              onChange={(event) => setCustom((value) => ({ ...value, to: event.target.value }))}
            />
          </label>
          <Button type="submit" variant="outline" disabled={invalid}>
            Apply
          </Button>
          {invalid ? (
            <p className="ci-error" role="alert">
              The start date must be on or before the end date.
            </p>
          ) : null}
        </form>
      ) : null}

      <label className="ci-field ci-platform">
        <span className="ci-field-label">Platform</span>
        <NativeSelect className="app-input" value={platform} onChange={(event) => onChange({ platform: event.target.value === "ALL" ? null : event.target.value })}>
          <option value="ALL">All platforms</option>
          {platforms.map((value) => (
            <option key={value} value={value}>
              {platformLabel(value)}
            </option>
          ))}
          {platform !== "ALL" && !platforms.includes(platform) ? <option value={platform}>{platformLabel(platform)}</option> : null}
        </NativeSelect>
      </label>
    </div>
  );
}

function tileValue(metric: Metric, data: AnalyticsResponse): { text: string; note: string } {
  const { totals, available } = data;
  if (metric === "earned") return { text: rupees(totals.earnedMinor), note: "Posted to your ledger" };
  if (metric === "submissions") return { text: formatCount(totals.submissions), note: "Submitted in this range" };
  if (metric === "approved") return { text: formatCount(totals.approved), note: "Of those submissions" };
  const value = totals[metric];
  if (!available[metric]) return { text: "Not measured", note: "No verified readings yet" };
  if (value === null) return { text: "No readings", note: "None taken in this range" };
  return { text: formatCount(value), note: "Verified growth in this range" };
}

function Tile({
  metric,
  selected,
  data,
  onSelect,
}: {
  metric: Metric;
  selected: Metric;
  data: AnalyticsResponse;
  onSelect: (metric: Metric) => void;
}) {
  const { text, note } = tileValue(metric, data);
  const pressed = selected === metric;
  return (
    <button type="button" className="ci-tile" aria-pressed={pressed} onClick={() => onSelect(metric)}>
      <span className="ci-tile-label">{METRIC_META[metric].label}</span>
      <span className="ci-tile-value">{text}</span>
      <span className="ci-tile-note">{note}</span>
    </button>
  );
}

function ChartPanel({
  data,
  metric,
  mode,
  onMode,
  reducedMotion,
}: {
  data: AnalyticsResponse;
  metric: Metric;
  mode: Mode;
  onMode: (mode: Mode) => void;
  reducedMotion: boolean;
}) {
  const points = seriesFor(data.days, metric, mode);
  const daily = seriesFor(data.days, metric, "daily");
  const measured = daily.filter((point) => point.value !== null);
  const meta = METRIC_META[metric];
  const isEvidence = metric === "views" || ENGAGEMENT.includes(metric as never);
  const hasAnyValue = measured.some((point) => (point.value ?? 0) > 0);
  const best = measured.reduce<ChartPoint | null>((top, point) => (!top || (point.value ?? 0) > (top.value ?? 0) ? point : top), null);
  const total = measured.reduce((sum, point) => sum + (point.value ?? 0), 0);
  const missingLabel = isEvidence ? "No reading this day" : "None";

  const summary =
    measured.length === 0
      ? isEvidence
        ? `No verified ${meta.unit} readings between ${formatDayKey(data.from)} and ${formatDayKey(data.to)}.`
        : `Nothing recorded between ${formatDayKey(data.from)} and ${formatDayKey(data.to)}.`
      : !hasAnyValue
        ? `${meta.label}: measured, and zero on every day in this range.`
        : `${meta.label}: ${formatValue(metric, total)} in total. Highest day ${formatDayKeyLong(best!.date)} with ${formatValue(metric, best!.value ?? 0)}.${isEvidence ? ` Readings on ${measured.length} of ${daily.length} days.` : ""}`;

  return (
    <section className="ci-panel" aria-labelledby="analytics-chart-title">
      <header className="ci-panel-head">
        <div>
          <h2 id="analytics-chart-title">
            {meta.label}
            <span className="ci-unit"> · {metric === "earned" ? "rupees" : meta.unit}, {mode === "daily" ? "per day" : "running total"}</span>
          </h2>
          <p>{meta.source}.</p>
        </div>
        <div className="ci-segment" role="group" aria-label="Chart mode">
          <button type="button" aria-pressed={mode === "daily"} onClick={() => onMode("daily")}>
            Daily
          </button>
          <button type="button" aria-pressed={mode === "cumulative"} onClick={() => onMode("cumulative")}>
            Cumulative
          </button>
        </div>
      </header>

      <p className="ci-summary">{summary}</p>

      {measured.length === 0 && isEvidence ? (
        <div className="ci-unavailable">
          <p>
            <strong>Not measured in this range.</strong> This is different from zero: no verified reading was taken.{" "}
            {data.verifiedSubmissions === 0
              ? "None of your submissions are verified yet."
              : "Try a longer range, or check back after the next reading."}
          </p>
        </div>
      ) : (
        <MetricChart
          points={points}
          mode={mode}
          label={`${meta.label}${data.platform ? ` on ${platformLabel(data.platform)}` : ""}`}
          format={(value) => formatValue(metric, value)}
          formatAxis={(value) => formatAxis(metric, value)}
          missingLabel={missingLabel}
          reducedMotion={reducedMotion}
        />
      )}

      {data.lastObservedAt && isEvidence ? (
        <p className="ci-note">Latest verified reading {formatDateTime(data.lastObservedAt)} IST. A reading counts the growth since the one before it.</p>
      ) : null}

      <details className="ci-table-toggle">
        <summary>Show as a table</summary>
        <table className="ci-table">
          <caption className="sr-only">
            {meta.label}, {mode === "daily" ? "per day" : "running total"}
          </caption>
          <thead>
            <tr>
              <th scope="col">Date</th>
              <th scope="col">{mode === "daily" ? meta.label : `${meta.label} to date`}</th>
            </tr>
          </thead>
          <tbody>
            {points
              .slice()
              .reverse()
              .map((point) => (
                <tr key={point.date}>
                  <th scope="row">{formatDayKeyLong(point.date)}</th>
                  <td data-missing={point.value === null || undefined}>
                    {point.value === null ? missingLabel : formatValue(metric, point.value)}
                  </td>
                </tr>
              ))}
          </tbody>
        </table>
      </details>
    </section>
  );
}

function ErrorPanel({ error, onRetry }: { error: unknown; onRetry: () => void }) {
  return (
    <div className="ci-failed" role="alert">
      <AlertTriangle aria-hidden size={20} />
      <div>
        <p className="ci-failed-title">Analytics could not load</p>
        <p>{error instanceof ApiError ? error.message : "Check your connection and try again."} This is a loading problem, not a zero.</p>
        <Button variant="outline" size="sm" onClick={onRetry}>
          <RotateCw size={14} aria-hidden /> Try again
        </Button>
      </div>
    </div>
  );
}

function AnalyticsSkeleton() {
  return (
    <div className="ci-skeleton">
      <p className="sr-only" role="status">
        Loading analytics…
      </p>
      <div aria-hidden>
        <div className="ci-tiles">
          {[0, 1, 2, 3].map((key) => (
            <Skeleton key={key} className="h-24" />
          ))}
        </div>
        <Skeleton className="mt-4 h-80" />
      </div>
    </div>
  );
}
