"use client";

import * as React from "react";
import { useQuery } from "@tanstack/react-query";
import { ExternalLink } from "lucide-react";
import { DataTable, Drawer, Facts, StatusFilter, Toolbar, relativeTime, type Column } from "@/components/admin/kit";
import { AppShell } from "@/components/app-shell";
import { PLATFORM_NAMES, PlatformIcon } from "@/components/os/platform-icon";
import { InfoTip } from "@/components/os/tooltip";
import { StatusBadge } from "@/components/ui";
import { api } from "@/lib/api";
import { fullCount } from "@/lib/campaign-insights";
import { formatDate, initials, rupees, rupeesCompact } from "@/lib/utils";

interface Earning {
  id: string;
  campaign: string;
  creator: string;
  platform: string | null;
  url: string | null;
  verifiedViews: string | null;
  status: string;
  grossMinor: string;
  feeMinor: string;
  netMinor: string;
  createdAt: string;
  availableAt: string | null;
}
interface Round {
  id: string;
  campaign: string;
  roundNumber: number;
  status: string;
  grossMinor: string;
  netMinor: string;
  createdAt: string;
  closedAt: string | null;
}
interface Payouts {
  totals: { fundedMinor: string; allocatedMinor: string; remainingMinor: string; processingMinor: string; releasedMinor: string; reversedMinor: string };
  rounds: Round[];
  earnings: Earning[];
}

/** The words a brand sees for each earning state. */
const STATE: Record<string, { label: string; badge: string }> = {
  PENDING_SETTLEMENT: { label: "Processing", badge: "PROCESSING" },
  ON_HOLD: { label: "On hold", badge: "PENDING" },
  AVAILABLE: { label: "Paid to creator", badge: "PAID" },
  REVERSED: { label: "Reversed", badge: "FAILED" },
  ACCRUED: { label: "Approved", badge: "APPROVED" },
  TRACKING: { label: "Tracking", badge: "PENDING" },
  NOT_ELIGIBLE: { label: "Not eligible", badge: "CLOSED" },
};

export default function BrandPayoutsPage() {
  const query = useQuery({ queryKey: ["brand", "payouts"], queryFn: () => api<Payouts>("/brand/payouts") });
  const [status, setStatus] = React.useState("");
  const [text, setText] = React.useState("");
  const [open, setOpen] = React.useState<Earning | null>(null);
  const data = query.data;

  const earnings = (data?.earnings ?? []).filter((earning) => {
    if (status && earning.status !== status) return false;
    const needle = text.trim().toLowerCase();
    return !needle || earning.creator.toLowerCase().includes(needle) || earning.campaign.toLowerCase().includes(needle);
  });
  const count = (key: string) => (data?.earnings ?? []).filter((earning) => earning.status === key).length;

  const columns: Column<Earning>[] = [
    {
      key: "creator",
      head: "Creator",
      cell: (row) => (
        <span className="acell">
          <span className="acell-avatar" aria-hidden>
            {initials(row.creator)}
          </span>
          <span>{row.creator}</span>
        </span>
      ),
    },
    { key: "campaign", head: "Campaign", cell: (row) => row.campaign },
    {
      key: "platform",
      head: "Platform",
      wide: true,
      cell: (row) =>
        row.platform ? (
          <span className="acell">
            <PlatformIcon platform={row.platform} size={14} tone />
            <span>{PLATFORM_NAMES[row.platform] ?? row.platform}</span>
          </span>
        ) : (
          <span className="amuted">—</span>
        ),
    },
    { key: "status", head: "Status", cell: (row) => <StatusBadge status={STATE[row.status]?.badge ?? row.status} /> },
    { key: "views", head: "Verified views", align: "right", wide: true, cell: (row) => (row.verifiedViews ? fullCount(row.verifiedViews) : <span className="amuted">—</span>) },
    { key: "gross", head: "From budget", align: "right", cell: (row) => <b className="font-semibold">{rupees(row.grossMinor)}</b> },
    { key: "date", head: "Posted", align: "right", wide: true, cell: (row) => <span className="amuted">{formatDate(row.createdAt)}</span> },
  ];
  const roundColumns: Column<Round>[] = [
    { key: "campaign", head: "Round", cell: (round) => <span className="font-semibold">{round.campaign} <span className="acell-sub">· #{round.roundNumber}</span></span> },
    { key: "status", head: "Status", cell: (round) => <StatusBadge status={round.status === "CLOSED" ? "PAID" : round.status === "POSTED" ? "PROCESSING" : round.status} /> },
    { key: "gross", head: "From budget", align: "right", cell: (round) => rupees(round.grossMinor) },
    { key: "net", head: "To creators", align: "right", wide: true, cell: (round) => rupees(round.netMinor) },
    { key: "date", head: "Posted", align: "right", cell: (round) => <span className="amuted">{relativeTime(round.createdAt)}</span> },
  ];

  return (
    <AppShell section="brand" title="Payouts" subtitle="What your campaigns have paid creators, from the ledger. Sandbox money in this pilot.">
      {query.isError ? (
        <div className="empty2" role="alert">
          <p className="empty2-title">Payouts could not be loaded</p>
          <button type="button" className="cgrid-more" onClick={() => void query.refetch()}>
            Try again
          </button>
        </div>
      ) : (
        <>
          <div className="atiles">
            <Tile label="Funded" tip="Reward budgets you have funded across all campaigns." value={data?.totals.fundedMinor} />
            <Tile label="Processing" tip="Posted to a payout round and waiting for release to creators." value={data?.totals.processingMinor} />
            <Tile label="Paid to creators" tip="Released to creators' balances, before their 5% service fee." value={data?.totals.releasedMinor} />
            <Tile label="Budget left" tip="Funded budget not yet allocated to any payout round." value={data?.totals.remainingMinor} />
          </div>

          <h2 className="os-section-title asection-title">Earnings</h2>
          <Toolbar
            search={text}
            onSearch={setText}
            placeholder="Search creator or campaign"
            filter={
              <StatusFilter
                value={status}
                onChange={setStatus}
                counts={{ PENDING_SETTLEMENT: count("PENDING_SETTLEMENT"), AVAILABLE: count("AVAILABLE"), ON_HOLD: count("ON_HOLD"), REVERSED: count("REVERSED") }}
                options={[
                  ["PENDING_SETTLEMENT", "Processing"],
                  ["AVAILABLE", "Paid"],
                  ["ON_HOLD", "On hold"],
                  ["REVERSED", "Reversed"],
                ]}
              />
            }
          />
          <DataTable label="Earnings" rows={earnings} columns={columns} loading={query.isLoading} empty={status || text ? "Nothing matches" : "No payouts yet. They appear after a campaign's first settlement."} onOpen={setOpen} selected={open?.id ?? null} />

          {data && data.rounds.length > 0 ? (
            <>
              <div className="os-headrow asection-title">
                <h2 className="os-section-title">Payout rounds</h2>
                <InfoTip label="A round groups a campaign's earnings for one settlement. Zesk releases it after a second operator checks it." />
              </div>
              <DataTable label="Payout rounds" rows={data.rounds} columns={roundColumns} loading={false} empty="No rounds yet" />
            </>
          ) : null}
        </>
      )}

      <Drawer
        open={open !== null}
        onClose={() => setOpen(null)}
        title={open?.creator ?? ""}
        subtitle={
          open ? (
            <>
              <StatusBadge status={STATE[open.status]?.badge ?? open.status} />
              <span>{open.campaign}</span>
            </>
          ) : null
        }
      >
        {open ? (
          <>
            {open.url ? (
              <a className="res" href={open.url} target="_blank" rel="noopener noreferrer nofollow">
                <span className="res-icon" aria-hidden>
                  {open.platform ? <PlatformIcon platform={open.platform} size={16} tone /> : null}
                </span>
                <span className="res-text">
                  <span className="res-title">Open the post</span>
                  <span className="res-kind">{open.url.replace(/^https:\/\/(www\.)?/, "")}</span>
                </span>
                <ExternalLink size={14} aria-hidden className="res-open" />
              </a>
            ) : null}
            <Facts
              items={[
                ["Verified views", open.verifiedViews ? fullCount(open.verifiedViews) : "—"],
                ["From your budget", rupees(open.grossMinor)],
                ["Creator service fee", `− ${rupees(open.feeMinor)}`],
                ["Creator receives", rupees(open.netMinor)],
                ["Posted", formatDate(open.createdAt)],
                ["Released", open.availableAt ? formatDate(open.availableAt) : "Not yet"],
              ]}
            />
          </>
        ) : null}
      </Drawer>
    </AppShell>
  );
}

function Tile({ label, tip, value }: { label: string; tip: string; value: string | undefined }) {
  return (
    <div className="atile">
      <span className="atile-label">
        {label}
        <InfoTip label={`${tip}${value ? ` Exactly ${rupees(value)}.` : ""}`} size={12} />
      </span>
      {value === undefined ? <span className="skeleton mt-1 h-7 w-24 rounded" /> : <span className="atile-value">{rupeesCompact(value)}</span>}
    </div>
  );
}
