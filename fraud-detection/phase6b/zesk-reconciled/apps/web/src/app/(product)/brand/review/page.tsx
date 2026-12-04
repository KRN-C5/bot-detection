"use client";

import * as React from "react";
import Link from "next/link";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, ArrowUpRight, Check, Clock } from "lucide-react";
import { DataTable, StatusFilter, Toolbar, relativeTime, type Column } from "@/components/admin/kit";
import { AppShell } from "@/components/app-shell";
import { BrandDraftReview } from "@/components/brand-draft-review";
import { PLATFORM_NAMES, PlatformIcon } from "@/components/os/platform-icon";
import { Tip } from "@/components/os/tooltip";
import { useToast } from "@/components/providers";
import { Button, StatusBadge } from "@/components/ui";
import { api } from "@/lib/api";
import { fullCount } from "@/lib/campaign-insights";
import { rememberQueue } from "@/lib/workspace";
import { initials } from "@/lib/utils";

interface ReviewItem {
  id: string;
  url: string;
  platform: string;
  reviewStatus: string;
  verificationStatus: string;
  submittedAt: string;
  version: number;
  creator: string;
  handle: string | null;
  campaign: string;
  latestViews: string | null;
  posterUrl: string | null;
  risk: string | null;
  attention: number;
  held: boolean;
  escalated: boolean;
}

/**
 * Reviews: the queue. Opening a post goes to its workspace, with the player, the numbers
 * and the checks; J and K step through the same queue from there. Several posts can be
 * approved together here; a rejection is always made on the post itself, with a reason.
 */
export default function BrandReviewPage() {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const query = useQuery({ queryKey: ["brand", "submissions"], queryFn: () => api<{ items: ReviewItem[] }>("/brand/submissions") });
  const [status, setStatus] = React.useState("PENDING_REVIEW");
  const [text, setText] = React.useState("");
  const [selected, setSelected] = React.useState<Set<string>>(new Set());
  const [busy, setBusy] = React.useState(false);

  const all = query.data?.items ?? [];
  const count = (key: string) => all.filter((item) => item.reviewStatus === key).length;
  const items = all.filter((item) => {
    if (status && item.reviewStatus !== status) return false;
    const needle = text.trim().toLowerCase();
    return !needle || item.creator.toLowerCase().includes(needle) || item.campaign.toLowerCase().includes(needle);
  });

  React.useEffect(() => setSelected(new Set()), [status]);
  // The workspace steps through exactly what is listed here.
  React.useEffect(() => rememberQueue("/brand/review", items.map((item) => item.id)), [items]);

  const approveSelected = async () => {
    setBusy(true);
    const targets = items.filter((item) => selected.has(item.id));
    // One request per post, so each keeps its own version check and audit entry.
    const results = await Promise.allSettled(
      targets.map((item) => api(`/submissions/${item.id}/approve`, { method: "POST", body: JSON.stringify({ expectedVersion: item.version }) })),
    );
    const failed = results.filter((result) => result.status === "rejected").length;
    toast(
      failed === 0
        ? { title: `${targets.length} approved`, tone: "success" }
        : { title: `${targets.length - failed} approved, ${failed} not`, description: "Those changed, or are on hold. Open them one by one.", tone: "error" },
    );
    setSelected(new Set());
    setBusy(false);
    await Promise.all([queryClient.invalidateQueries({ queryKey: ["brand", "submissions"] }), queryClient.invalidateQueries({ queryKey: ["brand", "dashboard"] })]);
  };

  const selectable = status === "PENDING_REVIEW";
  const columns: Column<ReviewItem>[] = [
    ...(selectable
      ? [
          {
            key: "pick",
            head: "",
            width: "2rem",
            cell: (row: ReviewItem) => (
              <button
                type="button"
                role="checkbox"
                aria-checked={selected.has(row.id)}
                aria-label={`Select ${row.creator}'s post`}
                className="os-check"
                disabled={row.held}
                data-checked={selected.has(row.id) || undefined}
                onClick={(event) => {
                  event.stopPropagation();
                  setSelected((current) => {
                    const next = new Set(current);
                    if (next.has(row.id)) next.delete(row.id);
                    else next.add(row.id);
                    return next;
                  });
                }}
              >
                <Check size={11} strokeWidth={3} aria-hidden />
              </button>
            ),
          } satisfies Column<ReviewItem>,
        ]
      : []),
    {
      key: "creator",
      head: "Creator",
      cell: (row) => (
        <Link href={`/brand/review/${row.id}`} className="atable-open acell" onClick={(event) => event.stopPropagation()}>
          <span className="acell-avatar" aria-hidden>
            {initials(row.creator)}
          </span>
          <span>{row.creator}</span>
        </Link>
      ),
    },
    { key: "campaign", head: "Campaign", cell: (row) => row.campaign },
    {
      key: "platform",
      head: "Platform",
      wide: true,
      cell: (row) => (
        <span className="acell">
          <PlatformIcon platform={row.platform} size={14} tone />
          <span>{PLATFORM_NAMES[row.platform] ?? row.platform}</span>
        </span>
      ),
    },
    {
      key: "status",
      head: "Status",
      cell: (row) => (
        <span className="acell">
          <StatusBadge status={row.reviewStatus} />
          {row.held ? (
            <Tip label="On hold">
              <span className="ws-state" data-state="WARNING" tabIndex={0} role="img" aria-label="On hold">
                <Clock size={10} strokeWidth={3} aria-hidden />
              </span>
            </Tip>
          ) : null}
          {row.escalated ? (
            <Tip label="With Zesk">
              <span className="ws-state" data-state="PENDING" tabIndex={0} role="img" aria-label="Escalated to Zesk">
                <ArrowUpRight size={10} strokeWidth={3} aria-hidden />
              </span>
            </Tip>
          ) : null}
          {row.attention > 0 ? (
            <Tip label={`${row.attention} check${row.attention === 1 ? "" : "s"} need attention`}>
              <span className="ws-state" data-state={row.risk === "HIGH" ? "FAILED" : "WARNING"} tabIndex={0} role="img" aria-label={`${row.attention} checks need attention`}>
                <AlertTriangle size={10} strokeWidth={3} aria-hidden />
              </span>
            </Tip>
          ) : null}
        </span>
      ),
    },
    { key: "views", head: "Verified views", align: "right", wide: true, cell: (row) => (row.latestViews && row.verificationStatus === "VERIFIED" ? fullCount(row.latestViews) : <span className="amuted">—</span>) },
    { key: "when", head: "Submitted", align: "right", wide: true, cell: (row) => <span className="amuted">{relativeTime(row.submittedAt)}</span> },
  ];

  return (
    <AppShell section="brand" title="Reviews" subtitle="Open a post to watch it, see its numbers and checks, then approve or reject. Approval starts tracking; payment follows settlement.">
      <Toolbar
        search={text}
        onSearch={setText}
        placeholder="Search creator or campaign"
        filter={
          <StatusFilter
            value={status}
            onChange={setStatus}
            counts={{ PENDING_REVIEW: count("PENDING_REVIEW"), VERIFICATION_REQUIRED: count("VERIFICATION_REQUIRED") }}
            options={[
              ["PENDING_REVIEW", "To review"],
              ["VERIFICATION_REQUIRED", "Being verified"],
              ["APPROVED", "Approved"],
              ["REJECTED", "Rejected"],
            ]}
          />
        }
      >
        {selected.size > 0 ? (
          <Button variant="primary" size="sm" disabled={busy} onClick={() => void approveSelected()}>
            <Check aria-hidden /> Approve {selected.size}
          </Button>
        ) : null}
      </Toolbar>

      <DataTable label="Submissions" rows={items} columns={columns} loading={query.isLoading} error={query.isError} onRetry={() => void query.refetch()} empty={status === "PENDING_REVIEW" ? "You are all caught up" : "Nothing here"} />

      <BrandDraftReview />
    </AppShell>
  );
}
