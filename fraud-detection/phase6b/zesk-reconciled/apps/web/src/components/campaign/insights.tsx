"use client";

import * as React from "react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import dynamic from "next/dynamic";
import { PLATFORM_NAMES, PLATFORM_TONES, PlatformIcon } from "@/components/os/platform-icon";
import { usePreferences } from "@/components/preferences";
import { Segmented } from "@/components/os/segmented";
import { InfoTip, Tip } from "@/components/os/tooltip";
import { api } from "@/lib/api";
import { compactCount, fullCount, type CampaignInsights as Insights } from "@/lib/campaign-insights";
import { cn, initials, rupees, rupeesCompact } from "@/lib/utils";

const ViewsChart = dynamic(() => import("./views-chart").then((module) => module.ViewsChart), {
  ssr: false,
  loading: () => <div className="chart skeleton rounded-xl" aria-hidden />,
});

/** The charting library is only fetched once the chart is about to scroll into view. */
function LazyChart(props: { data: Array<Record<string, number | string>>; keys: string[]; animate: boolean; label: string }) {
  const ref = React.useRef<HTMLDivElement>(null);
  const [near, setNear] = React.useState(false);
  React.useEffect(() => {
    const element = ref.current;
    if (!element || near) return;
    const observer = new IntersectionObserver(([entry]) => entry?.isIntersecting && setNear(true), { rootMargin: "400px 0px" });
    observer.observe(element);
    return () => observer.disconnect();
  }, [near]);
  return (
    <div ref={ref} className="chart-slot">
      {near ? <ViewsChart {...props} /> : <div className="chart skeleton rounded-xl" aria-hidden />}
    </div>
  );
}

const RANGES = [
  { value: "7", label: "7D" },
  { value: "30", label: "30D" },
  { value: "90", label: "90D" },
] as const;

const percent = (bps: number) => `${(bps / 100).toFixed(bps % 100 === 0 ? 0 : 1)}%`;
const dayLabel = (date: string) => new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", timeZone: "UTC" }).format(new Date(`${date}T00:00:00Z`));

/** Counts up once when it first scrolls into view. Skipped under reduced motion. */
function useCountUp(target: number, enabled: boolean): [number, React.RefObject<HTMLSpanElement | null>] {
  const ref = React.useRef<HTMLSpanElement | null>(null);
  const [value, setValue] = React.useState(enabled ? 0 : target);
  const done = React.useRef(false);
  React.useEffect(() => {
    if (!enabled || done.current) {
      setValue(target);
      return;
    }
    const element = ref.current;
    if (!element) return;
    let frame = 0;
    const observer = new IntersectionObserver(([entry]) => {
      if (!entry?.isIntersecting) return;
      observer.disconnect();
      done.current = true;
      const started = performance.now();
      const step = (now: number) => {
        const progress = Math.min(1, (now - started) / 620);
        setValue(target * (1 - Math.pow(1 - progress, 3)));
        if (progress < 1) frame = requestAnimationFrame(step);
      };
      frame = requestAnimationFrame(step);
    });
    observer.observe(element);
    return () => {
      observer.disconnect();
      cancelAnimationFrame(frame);
    };
  }, [target, enabled]);
  return [value, ref];
}

function Count({ value, format }: { value: number; format: (value: number) => string }) {
  const { reducedMotion } = usePreferences();
  const [shown, ref] = useCountUp(value, !reducedMotion);
  return (
    <span ref={ref} className="tabular-nums">
      {format(Math.round(shown))}
    </span>
  );
}

export function CampaignInsights({
  slug,
  initial,
  platforms,
  between,
}: {
  slug: string;
  initial: Insights | null;
  platforms: string[];
  /** Server-rendered sections placed after the budget panels and before the leaderboard. */
  between?: React.ReactNode;
}) {
  const [range, setRange] = React.useState<(typeof RANGES)[number]["value"]>("30");
  const [platform, setPlatform] = React.useState<string>("ALL");
  const { reducedMotion } = usePreferences();

  const query = useQuery({
    queryKey: ["campaign-insights", slug, range, platform],
    queryFn: () => api<Insights>(`/campaigns/${slug}/insights?range=${range}${platform !== "ALL" ? `&platform=${platform}` : ""}`),
    placeholderData: keepPreviousData,
    staleTime: 60_000,
    ...(initial && range === "30" && platform === "ALL" ? { initialData: initial, initialDataUpdatedAt: Date.parse(initial.generatedAt) } : {}),
  });
  const data = query.data;

  if (!data) {
    return query.isError ? (
      <>
        <div className="empty2" role="status">
          <p className="empty2-title">Performance could not be loaded</p>
          <button type="button" className="cgrid-more" onClick={() => void query.refetch()}>
            Try again
          </button>
        </div>
        {between}
      </>
    ) : (
      <>
        <div className="cdet-grid" aria-busy="true">
          <div className="skeleton h-44 rounded-2xl" />
          <div className="skeleton h-44 rounded-2xl" />
        </div>
        {between}
      </>
    );
  }

  const { budget, totals, leaderboard } = data;
  const spent = budget.spentBps / 10_000;
  const settledShare = BigInt(budget.totalMinor) > 0n ? Number((BigInt(budget.settledMinor) * 10_000n) / BigInt(budget.totalMinor)) / 10_000 : 0;
  const hasActivity = totals.approvedSubmissions > 0;
  const seriesKeys = platform === "ALL" ? data.platforms.map((entry) => entry.platform).filter((key) => data.series.points.some((point) => point.platforms[key])) : [platform];
  const chartData = data.series.points.map((point) => ({ date: point.date, total: point.total, ...point.platforms }));
  const podium = leaderboard.slice(0, 3);
  const rest = leaderboard.slice(3);

  return (
    <>
      <div className="cdet-grid">
        {/* ------------------------------------------------------ budget */}
        <section className="os-panel" aria-labelledby="budget-title">
          <header className="os-panel-head">
            <div className="os-headrow">
<h2 id="budget-title" className="os-panel-title">Budget</h2>
<InfoTip label="Spent is what approved, verified views have earned so far: settled payouts plus earnings waiting for the next settlement." />
</div>
          </header>
          <div className="os-panel-body budget">
            <div className="bring" role="img" aria-label={`${percent(budget.spentBps)} of the budget is spent`}>
              <svg viewBox="0 0 120 120" aria-hidden>
                <circle cx="60" cy="60" r="50" className="bring-track" />
                <circle cx="60" cy="60" r="50" className="bring-accrued" pathLength={1} strokeDasharray={`${Math.min(1, spent)} 1`} />
                <circle cx="60" cy="60" r="50" className="bring-settled" pathLength={1} strokeDasharray={`${Math.min(1, settledShare)} 1`} />
              </svg>
              <span className="bring-label">
                <b>
                  <Count value={budget.spentBps / 100} format={(value) => `${value}%`} />
                </b>
                <small>spent</small>
              </span>
            </div>
            <dl className="budget-list">
              <div>
                <dt>Total</dt>
                <dd>{rupeesCompact(budget.totalMinor)}</dd>
              </div>
              <div>
                <dt>
                  <i className="dot dot-settled" aria-hidden />
                  Settled
                </dt>
                <dd>{rupeesCompact(budget.settledMinor)}</dd>
              </div>
              <div>
                <dt>
                  <i className="dot dot-accrued" aria-hidden />
                  Approved, unsettled
                </dt>
                <dd>{rupeesCompact(budget.accruedMinor)}</dd>
              </div>
              <div>
                <dt>
                  <i className="dot dot-left" aria-hidden />
                  Remaining
                </dt>
                <dd>{rupeesCompact(budget.remainingMinor)}</dd>
              </div>
            </dl>
          </div>
        </section>

        {/* ------------------------------------------- earned by platform */}
        <section className="os-panel" aria-labelledby="platform-title">
          <header className="os-panel-head">
            <div className="os-headrow">
<h2 id="platform-title" className="os-panel-title">Earned by platform</h2>
<InfoTip label="Approved earnings from verified views, before the 5% creator service fee." />
</div>
            <span className="os-panel-aside tabular-nums">{rupeesCompact(totals.approvedEarningsMinor)}</span>
          </header>
          <div className="os-panel-body">
            {hasActivity ? (
              <ul className="pbars">
                {data.platforms.map((entry) => (
                  <li key={entry.platform}>
                    <span className="pbars-name">
                      <PlatformIcon platform={entry.platform} size={15} tone />
                      {PLATFORM_NAMES[entry.platform] ?? entry.platform}
                    </span>
                    <span className="pbars-value tabular-nums">
                      <Tip label={rupees(entry.earnedMinor)}>
                        <button type="button">{rupeesCompact(entry.earnedMinor)}</button>
                      </Tip>
                      <small>{percent(entry.shareBps)}</small>
                    </span>
                    <span className="pbars-track" aria-hidden>
                      <span style={{ transform: `scaleX(${Math.max(entry.shareBps / 10_000, entry.shareBps > 0 ? 0.015 : 0)})`, background: PLATFORM_TONES[entry.platform] }} />
                    </span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="panel-empty">No approved earnings yet. They appear after the first post is verified and approved.</p>
            )}
          </div>
        </section>
      </div>

      {between}

      {/* --------------------------------------------------- leaderboard */}
      <section className="cdet-section" aria-labelledby="leaders-title">
        <div className="os-headrow">
<h2 id="leaders-title" className="os-section-title">Top clippers</h2>
<InfoTip label="Ranked by approved earnings, then verified views. Rejected and flagged posts never count. Creators who opt out are shown without a name." />
</div>
        {podium.length === 0 ? (
          <div className="empty2" role="status">
            <p className="empty2-title">No ranking yet</p>
            <p>The first approved post takes the top spot.</p>
          </div>
        ) : (
          <>
            <ol className="podium" data-count={podium.length}>
              {podium.map((entry) => (
                <li key={entry.rank} className="podium-item" data-rank={entry.rank}>
                  <span className="podium-avatar">
                    {entry.avatarUrl ? <img src={entry.avatarUrl} alt="" /> : <span aria-hidden>{entry.anonymous ? "·" : initials(entry.name)}</span>}
                    <Medal rank={entry.rank} />
                  </span>
                  <span className="podium-name">{entry.name}</span>
                  {entry.handle ? <span className="podium-handle">@{entry.handle}</span> : <span className="podium-handle">Private profile</span>}
                  <span className="podium-earned tabular-nums">{rupeesCompact(entry.earnedMinor)}</span>
                  <span className="podium-stats tabular-nums">
                    <span>
                      <b>{compactCount(entry.views)}</b> views
                    </span>
                    <span>
                      <b>{entry.submissions}</b> {entry.submissions === 1 ? "post" : "posts"}
                    </span>
                  </span>
                </li>
              ))}
            </ol>
            {rest.length > 0 ? (
              <ol className="ranks" start={4}>
                {rest.map((entry) => (
                  <li key={entry.rank}>
                    <span className="ranks-n tabular-nums">{entry.rank}</span>
                    <span className="ranks-avatar" aria-hidden>
                      {entry.anonymous ? "·" : initials(entry.name)}
                    </span>
                    <span className="ranks-name">{entry.name}</span>
                    <span className="ranks-stat tabular-nums">{compactCount(entry.views)} views</span>
                    <span className="ranks-stat ranks-posts tabular-nums">{entry.submissions} {entry.submissions === 1 ? "post" : "posts"}</span>
                    <span className="ranks-earned tabular-nums">{rupeesCompact(entry.earnedMinor)}</span>
                  </li>
                ))}
              </ol>
            ) : null}
          </>
        )}
      </section>

      {/* ----------------------------------------------------- analytics */}
      <section className="cdet-section" aria-labelledby="analytics-title">
        <div className="cdet-section-head">
          <div className="os-headrow">
<h2 id="analytics-title" className="os-section-title">Analytics</h2>
<InfoTip label="Verified views only. Views are recorded by a reviewer with evidence; platform APIs are not connected in this pilot." />
</div>
          <div className="cdet-filters">
            {platforms.length > 1 ? (
              <Segmented
                size="sm"
                label="Platform"
                value={platform}
                onChange={setPlatform}
                options={[{ value: "ALL", label: "All" }, ...platforms.map((key) => ({ value: key, label: <PlatformIcon platform={key} size={13} title={PLATFORM_NAMES[key] ?? key} /> }))]}
              />
            ) : null}
            <Segmented size="sm" label="Date range" value={range} onChange={setRange} options={RANGES} />
          </div>
        </div>

        <div className="os-panel analytics" data-fetching={query.isFetching || undefined}>
          <dl className="stat-row">
            <Stat label="Verified views" value={Number(totals.verifiedViews)} format={compactCount} exact={fullCount(totals.verifiedViews)} />
            <Stat label={`Views, last ${data.series.rangeDays}d`} value={totals.viewsInRange} format={(value) => `+${compactCount(value)}`} exact={fullCount(totals.viewsInRange)} />
            <Stat label="Approved posts" value={totals.approvedSubmissions} format={fullCount} />
            <Stat label="Active creators" value={totals.activeCreators} format={fullCount} />
            <Stat label="Approved earnings" value={Number(totals.approvedEarningsMinor)} format={(value) => rupeesCompact(String(value))} exact={rupees(totals.approvedEarningsMinor)} />
          </dl>

          {chartData.some((point) => point.total > 0) ? (
            <div className="chart-wrap">
              <LazyChart data={chartData} keys={seriesKeys} animate={!reducedMotion} label={`Verified views from ${dayLabel(chartData[0]!.date)} to ${dayLabel(chartData.at(-1)!.date)}, reaching ${fullCount(chartData.at(-1)!.total)}`} />
              <Donut platforms={data.platforms} />
            </div>
          ) : (
            <p className="panel-empty chart-empty">No verified views in this range yet.</p>
          )}

          {/* The same numbers as a table, for screen readers and anyone who prefers rows. */}
          <table className="sr-only">
            <caption>Verified views by day</caption>
            <thead>
              <tr>
                <th scope="col">Date</th>
                <th scope="col">Total views</th>
              </tr>
            </thead>
            <tbody>
              {chartData.map((point) => (
                <tr key={point.date}>
                  <th scope="row">{dayLabel(point.date)}</th>
                  <td>{fullCount(point.total)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </>
  );
}

function Stat({ label, value, format, exact }: { label: string; value: number; format: (value: number) => string; exact?: string }) {
  const body = <Count value={value} format={format} />;
  return (
    <div className="os-metric">
      <dt className="os-metric-label">{label}</dt>
      <dd className="os-metric-value">
        {exact ? (
          <Tip label={exact} side="bottom">
            <button type="button">{body}</button>
          </Tip>
        ) : (
          body
        )}
      </dd>
    </div>
  );
}

/** Platform share of verified views. Drawn as stroked arcs so it stays crisp at any size. */
function Donut({ platforms }: { platforms: Insights["platforms"] }) {
  const total = platforms.reduce((sum, entry) => sum + Number(entry.views), 0);
  if (total === 0) return null;
  let offset = 0;
  const gap = platforms.filter((entry) => Number(entry.views) > 0).length > 1 ? 0.012 : 0;
  return (
    <div className="donut">
      <svg viewBox="0 0 120 120" role="img" aria-label={`Share of verified views: ${platforms.map((entry) => `${PLATFORM_NAMES[entry.platform] ?? entry.platform} ${Math.round((Number(entry.views) / total) * 100)}%`).join(", ")}`}>
        <circle cx="60" cy="60" r="46" className="bring-track" />
        {platforms.map((entry) => {
          const share = Number(entry.views) / total;
          if (share <= 0) return null;
          const dash = Math.max(0.002, share - gap);
          const element = (
            <circle
              key={entry.platform}
              cx="60"
              cy="60"
              r="46"
              className="donut-arc"
              pathLength={1}
              stroke={PLATFORM_TONES[entry.platform]}
              strokeDasharray={`${dash} ${1 - dash}`}
              strokeDashoffset={-offset}
            />
          );
          offset += share;
          return element;
        })}
      </svg>
      <ul>
        {platforms.map((entry) => (
          <li key={entry.platform}>
            <PlatformIcon platform={entry.platform} size={13} tone />
            <span>{PLATFORM_NAMES[entry.platform] ?? entry.platform}</span>
            <b className="tabular-nums">{total > 0 ? Math.round((Number(entry.views) / total) * 100) : 0}%</b>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** A small struck medal with a ribbon. Gold, silver, bronze; the rank is also written in text. */
function Medal({ rank }: { rank: number }) {
  const tone = rank === 1 ? "gold" : rank === 2 ? "silver" : "bronze";
  const label = rank === 1 ? "First place" : rank === 2 ? "Second place" : "Third place";
  return (
    <svg className={cn("medal", `medal-${tone}`)} viewBox="0 0 32 40" role="img" aria-label={label}>
      <path d="M9 0h6l3 12h-6z" className="medal-ribbon-a" />
      <path d="M23 0h-6l-3 12h6z" className="medal-ribbon-b" />
      <circle cx="16" cy="25" r="13" className="medal-rim" />
      <circle cx="16" cy="25" r="10" className="medal-face" />
      <text x="16" y="29.5" textAnchor="middle" className="medal-n">
        {rank}
      </text>
    </svg>
  );
}
