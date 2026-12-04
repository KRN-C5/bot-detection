"use client";

import * as React from "react";
import Link from "next/link";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { AlertTriangle, ArrowRight, CheckCircle2, Clock3, Hourglass, Landmark, RotateCw, Send, Undo2, Wallet } from "lucide-react";
import { Button, Skeleton } from "@/components/ui";
import { api, ApiError } from "@/lib/api";
import { RANGE_PRESETS, SUPPORT, formatDayKey, isDayKey, presetRange, todayKey } from "@/lib/insights";
import { formatDate, rupees } from "@/lib/utils";

type StageKey = "queued" | "arriving" | "received";
type ItemState = "accumulating" | "scheduled" | "initiated" | "in_transit" | "arrived";

interface TimelineItem {
  id: string;
  stage: StageKey;
  state: ItemState;
  amountMinor: string;
  date: string;
  title: string;
  detail: string;
  sourceType: "EARNING" | "WITHDRAWAL";
  sourceIds: string[];
}

export interface TimelineResponse {
  stages: Array<{ key: StageKey; totalMinor: string; items: TimelineItem[] }>;
  returned: TimelineItem[];
  availableMinor: string;
  heldMinor: string;
  reconciled: boolean;
  differences: string[];
  currency: string;
  sandbox: boolean;
}

const STAGE_COPY: Record<StageKey, { title: string; lead: string; empty: string; icon: typeof Clock3 }> = {
  queued: {
    title: "Queued",
    lead: "Earned, not in your wallet yet. Some is still being measured; some is calculated and waiting for its payout round to be released.",
    empty: "Nothing queued. Earnings appear here once a campaign's payout round is calculated, and drop out when the round is released into your wallet.",
    icon: Hourglass,
  },
  arriving: {
    title: "Arriving",
    lead: "Withdrawals you started that have not reached your bank yet.",
    empty: "Nothing on its way. When you withdraw, the transfer waits here until the payout provider confirms it.",
    icon: Send,
  },
  received: {
    title: "Received",
    lead: "Withdrawals that completed and arrived in your bank account.",
    empty: "No transfers arrived in this range.",
    icon: Landmark,
  },
};

const STATE_LABEL: Record<ItemState, { label: string; icon: typeof Clock3; tone: "neutral" | "amber" | "blue" | "green" }> = {
  accumulating: { label: "Still measuring", icon: Clock3, tone: "neutral" },
  scheduled: { label: "Scheduled", icon: Clock3, tone: "amber" },
  initiated: { label: "Initiated", icon: Send, tone: "blue" },
  in_transit: { label: "In transit", icon: Send, tone: "blue" },
  arrived: { label: "Arrived", icon: CheckCircle2, tone: "green" },
};

const TIMELINE_PRESETS = [{ value: "all", label: "All time" }, ...RANGE_PRESETS.filter((entry) => entry.value !== "7d")] as const;
type TimelinePreset = (typeof TIMELINE_PRESETS)[number]["value"] | "custom";

/**
 * Where the creator's money is, in three stages. Amounts come from the same API as
 * the balances, ledger and withdrawals tabs and share the ["wallet"] query family, so
 * a withdrawal refreshes every view at once.
 */
export function PayoutTimeline({ onWithdraw }: { onWithdraw: () => void }) {
  const today = todayKey();
  const [preset, setPreset] = React.useState<TimelinePreset>("all");
  const [custom, setCustom] = React.useState(() => presetRange("30d", today)!);
  const [applied, setApplied] = React.useState<{ from: string; to: string } | null>(null);

  const range =
    preset === "all" ? null : preset === "custom" ? applied : presetRange(preset, today);
  const invalid = !isDayKey(custom.from) || !isDayKey(custom.to) || custom.from > custom.to;

  const timeline = useQuery({
    queryKey: ["wallet", "timeline", range?.from ?? null, range?.to ?? null],
    queryFn: () =>
      api<TimelineResponse>(`/wallet/timeline${range ? `?${new URLSearchParams(range).toString()}` : ""}`),
    placeholderData: keepPreviousData,
  });

  const data = timeline.data;
  const rangeText = range ? `${formatDayKey(range.from)} to ${formatDayKey(range.to)}` : "all time";

  return (
    <section className="ci-timeline" aria-labelledby="payout-timeline-title" aria-busy={timeline.isFetching}>
      <header className="ci-panel-head">
        <div>
          <h2 id="payout-timeline-title">Payout timeline</h2>
          <p>Follow money from earned to your bank. Each amount is counted in one stage only.</p>
        </div>
      </header>

      <div className="ci-toolbar">
        <div className="ci-field">
          <span className="ci-field-label" id="timeline-range-label">
            Dates
          </span>
          <div className="ci-segment" role="group" aria-labelledby="timeline-range-label">
            {TIMELINE_PRESETS.map((entry) => (
              <button key={entry.value} type="button" aria-pressed={preset === entry.value} onClick={() => setPreset(entry.value)}>
                {entry.label}
              </button>
            ))}
            <button type="button" aria-pressed={preset === "custom"} onClick={() => setPreset("custom")}>
              Custom
            </button>
          </div>
        </div>
        {preset === "custom" ? (
          <form
            className="ci-dates"
            onSubmit={(event) => {
              event.preventDefault();
              if (!invalid) setApplied(custom);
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
      </div>

      {preset === "custom" && !applied ? (
        <p className="ci-note">Choose dates and select Apply to filter the timeline.</p>
      ) : null}

      {timeline.isError && !data ? (
        <div className="ci-failed" role="alert">
          <AlertTriangle aria-hidden size={20} />
          <div>
            <p className="ci-failed-title">The payout timeline could not load</p>
            <p>{timeline.error instanceof ApiError ? timeline.error.message : "Check your connection and try again."}</p>
            <Button variant="outline" size="sm" onClick={() => void timeline.refetch()}>
              <RotateCw size={14} aria-hidden /> Try again
            </Button>
          </div>
        </div>
      ) : !data ? (
        <div>
          <p className="sr-only" role="status">
            Loading payout timeline…
          </p>
          <div aria-hidden className="grid gap-3">
            <Skeleton className="h-20" />
            <Skeleton className="h-20" />
            <Skeleton className="h-20" />
          </div>
        </div>
      ) : (
        <>
          <p className="ci-status" role="status">
            {timeline.isFetching ? "Updating…" : `Showing ${rangeText}.`}
          </p>

          {!data.reconciled ? (
            <div className="ci-warning" role="alert">
              <AlertTriangle aria-hidden size={18} />
              <p>
                These stages do not match your ledger balances right now ({data.differences.join(", ")}). Your balances
                above come straight from the ledger and are the ones to trust.{" "}
                <Link href={SUPPORT.contactHref}>{SUPPORT.contactLabel}</Link> if this does not clear.
              </p>
            </div>
          ) : null}

          <ol className="ci-stages">
            {data.stages.map((stage, index) => (
              <React.Fragment key={stage.key}>
                <Stage stage={stage} />
                {index === 0 ? (
                  <li className="ci-wallet-step">
                    <Wallet aria-hidden size={18} />
                    <p>
                      <span>In your wallet now</span>
                      <strong className="tabular-nums">{rupees(data.availableMinor)}</strong>
                      <span className="ci-wallet-help">
                        Released earnings wait here until you withdraw. They are not counted again in the stages.
                        {BigInt(data.heldMinor) > 0n ? ` ${rupees(data.heldMinor)} is held during a review.` : ""}
                      </span>
                    </p>
                    {BigInt(data.availableMinor) > 0n ? (
                      <Button variant="outline" size="sm" onClick={onWithdraw}>
                        Withdraw <ArrowRight size={14} aria-hidden />
                      </Button>
                    ) : null}
                  </li>
                ) : null}
              </React.Fragment>
            ))}
          </ol>

          {data.returned.length > 0 ? (
            <details className="ci-returned">
              <summary>
                <Undo2 aria-hidden size={16} /> {data.returned.length} withdrawal{data.returned.length === 1 ? "" : "s"} returned to
                your balance
              </summary>
              <ul>
                {data.returned.map((item) => (
                  <li key={item.id}>
                    <span>
                      {item.title} · {formatDate(item.date)}
                    </span>
                    <span className="tabular-nums">{rupees(item.amountMinor)}</span>
                    <span className="ci-item-detail">{item.detail}</span>
                  </li>
                ))}
              </ul>
            </details>
          ) : null}
        </>
      )}
    </section>
  );
}

function Stage({ stage }: { stage: TimelineResponse["stages"][number] }) {
  const copy = STAGE_COPY[stage.key];
  const Icon = copy.icon;
  const count = stage.items.length;
  return (
    <li className="ci-stage" data-stage={stage.key}>
      <details open={count > 0 && stage.key !== "received"}>
        <summary>
          <span className="ci-stage-icon" aria-hidden>
            <Icon size={18} />
          </span>
          <span className="ci-stage-main">
            <span className="ci-stage-title">{copy.title}</span>
            <span className="ci-stage-count">{count === 0 ? "Nothing here" : `${count} item${count === 1 ? "" : "s"}`}</span>
          </span>
          <span className="ci-stage-total tabular-nums">{rupees(stage.totalMinor)}</span>
        </summary>
        <div className="ci-stage-body">
          <p className="ci-stage-lead">{copy.lead}</p>
          {count === 0 ? (
            <p className="ci-stage-empty">{copy.empty}</p>
          ) : (
            <ul className="ci-items">
              {stage.items.map((item) => {
                const state = STATE_LABEL[item.state];
                const StateIcon = state.icon;
                return (
                  <li key={item.id} className="ci-item">
                    <div className="ci-item-main">
                      <p className="ci-item-title">{item.title}</p>
                      <p className="ci-item-meta">
                        <span className="ci-state" data-tone={state.tone}>
                          <StateIcon size={13} aria-hidden /> {state.label}
                        </span>
                        <span>{formatDate(item.date)}</span>
                      </p>
                      <p className="ci-item-detail">{item.detail}</p>
                    </div>
                    <span className="ci-item-amount tabular-nums">{rupees(item.amountMinor)}</span>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </details>
    </li>
  );
}
