"use client";

import * as React from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, ArrowDownRight, ArrowUpRight, Check, ChevronLeft, ChevronRight, CircleDashed, Clock, Eye, Heart, Loader2, MessageCircle, Minus, MoreHorizontal, Percent, RefreshCw, Share2, ShieldCheck, X } from "lucide-react";
import { ConfirmDialog, Facts, relativeTime } from "@/components/admin/kit";
import { AppShell } from "@/components/app-shell";
import { ActionMenu, type MenuAction } from "@/components/os/menu";
import { PLATFORM_NAMES, PlatformIcon } from "@/components/os/platform-icon";
import { Segmented } from "@/components/os/segmented";
import { Listbox } from "@/components/os/select";
import { InfoTip, Tip } from "@/components/os/tooltip";
import { useToast } from "@/components/providers";
import { Badge, Button, Dialog, DialogContent, DialogDescription, DialogTitle, Input, Label, StatusBadge, Textarea } from "@/components/ui";
import { UniversalPlayer } from "@/components/video/universal-player";
import type { TrendSeries } from "@/components/video/trend-chart";
import { api, ApiError } from "@/lib/api";
import { compactCount, fullCount } from "@/lib/campaign-insights";
import { readQueue, type Check as CheckItem, type CheckState, type Metric, type MetricName, type SubmissionAnalytics, type Workspace } from "@/lib/workspace";
import { formatDate, humanize, initials, rupees } from "@/lib/utils";

const TrendChart = dynamic(() => import("./trend-chart").then((module) => module.TrendChart), { ssr: false, loading: () => <div className="chart ws-chart skeleton rounded-xl" aria-hidden /> });

type Section = "creator" | "brand" | "admin";
type TabKey = "overview" | "analytics" | "engagement" | "history" | "verification";

const CREATOR_STATUS: Record<Workspace["submission"]["status"], { label: string; tone: "neutral" | "blue" | "green" | "amber" | "red" }> = {
  SUBMITTED: { label: "Submitted", tone: "neutral" },
  UNDER_REVIEW: { label: "Under review", tone: "blue" },
  VERIFIED: { label: "Verified", tone: "blue" },
  APPROVED: { label: "Approved", tone: "green" },
  NEEDS_ATTENTION: { label: "Needs attention", tone: "amber" },
  REJECTED: { label: "Rejected", tone: "red" },
};

const PAYOUT: Record<string, string> = {
  AWAITING_APPROVAL: "After approval",
  TRACKING: "Tracking views",
  ACCRUING: "Earning, settles at close",
  PROCESSING: "Settled, being released",
  AVAILABLE: "In your wallet",
  ON_HOLD: "On hold",
  UNDER_REVIEW: "Paused during review",
  NOT_ELIGIBLE: "Not eligible",
};

const RISK: Record<string, string> = { LOW: "Low risk", MODERATE: "Moderate risk", HIGH: "High risk", INSUFFICIENT_DATA: "Not enough data", MANUAL_REVIEW: "Manual review" };
const STATE_WORD: Record<CheckState, string> = { PASSED: "Passed", FAILED: "Failed", WARNING: "Check", PENDING: "Pending", UNAVAILABLE: "Unavailable", NOT_APPLICABLE: "N/A" };
const STATE_ICON: Record<CheckState, typeof Check> = { PASSED: Check, FAILED: X, WARNING: AlertTriangle, PENDING: Clock, UNAVAILABLE: Minus, NOT_APPLICABLE: CircleDashed };

const REJECT_REASONS = [
  { value: "OFF_BRIEF", label: "Off brief" },
  { value: "MISSING_REQUIREMENT", label: "Missing hashtag or mention" },
  { value: "LOW_QUALITY", label: "Quality below the brief" },
  { value: "DUPLICATE_CONTENT", label: "Duplicate or reposted" },
  { value: "SUSPECTED_FRAUD", label: "Suspected view fraud" },
];
const REASON_LABEL: Record<string, string> = Object.fromEntries(REJECT_REASONS.map((reason) => [reason.value, reason.label]));

const RANGE_LABEL: Record<string, string> = { "24h": "24h", "7d": "7 days", "30d": "30 days", campaign: "All", custom: "Custom" };
const UNAVAILABLE_LABEL: Record<string, string> = { reach: "Reach", impressions: "Impressions", watchTime: "Watch time", retention: "Retention", trafficSources: "Traffic sources", geography: "Geography", demographics: "Demographics" };
const METRIC_ICON: Record<MetricName, typeof Eye> = { views: Eye, likes: Heart, comments: MessageCircle, shares: Share2, saves: ShieldCheck };

function useReducedMotion(): boolean {
  const [reduced, setReduced] = React.useState(false);
  React.useEffect(() => {
    const media = window.matchMedia("(prefers-reduced-motion: reduce)");
    const update = () => setReduced(media.matches);
    update();
    media.addEventListener("change", update);
    return () => media.removeEventListener("change", update);
  }, []);
  return reduced;
}

function freshnessText(freshness: Workspace["freshness"]): string {
  if (freshness.syncing) return "Refreshing";
  const at = freshness.lastReadingAt;
  if (!at) return "No readings yet";
  // "Live" is the server's word, and it only says it for a platform read in the last five minutes.
  if (freshness.state === "LIVE") return "Live";
  if (freshness.state === "RECENT") return `Updated ${relativeTime(at).toLowerCase()}`;
  return `Last reading ${relativeTime(at).toLowerCase()}`;
}

/* ------------------------------------------------------------------ */

export function SubmissionWorkspace({ id, section, backHref, backLabel }: { id: string; section: Section; backHref: string; backLabel: string }) {
  const params = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const reducedMotion = useReducedMotion();

  const query = useQuery({
    queryKey: ["submission", id, "workspace"],
    queryFn: () => api<Workspace>(`/submissions/${id}/workspace`),
    // Efficient polling: quick while a sync is running, slow otherwise. The browser never calls a platform.
    refetchInterval: (state) => (state.state.data?.freshness.syncing ? 3000 : 60_000),
    retry: (count, error) => !(error instanceof ApiError && [401, 403, 404].includes(error.status)) && count < 2,
  });
  const data = query.data;
  const reviewer = Boolean(data?.verification);

  const tabs: Array<{ value: TabKey; label: string }> = [
    { value: "overview", label: "Overview" },
    { value: "analytics", label: "Analytics" },
    { value: "engagement", label: "Engagement" },
    { value: "history", label: "History" },
    ...(reviewer ? [{ value: "verification" as const, label: "Verification" }] : []),
  ];
  // Overview is always where a post opens.
  const tab = tabs.find((entry) => entry.value === params.get("tab"))?.value ?? "overview";
  const setTab = (next: TabKey) => {
    const url = new URLSearchParams(params.toString());
    if (next === "overview") url.delete("tab");
    else url.set("tab", next);
    router.replace(`${pathname}${url.size ? `?${url}` : ""}`, { scroll: false });
  };

  const [queue, setQueue] = React.useState<ReturnType<typeof readQueue>>(null);
  React.useEffect(() => setQueue(readQueue(backHref, id)), [backHref, id]);
  const base = pathname.slice(0, pathname.lastIndexOf("/"));
  const go = React.useCallback((target: string | null) => target && router.push(`${base}/${target}`), [base, router]);
  React.useEffect(() => {
    if (!queue) return;
    const onKey = (event: KeyboardEvent) => {
      const element = event.target as HTMLElement | null;
      if (event.metaKey || event.ctrlKey || event.altKey || element?.closest("input, textarea, [contenteditable], [role='dialog'], [role='listbox'], [role='menu']")) return;
      if (event.key === "j") go(queue.next);
      else if (event.key === "k") go(queue.previous);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [queue, go]);

  const refresh = React.useCallback(
    () => Promise.all([queryClient.invalidateQueries({ queryKey: ["submission", id] }), queryClient.invalidateQueries({ queryKey: ["brand"] }), queryClient.invalidateQueries({ queryKey: ["admin", "submissions"] }), queryClient.invalidateQueries({ queryKey: ["submissions", "me"] })]),
    [queryClient, id],
  );

  const [syncing, setSyncing] = React.useState(false);
  const sync = async () => {
    setSyncing(true);
    try {
      const result = await api<{ status: string; message?: string }>(`/submissions/${id}/sync`, { method: "POST", body: "{}" });
      if (result.status === "NOT_CONNECTED") toast({ title: "Platform not connected", description: "Numbers for this platform are recorded by a reviewer.", tone: "info" });
      else if (result.status === "FAILED") toast({ title: "The platform did not answer", description: "Nothing changed. Try again shortly.", tone: "error" });
      else toast({ title: result.status === "QUEUED" ? "Refresh queued" : "Checked with the platform", tone: "success" });
      await refresh();
    } catch (cause) {
      toast({ title: cause instanceof ApiError ? cause.message : "Refresh failed", tone: "error" });
    } finally {
      setSyncing(false);
    }
  };

  if (query.isLoading) {
    return (
      <AppShell section={section} title="Submission">
        <div className="ws" aria-busy="true">
          <div className="skeleton rounded-2xl" style={{ aspectRatio: "9 / 16", maxHeight: "28rem" }} />
          <div className="grid content-start gap-3">
            <div className="skeleton h-7 w-2/3 rounded-lg" />
            <div className="skeleton h-4 w-1/3 rounded" />
            <div className="skeleton h-20 rounded-2xl" />
            <div className="skeleton h-48 rounded-2xl" />
          </div>
        </div>
      </AppShell>
    );
  }
  if (query.isError || !data) {
    const missing = query.error instanceof ApiError && query.error.status === 404;
    return (
      <AppShell section={section} title="Submission">
        <div className="empty2" role="alert">
          <p className="empty2-title">{missing ? "This submission is not available to you" : "This submission could not be loaded"}</p>
          {missing ? null : (
            <button type="button" className="cgrid-more" onClick={() => void query.refetch()}>
              Try again
            </button>
          )}
          <Link href={backHref} className="cgrid-more">
            {backLabel}
          </Link>
        </div>
      </AppShell>
    );
  }

  const { submission, campaign, creator, video } = data;
  const status = CREATOR_STATUS[submission.status];
  const landscape = video.orientation === "landscape";

  return (
    <div className="page page-wide">
      <nav className="ws-top" aria-label="Submission navigation">
        <Link href={backHref} className="ws-back">
          <ChevronLeft size={15} aria-hidden /> {backLabel}
        </Link>
        {queue ? (
          <span className="ws-step">
            {queue.position} of {queue.total}
            <Tip label="Previous · K">
              <button type="button" className="icon-button" aria-label="Previous submission" aria-disabled={!queue.previous} onClick={() => go(queue.previous)}>
                <ChevronLeft size={15} aria-hidden />
              </button>
            </Tip>
            <Tip label="Next · J">
              <button type="button" className="icon-button" aria-label="Next submission" aria-disabled={!queue.next} onClick={() => go(queue.next)}>
                <ChevronRight size={15} aria-hidden />
              </button>
            </Tip>
          </span>
        ) : null}
      </nav>

      <div className="ws" data-review={reviewer || undefined} data-landscape={landscape || undefined}>
        <section className="ws-video" aria-label="Video">
          <UniversalPlayer
            key={submission.id}
            platform={submission.platform}
            url={submission.url}
            state={video.state}
            embed={video.embed}
            posterUrl={video.posterUrl}
            title={video.title}
            author={video.author}
            durationSeconds={video.durationSeconds}
            orientation={video.orientation}
            onRetry={data.viewer.can.recheck && video.checkable ? () => void sync() : undefined}
            retrying={syncing || data.freshness.syncing}
          />
        </section>

        <section className="ws-main" aria-label="Content">
          <header className="ws-head">
            <h1>{campaign.title}</h1>
            <div className="ws-meta">
              <span className="ws-who">
                <span className="acell-avatar" aria-hidden>
                  {initials(creator.displayName)}
                </span>
                {creator.displayName}
                {creator.handle ? <span className="amuted">@{creator.handle.replace(/^@/, "")}</span> : null}
              </span>
              {reviewer ? <StatusBadge status={submission.reviewStatus} /> : <Badge tone={status.tone}>{status.label}</Badge>}
              {campaign.isDemo ? <Badge tone="neutral">Demo</Badge> : null}
              <span className="ws-fresh" data-state={data.freshness.state} role="status">
                {data.freshness.syncing ? <Loader2 size={12} className="animate-spin" aria-hidden /> : <i aria-hidden />}
                {freshnessText(data.freshness)}
              </span>
            </div>
          </header>

          <Segmented className="ws-tabs" size="sm" label="Sections" value={tab} onChange={setTab} options={tabs} />

          <div className="ws-pane" key={tab} role="region" aria-label={tabs.find((entry) => entry.value === tab)?.label}>
            {tab === "overview" ? <Overview data={data} onChanged={refresh} /> : null}
            {tab === "analytics" ? <Analytics id={id} animate={!reducedMotion} /> : null}
            {tab === "engagement" ? <Engagement id={id} data={data} animate={!reducedMotion} /> : null}
            {tab === "history" ? <History data={data} /> : null}
            {tab === "verification" && data.verification ? <VerificationDetail data={data} base={base} /> : null}
          </div>
        </section>

        {data.verification ? <ReviewPanel data={data} onChanged={refresh} onSync={sync} syncing={syncing} onNext={queue?.next ? () => go(queue.next) : undefined} /> : null}
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Overview                                                            */
/* ------------------------------------------------------------------ */

function MetricTile({ name, label, metric, sub }: { name: MetricName; label: string; metric: Metric; sub?: string }) {
  const Icon = METRIC_ICON[name];
  return (
    <div className="ws-tile">
      <span className="ws-tile-label">
        <Icon size={12} aria-hidden /> {label}
      </span>
      {metric.state === "MEASURED" ? (
        <Tip label={`${fullCount(metric.value)} · read ${relativeTime(metric.observedAt).toLowerCase()}`}>
          <span className="ws-tile-value" tabIndex={0}>
            {compactCount(metric.value)}
          </span>
        </Tip>
      ) : (
        // An unmeasured number is shown as unmeasured. It is never drawn as 0.
        <span className="ws-tile-value" data-empty>
          <span aria-hidden>—</span>
          <span className="sr-only">Not available</span>
        </span>
      )}
      <span className="ws-tile-sub">{metric.state === "MEASURED" ? (sub ?? "") : "Not available"}</span>
    </div>
  );
}

function Overview({ data, onChanged }: { data: Workspace; onChanged: () => Promise<unknown> }) {
  const { submission, metrics, engagement, earnings, campaign, clarification, viewer } = data;
  const creator = viewer.role === "creator";
  const decision = submission.lastDecision;
  const verifiedBy = metrics.source === "API" ? "From platform" : metrics.source === "MANUAL" ? "Reviewer verified" : "";

  return (
    <>
      {clarification.thread.length > 0 && (clarification.open || !creator) ? <Clarification data={data} onChanged={onChanged} /> : null}

      {creator && submission.status === "REJECTED" && decision ? (
        <div className="ws-callout" data-tone="danger">
          <span className="ws-callout-title">
            <X size={14} aria-hidden /> {decision.reasonCode ? (REASON_LABEL[decision.reasonCode] ?? humanize(decision.reasonCode)) : "Not accepted"}
          </span>
          {decision.note ? <p>{decision.note}</p> : null}
          <p className="ws-hint">A post can be submitted once. If you think this is a mistake, reply from your inbox or contact support with this post&rsquo;s link.</p>
        </div>
      ) : null}

      <div className="ws-tiles">
        <MetricTile name="views" label="Views" metric={metrics.views} sub={verifiedBy} />
        <MetricTile name="likes" label="Likes" metric={metrics.likes} />
        <MetricTile name="comments" label="Comments" metric={metrics.comments} />
        <MetricTile name="shares" label="Shares" metric={metrics.shares} />
        <div className="ws-tile">
          <span className="ws-tile-label">
            <Percent size={12} aria-hidden /> Engagement
            <InfoTip label="Likes, comments, shares and saves that were measured, divided by views." size={12} />
          </span>
          {engagement.ratePercent !== null ? (
            <span className="ws-tile-value">{engagement.ratePercent}%</span>
          ) : (
            <span className="ws-tile-value" data-empty>
              <span aria-hidden>—</span>
              <span className="sr-only">Not available</span>
            </span>
          )}
          <span className="ws-tile-sub">{engagement.ratePercent !== null ? "Of views" : engagement.reason === "ZERO_VIEWS" ? "No views yet" : "Not available"}</span>
        </div>
      </div>

      <div className="ws-section">
        <div className="ws-section-body">
          <Facts
            items={[
              ["Platform", <span key="p" className="acell" style={{ justifyContent: "flex-end" }}><PlatformIcon platform={submission.platform} size={13} tone /> {PLATFORM_NAMES[submission.platform] ?? submission.platform}</span>],
              ["Published", submission.publishedAt ? formatDate(submission.publishedAt) : "Not recorded yet"],
              ["Submitted", formatDate(submission.submittedAt)],
              ["Review", creator ? CREATOR_STATUS[submission.status].label : humanize(submission.reviewStatus)],
              // Settled plus what the next settlement would allocate for verified views. Never a projection.
              ["Approved earnings", <span key="e" className="tabular-nums">{rupees(earnings.approvedMinor)}</span>],
              ["Payout", PAYOUT[earnings.payoutStatus] ?? humanize(earnings.payoutStatus)],
              ["Numbers come from", data.freshness.statsSource === "PLATFORM" ? "The platform, synced by Zesk" : "A reviewer, with evidence"],
            ]}
          />
        </div>
      </div>

      {data.video.title || submission.caption ? (
        <div className="ws-section">
          <div className="ws-section-head">
            <h2>Caption</h2>
          </div>
          <div className="ws-section-body">
            <p className="ws-hint" style={{ color: "var(--text)" }}>
              {submission.caption ?? data.video.title}
            </p>
          </div>
        </div>
      ) : null}

      {campaign.requirements.length > 0 || campaign.requiredTags.length > 0 ? (
        <div className="ws-section">
          <div className="ws-section-head">
            <h2>Brief</h2>
            <Link href={`/campaigns/${campaign.slug}`} className="cgrid-more">
              Campaign
            </Link>
          </div>
          <div className="ws-section-body">
            <ul className="reqs-list">
              {campaign.requirements.map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ul>
            {campaign.requiredTags.length > 0 ? (
              <p className="reqs-tags mt-2">
                {campaign.requiredTags.map((tag) => (
                  <code key={tag}>{tag}</code>
                ))}
              </p>
            ) : null}
          </div>
        </div>
      ) : null}
    </>
  );
}

function Clarification({ data, onChanged }: { data: Workspace; onChanged: () => Promise<unknown> }) {
  const [body, setBody] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const creator = data.viewer.role === "creator";
  const canReply = data.viewer.can.reply && data.clarification.open;

  const send = async () => {
    setBusy(true);
    setError(null);
    try {
      await api(`/submissions/${data.submission.id}/clarification-reply`, { method: "POST", body: JSON.stringify({ body: body.trim() }) });
      setBody("");
      await onChanged();
    } catch (cause) {
      setError(cause instanceof ApiError ? cause.message : "Your reply was not sent.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="ws-callout" data-tone={data.clarification.open ? undefined : "info"}>
      <span className="ws-callout-title">
        <MessageCircle size={14} aria-hidden /> {data.clarification.open ? (creator ? "A reviewer has a question" : "Waiting for the creator") : "Question answered"}
      </span>
      <ul className="ws-thread">
        {data.clarification.thread.map((entry) => {
          const mine = (entry.kind === "CLARIFICATION_REPLY") === creator;
          return (
            <li key={entry.id} data-mine={mine || undefined}>
              {entry.body}
              <small>
                {entry.kind === "CLARIFICATION_REPLY" ? (creator ? "You" : "Creator") : creator ? "Reviewer" : "Reviewer"} · {relativeTime(entry.createdAt)}
              </small>
            </li>
          );
        })}
      </ul>
      {canReply ? (
        <form
          className="grid gap-2"
          onSubmit={(event) => {
            event.preventDefault();
            void send();
          }}
        >
          <Textarea aria-label="Your reply" rows={2} className="min-h-0" value={body} maxLength={1000} placeholder="Reply to the reviewer" onChange={(event) => setBody(event.target.value)} />
          {error ? (
            <p role="alert" className="wiz-error">
              {error}
            </p>
          ) : null}
          <div className="flex justify-end">
            <Button type="submit" variant="primary" size="sm" disabled={busy || body.trim().length < 3}>
              {busy ? <Loader2 aria-hidden className="animate-spin" /> : null} Send reply
            </Button>
          </div>
        </form>
      ) : null}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Analytics and engagement                                            */
/* ------------------------------------------------------------------ */

function useAnalytics(id: string) {
  const [range, setRange] = React.useState<string>("campaign");
  const [custom, setCustom] = React.useState<{ from: string; to: string }>({ from: "", to: "" });
  const customReady = range !== "custom" || (custom.from !== "" && custom.to !== "" && custom.from < custom.to);
  const search = new URLSearchParams({ range });
  if (range === "custom" && customReady) {
    search.set("from", new Date(`${custom.from}T00:00:00`).toISOString());
    search.set("to", new Date(`${custom.to}T23:59:59`).toISOString());
  }
  const query = useQuery({
    queryKey: ["submission", id, "analytics", range, range === "custom" ? custom : null],
    queryFn: () => api<SubmissionAnalytics>(`/submissions/${id}/analytics?${search}`),
    enabled: customReady,
    placeholderData: (previous) => previous,
  });
  return { query, range, setRange, custom, setCustom };
}

function RangePicker({ state }: { state: ReturnType<typeof useAnalytics> }) {
  const ranges = state.query.data?.ranges ?? [];
  // Only ranges the stored readings actually cover are offered.
  const options = ranges.filter((entry) => entry.available).map((entry) => ({ value: entry.key as string, label: RANGE_LABEL[entry.key] ?? entry.key }));
  if (options.length < 2) return null;
  return (
    <div className="flex flex-wrap items-center gap-2">
      <Segmented size="sm" label="Time range" value={state.range} onChange={state.setRange} options={options} />
      {state.range === "custom" ? (
        <span className="flex items-center gap-1.5">
          <Input type="date" aria-label="From" className="h-8 w-36 text-xs" value={state.custom.from} max={state.custom.to || undefined} onChange={(event) => state.setCustom({ ...state.custom, from: event.target.value })} />
          <Input type="date" aria-label="To" className="h-8 w-36 text-xs" value={state.custom.to} min={state.custom.from || undefined} onChange={(event) => state.setCustom({ ...state.custom, to: event.target.value })} />
        </span>
      ) : null}
    </div>
  );
}

function Growth({ growth }: { growth: { delta: string; percent: number | null } | null }) {
  if (!growth) return null;
  const delta = Number(growth.delta);
  const Icon = delta > 0 ? ArrowUpRight : delta < 0 ? ArrowDownRight : Minus;
  return (
    <span className="ws-delta" data-up={delta > 0 || undefined} data-down={delta < 0 || undefined}>
      <Icon size={12} aria-hidden />
      {delta > 0 ? "+" : ""}
      {compactCount(Math.abs(delta))}
      {growth.percent !== null && Math.abs(growth.percent) < 1000 ? ` (${growth.percent > 0 ? "+" : ""}${growth.percent}%)` : ""}
      <span className="sr-only">{delta > 0 ? "increase" : delta < 0 ? "decrease" : "no change"} in this range</span>
    </span>
  );
}

function merge(series: Record<string, Array<{ at: string; value: number }>>): Array<Record<string, number | null>> {
  const rows = new Map<number, Record<string, number | null>>();
  for (const [key, points] of Object.entries(series)) {
    for (const point of points) {
      const t = Date.parse(point.at);
      rows.set(t, { ...(rows.get(t) ?? { t }), [key]: point.value });
    }
  }
  return [...rows.values()].sort((a, b) => (a["t"] ?? 0) - (b["t"] ?? 0));
}

function ChartSection({ title, tip, head, data, series, animate, summary, rows }: { title: string; tip?: string; head?: React.ReactNode; data: Array<Record<string, number | null>>; series: TrendSeries[]; animate: boolean; summary: string; rows: Array<[string, string]> }) {
  return (
    <div className="ws-section">
      <div className="ws-section-head">
        <div className="os-headrow">
          <h2>{title}</h2>
          {tip ? <InfoTip label={tip} /> : null}
        </div>
        {head}
      </div>
      <div className="ws-section-body">
        {data.length >= 2 ? (
          <>
            <TrendChart data={data} series={series} animate={animate} label={summary} />
            <table className="sr-only">
              <caption>{title}</caption>
              <tbody>
                {rows.map(([when, value]) => (
                  <tr key={when}>
                    <th scope="row">{when}</th>
                    <td>{value}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </>
        ) : (
          <p className="ws-empty">
            <b>{data.length === 1 ? "One reading so far" : "No readings in this range"}</b>
            A trend appears once there are two.
          </p>
        )}
      </div>
    </div>
  );
}

const when = (iso: string) => new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" }).format(new Date(iso));

function Analytics({ id, animate }: { id: string; animate: boolean }) {
  const state = useAnalytics(id);
  const data = state.query.data;
  if (state.query.isLoading) return <div className="skeleton h-64 rounded-2xl" aria-busy="true" />;
  if (state.query.isError || !data) return <LoadError onRetry={() => void state.query.refetch()} />;

  const views = data.metrics.views;
  const hasEngagement = data.engagement.length >= 2;
  return (
    <>
      <RangePicker state={state} />
      <ChartSection
        title="Views"
        tip="Each point is a verified reading. Nothing is filled in between."
        head={<Growth growth={views.growth} />}
        data={merge({ views: views.points })}
        series={[{ key: "views", label: "Views", color: "var(--accent)" }]}
        animate={animate}
        summary={views.points.length >= 2 ? `Verified views rose from ${fullCount(views.points[0]!.value)} to ${fullCount(views.points.at(-1)!.value)} across ${views.points.length} readings.` : "Views"}
        rows={views.points.map((point) => [when(point.at), `${fullCount(point.value)} views`])}
      />
      {hasEngagement ? (
        <ChartSection
          title="Views and engagement"
          tip={data.formula}
          data={merge({ views: views.points, rate: data.engagement.map((entry) => ({ at: entry.at, value: entry.ratePercent })) })}
          series={[
            { key: "views", label: "Views", color: "var(--accent)" },
            { key: "rate", label: "Engagement", color: "var(--info-text)", axis: "right", kind: "line", format: (value) => `${value}%` },
          ]}
          animate={animate}
          summary="Verified views with engagement rate at each reading where both were measured."
          rows={data.engagement.map((entry) => [when(entry.at), `${entry.ratePercent}% engagement`])}
        />
      ) : null}
      {data.earnings.length > 0 ? (
        <ChartSection
          title="Settled earnings"
          tip="Amounts posted to the ledger at each settlement."
          data={data.earnings.length === 1 ? [] : data.earnings.map((entry) => ({ t: Date.parse(entry.at), settled: Number(entry.settledMinor) / 100 }))}
          series={[{ key: "settled", label: "Settled", color: "var(--success-text)", format: (value) => `₹${compactCount(value)}` }]}
          animate={animate}
          summary="Settled earnings over time."
          rows={data.earnings.map((entry) => [when(entry.at), rupees(entry.settledMinor)])}
        />
      ) : null}
      <div className="ws-section">
        <div className="ws-section-head">
          <div className="os-headrow">
            <h2>Not available</h2>
            <InfoTip label="These come from each platform's analytics API with the creator's permission. No platform is connected, so Zesk shows nothing rather than guess." />
          </div>
        </div>
        <div className="ws-section-body">
          <p className="ws-chips">
            {data.unavailable.map((key) => (
              <span key={key} className="ws-chip">
                <Minus size={10} aria-hidden /> {UNAVAILABLE_LABEL[key] ?? humanize(key)}
              </span>
            ))}
          </p>
        </div>
      </div>
    </>
  );
}

function Engagement({ id, data, animate }: { id: string; data: Workspace; animate: boolean }) {
  const state = useAnalytics(id);
  const analytics = state.query.data;
  const { metrics, engagement } = data;
  const total = engagement.interactions;
  const kinds: Array<[MetricName, string]> = [["likes", "Likes"], ["comments", "Comments"], ["shares", "Shares"], ["saves", "Saves"]];

  return (
    <>
      <RangePicker state={state} />
      <div className="ws-tiles">
        {kinds.map(([name, label]) => (
          <MetricTile key={name} name={name} label={label} metric={metrics[name]} />
        ))}
        <div className="ws-tile">
          <span className="ws-tile-label">Total</span>
          <span className="ws-tile-value" data-empty={total === null || undefined}>
            {total !== null ? compactCount(total) : "—"}
          </span>
          <span className="ws-tile-sub">{total !== null ? `Sum of ${engagement.basis.join(", ")}` : "Not available"}</span>
        </div>
        <div className="ws-tile">
          <span className="ws-tile-label">
            Rate <InfoTip label={analytics?.formula ?? "Interactions that were measured, divided by views, times 100."} size={12} />
          </span>
          <span className="ws-tile-value" data-empty={engagement.ratePercent === null || undefined}>
            {engagement.ratePercent !== null ? `${engagement.ratePercent}%` : "—"}
          </span>
          <span className="ws-tile-sub">{engagement.ratePercent !== null ? "Interactions ÷ views" : engagement.reason === "ZERO_VIEWS" ? "No views yet" : "Not available"}</span>
        </div>
      </div>

      {engagement.basis.length > 0 && engagement.basis.length < 4 ? (
        <p className="ws-hint">
          Counted: {engagement.basis.join(", ")}. Compare this rate only with posts measured the same way.
        </p>
      ) : null}

      {state.query.isError ? (
        <LoadError onRetry={() => void state.query.refetch()} />
      ) : analytics ? (
        engagement.basis.length === 0 ? (
          <div className="ws-section">
            <p className="ws-empty">
              <b>No engagement readings</b>
              {data.freshness.statsSource === "PLATFORM" ? "They arrive with the next platform sync." : "A reviewer records likes, comments and shares with evidence. This platform is not connected."}
            </p>
          </div>
        ) : (
          <>
            <ChartSection
              title="Interactions"
              data={merge(Object.fromEntries(kinds.filter(([name]) => analytics.metrics[name].available).map(([name]) => [name, analytics.metrics[name].points])))}
              series={kinds.filter(([name]) => analytics.metrics[name].available).map(([name, label], index) => ({ key: name, label, color: ["var(--accent)", "var(--info-text)", "var(--success-text)", "var(--warning-text)"][index]!, kind: "line" as const }))}
              animate={animate}
              summary="Likes, comments, shares and saves at each reading."
              rows={kinds.flatMap(([name, label]) => analytics.metrics[name].points.map((point): [string, string] => [`${label}, ${when(point.at)}`, fullCount(point.value)]))}
              head={
                <span className="flex gap-2">
                  {kinds.map(([name]) => (analytics.metrics[name].growth ? <Growth key={name} growth={analytics.metrics[name].growth} /> : null))}
                </span>
              }
            />
            <ChartSection
              title="Engagement rate"
              tip={analytics.formula}
              data={analytics.engagement.map((entry) => ({ t: Date.parse(entry.at), rate: entry.ratePercent }))}
              series={[{ key: "rate", label: "Rate", color: "var(--info-text)", format: (value) => `${value}%` }]}
              animate={animate}
              summary="Engagement rate at each reading where views and interactions were both measured."
              rows={analytics.engagement.map((entry) => [when(entry.at), `${entry.ratePercent}%`])}
            />
          </>
        )
      ) : (
        <div className="skeleton h-56 rounded-2xl" aria-busy="true" />
      )}
    </>
  );
}

function LoadError({ onRetry }: { onRetry: () => void }) {
  return (
    <div className="empty2" role="alert">
      <p className="empty2-title">This did not load</p>
      <button type="button" className="cgrid-more" onClick={onRetry}>
        Try again
      </button>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* History                                                             */
/* ------------------------------------------------------------------ */

function History({ data }: { data: Workspace }) {
  return (
    <div className="ws-section">
      <div className="ws-section-body">
        <ol className="ws-timeline">
          {data.history.map((entry, index) => (
            <li key={`${entry.at}-${index}`} data-kind={entry.kind}>
              <b>{entry.title}</b>
              <time dateTime={entry.at}>{when(entry.at)}</time>
              {entry.detail ? <p>{entry.detail}</p> : null}
            </li>
          ))}
        </ol>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Verification: right panel and detail tab                            */
/* ------------------------------------------------------------------ */

function CheckRow({ check, defaultOpen = false }: { check: CheckItem; defaultOpen?: boolean }) {
  const Icon = STATE_ICON[check.state];
  return (
    <details className="ws-check" data-state={check.state} open={defaultOpen || undefined}>
      <summary>
        <span className="ws-state" data-state={check.state} aria-hidden>
          <Icon size={10} strokeWidth={3} />
        </span>
        <span className="ws-check-name">{check.title}</span>
        <span className="ws-check-state">{STATE_WORD[check.state]}</span>
        <ChevronRight size={12} aria-hidden className="ws-check-chevron" />
      </summary>
      <div className="ws-evidence">
        <p>{check.detail}</p>
        {check.evidence.length > 0 ? (
          <dl>
            {check.evidence.map(([label, value]) => (
              <React.Fragment key={label}>
                <dt>{label}</dt>
                <dd>{/^\d{4}-\d\d-\d\dT/.test(value) ? when(value) : value}</dd>
              </React.Fragment>
            ))}
          </dl>
        ) : null}
      </div>
    </details>
  );
}

function Signals({ data }: { data: Workspace }) {
  const risk = data.verification?.risk;
  if (!risk) return <p className="ws-hint">Not assessed yet.</p>;
  return (
    <>
      {risk.signals.map((signal) => (
        <div key={signal.key} className="ws-signal" data-severity={signal.severity}>
          <span className="ws-signal-title">
            <AlertTriangle size={13} aria-hidden /> {signal.summary}
          </span>
          {signal.evidence.length > 0 ? (
            <div className="ws-evidence" style={{ margin: 0 }}>
              <dl>
                {signal.evidence.map(([label, value]) => (
                  <React.Fragment key={label}>
                    <dt>{label}</dt>
                    <dd>{/^\d{4}-\d\d-\d\dT/.test(value) ? when(value) : value}</dd>
                  </React.Fragment>
                ))}
              </dl>
            </div>
          ) : null}
        </div>
      ))}
      <p className="ws-hint">{risk.recommendation}</p>
      {risk.missing.length > 0 ? (
        <p className="ws-chips" aria-label="Evidence not available">
          {risk.missing.map((item) => (
            <span key={item} className="ws-chip">
              <Minus size={10} aria-hidden /> {item}
            </span>
          ))}
        </p>
      ) : null}
    </>
  );
}

type ActionKind = "reject" | "hold" | "release" | "clarify" | "escalate" | "closeEscalation" | "override" | "metrics" | "approve";

function ReviewPanel({ data, onChanged, onSync, syncing, onNext }: { data: Workspace; onChanged: () => Promise<unknown>; onSync: () => Promise<void>; syncing: boolean; onNext?: (() => void) | undefined }) {
  const verification = data.verification!;
  const { submission, viewer } = data;
  const { toast } = useToast();
  const [action, setAction] = React.useState<ActionKind | null>(null);
  const [noteText, setNoteText] = React.useState("");
  const [noteBusy, setNoteBusy] = React.useState(false);
  const id = submission.id;
  const risk = verification.risk;
  const open = ["PENDING_REVIEW", "VERIFICATION_REQUIRED"].includes(submission.reviewStatus);
  const decidable = submission.reviewStatus === "PENDING_REVIEW" && viewer.can.review;
  const attention = verification.checks.filter((check) => check.state === "FAILED" || check.state === "WARNING");

  const run = async (path: string, body: object, done: string, advance = false) => {
    await api(path, { method: "POST", body: JSON.stringify(body) });
    toast({ title: done, tone: "success" });
    await onChanged();
    if (advance) onNext?.();
  };
  const v = { expectedVersion: submission.version };

  const more: Array<MenuAction | "separator"> = [];
  if (open && viewer.can.hold && !verification.hold) more.push({ label: "Hold for review", icon: <Clock size={14} />, onSelect: () => setAction("hold") });
  if (verification.hold?.releasable) more.push({ label: "Release hold", icon: <Check size={14} />, onSelect: () => setAction("release") });
  if (open && viewer.can.clarify) more.push({ label: "Ask the creator", icon: <MessageCircle size={14} />, onSelect: () => setAction("clarify") });
  if (viewer.can.escalate && !verification.escalatedAt) more.push({ label: "Escalate to Zesk", icon: <ArrowUpRight size={14} />, onSelect: () => setAction("escalate") });
  if (viewer.role === "admin" && viewer.can.hold && verification.escalatedAt) more.push({ label: "Close escalation", icon: <Check size={14} />, onSelect: () => setAction("closeEscalation") });
  if (viewer.can.recordMetrics && submission.verificationStatus === "VERIFIED" && !["REJECTED", "INVALIDATED", "WITHDRAWN"].includes(submission.reviewStatus)) more.push({ label: "Record metrics", icon: <Eye size={14} />, onSelect: () => setAction("metrics") });
  if (viewer.can.override && (submission.reviewStatus === "REJECTED" || ["APPROVED", "PENDING_REVIEW", "VERIFICATION_REQUIRED"].includes(submission.reviewStatus))) {
    if (more.length > 0) more.push("separator");
    more.push({ label: submission.reviewStatus === "REJECTED" ? "Reopen for review" : "Invalidate", icon: <ShieldCheck size={14} />, onSelect: () => setAction("override"), destructive: submission.reviewStatus !== "REJECTED" });
  }

  const addNote = async () => {
    setNoteBusy(true);
    try {
      await api(`/submissions/${id}/notes`, { method: "POST", body: JSON.stringify({ body: noteText.trim() }) });
      setNoteText("");
      await onChanged();
    } catch (cause) {
      toast({ title: cause instanceof ApiError ? cause.message : "The note was not saved", tone: "error" });
    } finally {
      setNoteBusy(false);
    }
  };

  const simple: Partial<Record<ActionKind, { title: string; description: string; confirm: string; label: string; min: number; placeholder?: string; destructive?: boolean; go: (reason: string) => Promise<unknown> }>> = {
    hold: { title: "Hold this post", description: "It cannot be approved until the hold is released. The creator is not notified.", confirm: "Hold", label: "Reason", min: 5, go: (reason) => run(`/submissions/${id}/hold`, { ...v, reason }, "On hold") },
    clarify: { title: "Ask the creator", description: "The creator sees this question and can reply. The post stays in review.", confirm: "Send question", label: "Question", min: 10, placeholder: "What do you need to know?", go: (reason) => run(`/submissions/${id}/clarify`, { ...v, reason }, "Question sent") },
    escalate: { title: "Escalate to Zesk", description: "The Zesk team reviews the evidence. Nothing about the post's earnings changes by itself.", confirm: "Escalate", label: "What should Zesk look at?", min: 10, go: (reason) => run(`/submissions/${id}/escalate`, { ...v, reason }, "Sent to Zesk") },
    closeEscalation: { title: "Close escalation", description: "The brand sees what you write here.", confirm: "Close", label: "What was found", min: 5, go: (reason) => run(`/admin/submissions/${id}/escalation/close`, { ...v, reason }, "Escalation closed") },
    override:
      submission.reviewStatus === "REJECTED"
        ? { title: "Reopen for review", description: "The rejection is reversed and the post returns to the queue. This is recorded with your name.", confirm: "Reopen", label: "Reason, shown to the creator", min: 10, go: (reason) => run(`/admin/submissions/${id}/override`, { ...v, action: "REOPEN", reason }, "Reopened") }
        : { title: "Invalidate this post", description: "It is removed from the campaign and stops earning. Posts with settled earnings cannot be invalidated here. This is recorded with your name.", confirm: "Invalidate", label: "Reason, shown to the creator", min: 10, destructive: true, go: (reason) => run(`/admin/submissions/${id}/override`, { ...v, action: "INVALIDATE", reason }, "Invalidated") },
  };
  const dialog = action ? simple[action] : undefined;

  return (
    <aside className="ws-side" aria-label="Verification and review">
      <div className="ws-side-scroll">
        <div className="ws-side-block">
          <div className="ws-side-title">
            <span>Verification</span>
            {viewer.can.recheck ? (
              <Tip label={risk ? `Checked ${relativeTime(risk.checkedAt).toLowerCase()}. Recheck now.` : "Check now"}>
                <button type="button" className="icon-button" style={{ width: "var(--control-h-xs)", height: "var(--control-h-xs)" }} aria-label="Recheck" disabled={syncing} onClick={() => void onSync()}>
                  <RefreshCw size={13} aria-hidden className={syncing || data.freshness.syncing ? "animate-spin" : undefined} />
                </button>
              </Tip>
            ) : null}
          </div>
          <div className="ws-summary">
            <StatusBadge status={verification.status} />
            {risk ? (
              <Tip label="Decision support from recorded data. It does not identify bots and is not proof.">
                <span className="ws-risk" data-level={risk.classification} tabIndex={0}>
                  {RISK[risk.classification] ?? humanize(risk.classification)}
                </span>
              </Tip>
            ) : null}
          </div>
          <p className="ws-counts">
            <span>
              <b>{verification.passed}</b> passed
            </span>
            <span>
              <b>{verification.attention}</b> need attention
            </span>
            <span>
              <b>{verification.checks.length - verification.passed - verification.attention}</b> other
            </span>
          </p>
          {verification.hold ? (
            <div className="ws-callout">
              <span className="ws-callout-title">
                <Clock size={13} aria-hidden /> On hold {verification.hold.by === "ZESK" ? "by Zesk" : ""} · {relativeTime(verification.hold.at)}
              </span>
              {verification.hold.reason ? <p>{verification.hold.reason}</p> : null}
            </div>
          ) : null}
          {verification.escalatedAt ? (
            <div className="ws-callout" data-tone="info">
              <span className="ws-callout-title">
                <ArrowUpRight size={13} aria-hidden /> With Zesk · {relativeTime(verification.escalatedAt)}
              </span>
            </div>
          ) : null}
          {verification.openCase ? (
            <div className="ws-callout" data-tone="danger">
              <span className="ws-callout-title">
                <AlertTriangle size={13} aria-hidden /> Open case: earnings paused
              </span>
            </div>
          ) : null}
        </div>

        <div className="ws-side-block">
          <div className="ws-side-title">
            <span>Checks</span>
            <small>{verification.checks.length}</small>
          </div>
          {verification.checks.length > 0 ? (
            <div className="ws-checks">
              {verification.checks.map((check) => (
                <CheckRow key={check.key} check={check} />
              ))}
            </div>
          ) : (
            <p className="ws-hint">Not checked yet. Use recheck.</p>
          )}
        </div>

        <div className="ws-side-block">
          <div className="ws-side-title">
            <span>Risk</span>
            {risk ? <small>{risk.ruleVersion}</small> : null}
          </div>
          <Signals data={data} />
        </div>

        <div className="ws-side-block">
          <div className="ws-side-title">
            <span className="os-headrow">
              Budget impact <InfoTip label="Approval is a content decision. Money is allocated at settlement, from verified views, and never beyond the budget." size={12} />
            </span>
          </div>
          <Facts
            items={[
              ["This post, at next settlement", verification.budget.thisPostAccruedMinor !== null ? <span key="a" className="tabular-nums">{rupees(verification.budget.thisPostAccruedMinor)}</span> : "Counts once approved"],
              ["Per-post cap", verification.budget.perSubmissionCapMinor ? <span key="c" className="tabular-nums">{rupees(verification.budget.perSubmissionCapMinor)}</span> : "None"],
              ["Budget left", <span key="b" className="tabular-nums">{rupees(verification.budget.remainingMinor)}</span>],
            ]}
          />
        </div>

        <div className="ws-side-block">
          <div className="ws-side-title">
            <span className="os-headrow">
              Notes <InfoTip label={viewer.role === "admin" ? "Your notes stay inside Zesk. Brand notes are shown too." : "Internal to your workspace and Zesk. The creator never sees these."} size={12} />
            </span>
          </div>
          {verification.notes.length > 0 ? (
            <ul className="ws-notes">
              {verification.notes.map((entry) => (
                <li key={entry.id}>
                  <span>{entry.body}</span>
                  <small>
                    {entry.kind === "NOTE" ? "" : `${humanize(entry.kind)} · `}
                    {entry.author}
                    {entry.audience === "ADMIN" ? " · Zesk only" : ""} · {relativeTime(entry.createdAt)}
                  </small>
                </li>
              ))}
            </ul>
          ) : null}
          {viewer.can.note ? (
            <form
              className="ws-note-form"
              onSubmit={(event) => {
                event.preventDefault();
                if (noteText.trim().length >= 2) void addNote();
              }}
            >
              <Input aria-label="Add an internal note" placeholder="Add a note" value={noteText} maxLength={2000} onChange={(event) => setNoteText(event.target.value)} />
              <Button type="submit" variant="outline" size="sm" disabled={noteBusy || noteText.trim().length < 2}>
                Add
              </Button>
            </form>
          ) : null}
        </div>
      </div>

      {decidable || more.length > 0 ? (
        <div className="ws-actions">
          {decidable ? (
            <>
              <Button variant="outline" size="sm" onClick={() => setAction("reject")}>
                Reject
              </Button>
              <Button variant="primary" size="sm" disabled={Boolean(verification.hold)} onClick={() => setAction("approve")}>
                Approve
              </Button>
            </>
          ) : (
            <span className="ws-hint" style={{ flex: 1 }}>
              {submission.reviewStatus === "VERIFICATION_REQUIRED" ? "Waiting for views to be verified." : humanize(submission.reviewStatus)}
            </span>
          )}
          {more.length > 0 ? (
            <ActionMenu
              label="More review actions"
              actions={more}
              trigger={
                <button type="button" className="icon-button ws-actions-more" aria-label="More actions">
                  <MoreHorizontal size={15} aria-hidden />
                </button>
              }
            />
          ) : null}
        </div>
      ) : null}

      <ConfirmDialog
        open={action === "approve"}
        onClose={() => setAction(null)}
        title="Approve this post"
        description={
          attention.length > 0
            ? `${attention.length} check${attention.length === 1 ? "" : "s"} need attention: ${attention.map((check) => check.title).join(", ")}. Approving starts tracking; payment follows settlement.`
            : "Approving starts tracking. Payment follows settlement, from verified views."
        }
        confirmLabel="Approve"
        onConfirm={() => run(`/submissions/${id}/approve`, v, "Approved", true)}
      />
      <ConfirmDialog open={action === "release"} onClose={() => setAction(null)} title="Release the hold" description="The post returns to the review queue." confirmLabel="Release" onConfirm={() => run(`/submissions/${id}/release`, v, "Hold released")} />
      {dialog ? (
        <ConfirmDialog
          open
          onClose={() => setAction(null)}
          title={dialog.title}
          description={dialog.description}
          confirmLabel={dialog.confirm}
          destructive={dialog.destructive ?? false}
          reason={{ label: dialog.label, minLength: dialog.min, ...(dialog.placeholder ? { placeholder: dialog.placeholder } : {}) }}
          onConfirm={dialog.go}
        />
      ) : null}
      <RejectDialog open={action === "reject"} onClose={() => setAction(null)} onConfirm={(reasonCode, note) => run(`/submissions/${id}/reject`, { ...v, reasonCode, note }, "Rejected", true)} />
      <MetricsDialog open={action === "metrics"} onClose={() => setAction(null)} onConfirm={(body) => run(`/admin/submissions/${id}/metrics`, body, "Reading recorded")} />
    </aside>
  );
}

function RejectDialog({ open, onClose, onConfirm }: { open: boolean; onClose: () => void; onConfirm: (reasonCode: string, note: string) => Promise<unknown> }) {
  const [reasonCode, setReasonCode] = React.useState("OFF_BRIEF");
  const [note, setNote] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  React.useEffect(() => {
    if (open) {
      setReasonCode("OFF_BRIEF");
      setNote("");
      setError(null);
      setBusy(false);
    }
  }, [open]);
  const submit = async () => {
    setBusy(true);
    setError(null);
    try {
      await onConfirm(reasonCode, note.trim());
      onClose();
    } catch (cause) {
      setError(cause instanceof ApiError ? cause.message : "That did not go through. Nothing was changed.");
    } finally {
      setBusy(false);
    }
  };
  return (
    <Dialog open={open} onOpenChange={(next) => (!next && !busy ? onClose() : undefined)}>
      <DialogContent className="max-w-sm">
        <DialogTitle>Reject this post</DialogTitle>
        <DialogDescription>The creator sees the reason and your note. A rejected post earns nothing.</DialogDescription>
        <div className="ws-form">
          <div>
            <Label id="reject-reason-label">Reason</Label>
            <Listbox aria-labelledby="reject-reason-label" value={reasonCode} onValueChange={setReasonCode} options={REJECT_REASONS} />
          </div>
          <div>
            <Label htmlFor="reject-note">Note for the creator</Label>
            <Textarea id="reject-note" rows={3} className="min-h-0" value={note} maxLength={1000} placeholder="What was wrong, in plain words" onChange={(event) => setNote(event.target.value)} />
          </div>
          {error ? (
            <p role="alert" className="wiz-error">
              {error}
            </p>
          ) : null}
        </div>
        <div className="mt-5 flex justify-end gap-2">
          <Button type="button" variant="ghost" size="sm" disabled={busy} onClick={onClose}>
            Cancel
          </Button>
          <Button type="button" variant="danger" size="sm" disabled={busy || note.trim().length < 3} onClick={() => void submit()}>
            {busy ? <Loader2 aria-hidden className="animate-spin" /> : null} Reject
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

const METRIC_FIELDS: Array<[MetricName, string]> = [["views", "Views"], ["likes", "Likes"], ["comments", "Comments"], ["shares", "Shares"], ["saves", "Saves"]];

function MetricsDialog({ open, onClose, onConfirm }: { open: boolean; onClose: () => void; onConfirm: (body: Record<string, string | number>) => Promise<unknown> }) {
  const [values, setValues] = React.useState<Record<string, string>>({});
  const [evidenceUrl, setEvidenceUrl] = React.useState("");
  const [note, setNote] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  React.useEffect(() => {
    if (open) {
      setValues({});
      setEvidenceUrl("");
      setNote("");
      setError(null);
      setBusy(false);
    }
  }, [open]);
  const filled = METRIC_FIELDS.filter(([name]) => /^\d+$/.test(values[name] ?? ""));
  const valid = filled.length > 0 && /^https:\/\/\S+\.\S+/.test(evidenceUrl) && note.trim().length >= 5 && METRIC_FIELDS.every(([name]) => !values[name] || /^\d+$/.test(values[name]!));
  const submit = async () => {
    setBusy(true);
    setError(null);
    try {
      await onConfirm({ evidenceUrl: evidenceUrl.trim(), note: note.trim(), ...Object.fromEntries(filled.map(([name]) => [name, Number(values[name])])) });
      onClose();
    } catch (cause) {
      setError(cause instanceof ApiError ? cause.message : "That did not go through. Nothing was changed.");
    } finally {
      setBusy(false);
    }
  };
  return (
    <Dialog open={open} onOpenChange={(next) => (!next && !busy ? onClose() : undefined)}>
      <DialogContent className="max-w-md">
        <DialogTitle>Record a reading</DialogTitle>
        <DialogDescription>Enter only what you can see on the post. A field left empty is stored as not measured, never as zero.</DialogDescription>
        <div className="ws-form">
          <div className="ws-form-grid">
            {METRIC_FIELDS.map(([name, label]) => (
              <div key={name}>
                <Label htmlFor={`metric-${name}`}>{label}</Label>
                <Input id={`metric-${name}`} inputMode="numeric" pattern="[0-9]*" className="tabular-nums" value={values[name] ?? ""} onChange={(event) => setValues({ ...values, [name]: event.target.value.replace(/[^\d]/g, "") })} />
              </div>
            ))}
          </div>
          <div>
            <Label htmlFor="metric-evidence">Evidence link</Label>
            <Input id="metric-evidence" type="url" placeholder="https://" value={evidenceUrl} onChange={(event) => setEvidenceUrl(event.target.value)} />
          </div>
          <div>
            <Label htmlFor="metric-note">Note</Label>
            <Textarea id="metric-note" rows={2} className="min-h-0" value={note} maxLength={1000} onChange={(event) => setNote(event.target.value)} />
          </div>
          {error ? (
            <p role="alert" className="wiz-error">
              {error}
            </p>
          ) : null}
        </div>
        <div className="mt-5 flex justify-end gap-2">
          <Button type="button" variant="ghost" size="sm" disabled={busy} onClick={onClose}>
            Cancel
          </Button>
          <Button type="button" variant="primary" size="sm" disabled={busy || !valid} onClick={() => void submit()}>
            {busy ? <Loader2 aria-hidden className="animate-spin" /> : null} Record
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

/** The Verification tab: every check opened with its evidence, and for investigators the full history. */
function VerificationDetail({ data, base }: { data: Workspace; base: string }) {
  const verification = data.verification!;
  const investigation = data.investigation;
  return (
    <>
      <div className="ws-section">
        <div className="ws-section-head">
          <div className="os-headrow">
            <h2>Evidence</h2>
            <InfoTip label="What each check looked at. Unavailable means the evidence does not exist yet; it is never counted as a pass." />
          </div>
        </div>
        <div className="ws-section-body">
          <div className="ws-checks">
            {verification.checks.map((check) => (
              <CheckRow key={check.key} check={check} defaultOpen={check.state === "FAILED" || check.state === "WARNING"} />
            ))}
          </div>
        </div>
      </div>

      {verification.syncError ? (
        <div className="ws-callout">
          <span className="ws-callout-title">
            <AlertTriangle size={13} aria-hidden /> Last platform sync failed
          </span>
          <p>{verification.syncError}</p>
        </div>
      ) : null}

      {investigation ? (
        <>
          <div className="ws-section">
            <div className="ws-section-head">
              <h2>Assessment history</h2>
            </div>
            <div className="ws-section-body">
              <ul className="ws-mini">
                {investigation.assessments.map((entry) => (
                  <li key={entry.id}>
                    <span className="ws-risk" data-level={entry.classification}>
                      {RISK[entry.classification] ?? entry.classification}
                    </span>
                    <span className="ws-mini-main">{entry.signals.length > 0 ? entry.signals.join(" · ") : `${entry.passed} passed, ${entry.attention} need attention`}</span>
                    <small>{humanize(entry.trigger)}</small>
                    <time dateTime={entry.createdAt}>{relativeTime(entry.createdAt)}</time>
                  </li>
                ))}
              </ul>
            </div>
          </div>

          <div className="ws-section">
            <div className="ws-section-head">
              <div className="os-headrow">
                <h2>Creator&rsquo;s other posts</h2>
                <InfoTip label={`Account ${humanize(investigation.creatorStatus).toLowerCase()}. A post can only be submitted once across Zesk.`} />
              </div>
            </div>
            <div className="ws-section-body">
              {investigation.otherSubmissions.length > 0 ? (
                <ul className="ws-mini">
                  {investigation.otherSubmissions.map((entry) => (
                    <li key={entry.id}>
                      <PlatformIcon platform={entry.platform} size={13} tone />
                      <Link className="ws-mini-main" href={`${base}/${entry.id}`}>
                        {entry.campaign}
                      </Link>
                      <small>{entry.verifiedViews ? `${compactCount(entry.verifiedViews)} views` : "No views"}</small>
                      <StatusBadge status={entry.reviewStatus} />
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="ws-hint">No other posts.</p>
              )}
            </div>
          </div>

          {investigation.fraudCases.length > 0 ? (
            <div className="ws-section">
              <div className="ws-section-head">
                <h2>Cases</h2>
              </div>
              <div className="ws-section-body">
                <ul className="ws-mini">
                  {investigation.fraudCases.map((entry) => (
                    <li key={entry.id}>
                      <StatusBadge status={entry.status} />
                      <span className="ws-mini-main">{entry.resolution ?? `${humanize(entry.riskBand)} band`}</span>
                      <time dateTime={entry.createdAt}>{relativeTime(entry.createdAt)}</time>
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          ) : null}

          <div className="ws-section">
            <div className="ws-section-head">
              <h2>Sync history</h2>
            </div>
            <div className="ws-section-body">
              {investigation.syncJobs.length > 0 ? (
                <ul className="ws-mini">
                  {investigation.syncJobs.map((job) => (
                    <li key={job.id}>
                      <StatusBadge status={job.status === "DONE" ? "SUCCEEDED" : job.status === "QUEUED" || job.status === "RUNNING" ? "PROCESSING" : job.status} />
                      <span className="ws-mini-main">{job.error ?? `${humanize(job.trigger)} sync`}</span>
                      <small>
                        {job.attempts} attempt{job.attempts === 1 ? "" : "s"}
                      </small>
                      <time dateTime={job.createdAt}>{relativeTime(job.createdAt)}</time>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="ws-hint">Never synced with the platform.</p>
              )}
            </div>
          </div>

          <div className="ws-section">
            <div className="ws-section-head">
              <h2>Audit trail</h2>
            </div>
            <div className="ws-section-body">
              <ul className="ws-mini">
                {investigation.audit.map((entry) => (
                  <li key={entry.id}>
                    <span className="ws-mini-main">
                      <b style={{ fontWeight: 600 }}>{humanize(entry.action.replace(/^SUBMISSION_/, ""))}</b>
                      {entry.reason ? ` · ${entry.reason}` : ""}
                    </span>
                    <small>{entry.actor}</small>
                    <time dateTime={entry.createdAt}>{relativeTime(entry.createdAt)}</time>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </>
      ) : null}
    </>
  );
}
