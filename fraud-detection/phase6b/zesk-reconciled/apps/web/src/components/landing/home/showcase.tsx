"use client";

import * as React from "react";
import Link from "next/link";
import { Check } from "lucide-react";
import { PlatformRow } from "@/components/os/platform-icon";
import { CoverCard } from "./card";
import { compactViews, seriesPath, type HomeData } from "./data";

type Mode = "discover" | "creator" | "brand" | "analytics";
const MODES: Array<{ key: Mode; label: string }> = [
  { key: "discover", label: "Discover" },
  { key: "creator", label: "Creator" },
  { key: "brand", label: "Brand" },
  { key: "analytics", label: "Analytics" },
];

const STATUS = [
  { key: "submitted", label: "Submitted", line: "The link is in. Each post can be submitted once." },
  { key: "verified", label: "Verified", line: "A reviewer recorded the view count with evidence." },
  { key: "approved", label: "Approved", line: "The brand approved it. Verified views now count." },
  { key: "paid", label: "Paid", line: "Settled from the campaign budget to your wallet." },
] as const;

const RANGES = [
  { key: "7", label: "7 days", take: 4 },
  { key: "30", label: "30 days", take: 7 },
] as const;

/**
 * A small working model of the product for visitors without an account. Campaigns are the
 * live catalog. Performance figures are one worked example and say so. Nothing here writes
 * anything or touches money.
 */
export function Showcase({ data }: { data: HomeData }) {
  const [mode, setMode] = React.useState<Mode>("discover");
  const [picked, setPicked] = React.useState(0);
  const [status, setStatus] = React.useState(2);
  const [range, setRange] = React.useState<(typeof RANGES)[number]["key"]>("30");
  const tabs = React.useRef<HTMLDivElement>(null);
  const campaigns = data.campaigns.slice(0, 6);
  const campaign = campaigns[picked] ?? data.lead;
  const index = MODES.findIndex((entry) => entry.key === mode);

  const onKey = (event: React.KeyboardEvent) => {
    const delta = event.key === "ArrowRight" ? 1 : event.key === "ArrowLeft" ? -1 : 0;
    if (!delta) return;
    event.preventDefault();
    const next = MODES[(index + delta + MODES.length) % MODES.length]!;
    setMode(next.key);
    tabs.current?.querySelector<HTMLElement>(`[data-mode="${next.key}"]`)?.focus();
  };

  const take = RANGES.find((entry) => entry.key === range)!.take;
  const series = data.example.series.slice(-take);
  const { line, area } = seriesPath(series);

  return (
    <section className="zx" aria-labelledby="zx-title">
      <div className="l-wrap zx-head">
        <h2 id="zx-title">Try it before you join.</h2>
        <div ref={tabs} className="zx-tabs" role="tablist" aria-label="Product areas" onKeyDown={onKey} style={{ "--at": index } as React.CSSProperties}>
          <span className="zx-thumb" aria-hidden />
          {MODES.map((entry) => (
            <button key={entry.key} type="button" role="tab" id={`zx-tab-${entry.key}`} data-mode={entry.key} aria-selected={mode === entry.key} aria-controls="zx-panel" tabIndex={mode === entry.key ? 0 : -1} onClick={() => setMode(entry.key)}>
              {entry.label}
            </button>
          ))}
        </div>
      </div>

      <div className="l-wrap">
        <div className="zx-panel" id="zx-panel" role="tabpanel" aria-labelledby={`zx-tab-${mode}`} key={mode} data-mode={mode}>
          {mode === "discover" ? (
            <>
              <ul className="zx-grid" aria-label="Campaigns">
                {campaigns.map((item, itemIndex) => (
                  <li key={item.slug}>
                    <button type="button" aria-pressed={itemIndex === picked} onClick={() => setPicked(itemIndex)}>
                      <CoverCard campaign={item} />
                    </button>
                  </li>
                ))}
              </ul>
              {campaign ? (
                <div className="zx-detail" key={campaign.slug}>
                  <p className="zx-detail-brand">{campaign.brand}</p>
                  <p className="zx-detail-title">{campaign.title}</p>
                  <dl>
                    <div>
                      <dt>Rate</dt>
                      <dd>{campaign.rate} per 1,000 views</dd>
                    </div>
                    <div>
                      <dt>Budget left</dt>
                      <dd>
                        {campaign.remaining} of {campaign.budget}
                      </dd>
                    </div>
                    <div>
                      <dt>Platforms</dt>
                      <dd>
                        <PlatformRow platforms={campaign.platforms} size={14} />
                      </dd>
                    </div>
                    <div>
                      <dt>Creators</dt>
                      <dd>{campaign.creators.toLocaleString("en-IN")}</dd>
                    </div>
                  </dl>
                  <Link className="z-btn z-btn-ink" href={`/campaigns/${campaign.slug}`}>
                    Open campaign
                  </Link>
                  {campaign.isDemo ? <p className="zx-note">Demo campaign. No real money moves in this pilot.</p> : null}
                </div>
              ) : null}
            </>
          ) : null}

          {mode === "creator" ? (
            <div className="zx-creator">
              <ol className="zx-status">
                {STATUS.map((step, stepIndex) => (
                  <li key={step.key} data-done={stepIndex <= status || undefined}>
                    <button type="button" aria-pressed={stepIndex === status} onClick={() => setStatus(stepIndex)}>
                      <i aria-hidden>{stepIndex <= status ? <Check size={11} strokeWidth={3} /> : null}</i>
                      {step.label}
                    </button>
                  </li>
                ))}
              </ol>
              <div className="zx-readout" aria-live="polite">
                <p className="zx-readout-line">{STATUS[status]!.line}</p>
                <dl>
                  <div>
                    <dt>Verified views</dt>
                    <dd>{status >= 1 ? data.example.views.toLocaleString("en-IN") : "Not verified yet"}</dd>
                  </div>
                  <div>
                    <dt>Approved earnings</dt>
                    <dd>{status >= 2 ? data.example.earned : "After approval"}</dd>
                  </div>
                  <div>
                    <dt>Payout</dt>
                    <dd>{status >= 3 ? "In your wallet" : status === 2 ? "Settles when the campaign closes" : "Not yet"}</dd>
                  </div>
                </dl>
                <p className="zx-note">Example figures. Earnings come only from verified views.</p>
              </div>
            </div>
          ) : null}

          {mode === "brand" && campaign ? (
            <div className="zx-brand">
              <div>
                <p className="zx-detail-brand">{campaign.brand}</p>
                <p className="zx-detail-title">{campaign.title}</p>
                <p className="zx-big">{campaign.usedPercent}%</p>
                <p className="zx-readout-line">of the budget is allocated to creators</p>
              </div>
              <div className="zx-budget">
                <span className="zi-bar" role="img" aria-label={`${campaign.usedPercent}% of the budget is allocated`}>
                  <i style={{ "--w": `${Math.max(2, campaign.usedPercent)}%` } as React.CSSProperties} />
                </span>
                <dl>
                  <div>
                    <dt>Funded</dt>
                    <dd>{campaign.budget}</dd>
                  </div>
                  <div>
                    <dt>Left</dt>
                    <dd>{campaign.remaining}</dd>
                  </div>
                  <div>
                    <dt>Creators</dt>
                    <dd>{campaign.creators.toLocaleString("en-IN")}</dd>
                  </div>
                  <div>
                    <dt>Rate</dt>
                    <dd>{campaign.rate}</dd>
                  </div>
                </dl>
                <p className="zx-note">From this campaign&rsquo;s records{campaign.isDemo ? " (demo)" : ""}. A campaign cannot spend past its funded budget.</p>
              </div>
            </div>
          ) : null}

          {mode === "analytics" ? (
            <div className="zx-analytics">
              <div className="zx-analytics-head">
                <div>
                  <p className="zx-big">{compactViews(series.at(-1)!)}</p>
                  <p className="zx-readout-line">verified views, last {range} days</p>
                </div>
                <div className="zx-range" role="group" aria-label="Time range">
                  {RANGES.map((entry) => (
                    <button key={entry.key} type="button" aria-pressed={range === entry.key} onClick={() => setRange(entry.key)}>
                      {entry.label}
                    </button>
                  ))}
                </div>
              </div>
              <svg className="zh-chart zx-chart" key={range} viewBox="0 0 100 40" preserveAspectRatio="none" role="img" aria-label={`Example: verified views rising from ${series[0]!.toLocaleString("en-IN")} to ${series.at(-1)!.toLocaleString("en-IN")}`}>
                <defs>
                  <linearGradient id="zx-fill" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0" stopColor="currentColor" stopOpacity="0.2" />
                    <stop offset="1" stopColor="currentColor" stopOpacity="0" />
                  </linearGradient>
                </defs>
                <path className="zh-chart-area" d={area} fill="url(#zx-fill)" />
                <path className="zh-chart-line" d={line} pathLength={1} fill="none" stroke="currentColor" strokeWidth="1.6" vectorEffect="non-scaling-stroke" strokeLinecap="round" />
              </svg>
              <p className="zx-note">Example figures. Each point in the product is a verified reading; nothing is filled in between.</p>
            </div>
          ) : null}
        </div>
      </div>
    </section>
  );
}
