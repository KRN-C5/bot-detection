"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { ArrowUpRight, ExternalLink, Info, Play, RotateCcw, ShieldCheck } from "lucide-react";
import { AppShell } from "@/components/app-shell";
import { Segmented } from "@/components/os/segmented";
import { Listbox } from "@/components/os/select";
import { Badge, Button, Card, EmptyState, Skeleton, StatusBadge } from "@/components/ui";
import { api, type SubmissionSummary } from "@/lib/api";
import { formatDate, humanize } from "@/lib/utils";

type FilterKey = "ALL" | "VERIFICATION_REQUIRED" | "PENDING_REVIEW" | "APPROVED" | "REJECTED" | "REMOVED" | "RETAINER";

interface FilterDef {
  key: FilterKey;
  label: string;
  match: (item: SubmissionSummary) => boolean;
  empty: { title: string; body: string };
  /** Only shown when at least one record matches. */
  conditional?: boolean;
}

const FILTERS: FilterDef[] = [
  {
    key: "ALL",
    label: "All",
    match: () => true,
    empty: { title: "No submissions yet", body: "Join a campaign, publish your post, then paste the live link on the campaign page." },
  },
  {
    key: "VERIFICATION_REQUIRED",
    label: "Verification required",
    match: (item) => item.reviewStatus === "VERIFICATION_REQUIRED" || item.reviewStatus === "VERIFYING" || item.reviewStatus === "SUBMITTED",
    empty: { title: "Nothing waiting on verification", body: "New posts start here while a person checks the views and evidence." },
  },
  {
    key: "PENDING_REVIEW",
    label: "Pending review",
    match: (item) => item.reviewStatus === "PENDING_REVIEW",
    empty: { title: "Nothing with the brand", body: "Verified posts wait here for the brand's decision." },
  },
  {
    key: "APPROVED",
    label: "Approved",
    match: (item) => item.reviewStatus === "APPROVED",
    empty: { title: "No approved posts yet", body: "Approved posts start their tracking window and earn from verified views." },
  },
  {
    key: "REJECTED",
    label: "Rejected",
    match: (item) => item.reviewStatus === "REJECTED",
    empty: { title: "No rejected posts", body: "If a brand rejects a post, the reason and note appear here." },
  },
  {
    key: "REMOVED",
    label: "Deleted",
    match: (item) => item.reviewStatus === "WITHDRAWN" || item.reviewStatus === "INVALIDATED",
    empty: { title: "Nothing deleted", body: "Withdrawn or invalidated posts appear here." },
    conditional: true,
  },
  {
    key: "RETAINER",
    label: "Retainer",
    match: (item) => item.campaign?.rewardModel === "RETAINER",
    empty: { title: "No retainer posts", body: "Posts made under a retainer campaign appear here." },
    conditional: true,
  },
];

const SORTS = [
  ["newest", "Newest first"],
  ["oldest", "Oldest first"],
  ["views", "Most verified views"],
] as const;
type SortKey = (typeof SORTS)[number][0];

const REASONS: Record<string, string> = {
  OFF_BRIEF: "Off brief",
  MISSING_REQUIREMENT: "Missing a required hashtag or mention",
  LOW_QUALITY: "Quality does not meet the brief",
  DUPLICATE_CONTENT: "Duplicate or reposted content",
  SUSPECTED_FRAUD: "Suspected view fraud",
};

function sortItems(items: SubmissionSummary[], sort: SortKey): SubmissionSummary[] {
  const list = [...items];
  if (sort === "oldest") return list.sort((a, b) => Date.parse(a.submittedAt) - Date.parse(b.submittedAt));
  if (sort === "views") return list.sort((a, b) => Number(b.latestViews ?? -1) - Number(a.latestViews ?? -1));
  return list.sort((a, b) => Date.parse(b.submittedAt) - Date.parse(a.submittedAt));
}

export default function SubmissionsPage() {
  return (
    <React.Suspense fallback={<Skeleton className="mx-auto mt-10 h-64 w-[min(100%-2rem,76rem)]" />}>
      <SubmissionsView />
    </React.Suspense>
  );
}

function SubmissionsView() {
  const params = useSearchParams();
  const router = useRouter();
  const submissions = useQuery({
    queryKey: ["submissions", "me"],
    queryFn: () => api<{ items: SubmissionSummary[] }>("/submissions/me"),
  });

  const items = submissions.data?.items ?? [];
  const filters = FILTERS.filter((filter) => !filter.conditional || items.some(filter.match));
  const filter = filters.find((entry) => entry.key === params.get("status")) ?? filters[0]!;
  const sort = (SORTS.find(([key]) => key === params.get("sort"))?.[0] ?? "newest") as SortKey;
  const visible = sortItems(items.filter(filter.match), sort);

  function update(key: string, value: string | null) {
    const url = new URLSearchParams(params.toString());
    if (value) url.set(key, value);
    else url.delete(key);
    router.replace(`/app/submissions${url.size ? `?${url}` : ""}`, { scroll: false });
  }

  return (
    <AppShell
      section="creator"
      title="Submissions"
      subtitle="Every post you submitted, where it is in verification and review, and the decision attached to it."
      actions={
        <Button asChild variant="dark">
          <Link href="/app/campaigns">
            Submit another post <ArrowUpRight aria-hidden className="h-4 w-4" />
          </Link>
        </Button>
      }
    >
      <div className="atool">
        <Segmented
          className="ws-tabs"
          size="sm"
          label="Filter submissions by status"
          value={filter.key}
          onChange={(key) => update("status", key === "ALL" ? null : key)}
          options={filters.map((entry) => ({ value: entry.key, label: entry.label, count: items.filter(entry.match).length }))}
        />
        <div className="atool-end">
          <Listbox aria-label="Sort" size="sm" value={sort} onValueChange={(next) => update("sort", next === "newest" ? null : next)} options={SORTS.map(([value, label]) => ({ value, label }))} />
        </div>
      </div>

      <Card className="mt-4 overflow-hidden">
        {submissions.isLoading ? (
          <div className="space-y-2 p-4">
            {[0, 1, 2].map((index) => (
              <Skeleton key={index} className="h-20 w-full" />
            ))}
          </div>
        ) : submissions.isError ? (
          <div className="p-6" role="alert">
            <EmptyState
              title="Submissions did not load"
              description="Nothing was lost. Try again in a moment."
              action={
                <Button variant="outline" onClick={() => void submissions.refetch()}>
                  <RotateCcw aria-hidden className="h-4 w-4" /> Try again
                </Button>
              }
            />
          </div>
        ) : visible.length === 0 ? (
          <div className="p-6">
            <EmptyState
              title={filter.empty.title}
              description={filter.empty.body}
              action={
                filter.key === "ALL" ? (
                  <Button asChild variant="dark" size="sm">
                    <Link href="/discover">Find a campaign</Link>
                  </Button>
                ) : undefined
              }
            />
          </div>
        ) : (
          <ul className="divide-y divide-line-light">
            {visible.map((submission) => (
              <SubmissionRow key={submission.id} submission={submission} />
            ))}
          </ul>
        )}
      </Card>

      <div className="mt-6 flex gap-3 rounded-xl border border-line-light bg-paper p-4">
        <Info aria-hidden className="mt-0.5 h-4 w-4 shrink-0 text-gold-deep" />
        <div>
          <p className="text-sm font-semibold text-ink">Why verification takes time</p>
          <p className="mt-1 text-sm leading-relaxed text-muted">
            No platform is connected for view counts in this deployment, so a person reviews each post and records the
            evidence and the numbers. Zesk never estimates views to fill the gap.
          </p>
        </div>
      </div>
    </AppShell>
  );
}

function SubmissionRow({ submission }: { submission: SubmissionSummary }) {
  const campaignHref = `/campaigns/${submission.campaign?.slug ?? submission.campaignId}`;
  const decision = submission.decision;
  return (
    <li className="submission-row">
      <div className="submission-row-main">
        <div className="flex flex-wrap items-center gap-2">
          <StatusBadge status={submission.reviewStatus} />
          <Badge tone="neutral">{humanize(submission.platform)}</Badge>
          {submission.fromDraft ? <Badge tone="blue">From approved draft</Badge> : null}
          {submission.campaign?.isDemo ? <Badge tone="neutral">Sandbox</Badge> : null}
        </div>
        <Link href={`/app/submissions/${submission.id}`} className="submission-row-title">
          {submission.campaign?.title ?? "Campaign"}
        </Link>
        <p className="submission-row-meta">
          {submission.campaign?.brand ?? "Brand"} · submitted {formatDate(submission.submittedAt)}
        </p>
        <p className="flex flex-wrap items-center gap-x-4 gap-y-1">
          <Link href={`/app/submissions/${submission.id}`} className="submission-row-link">
            <Play aria-hidden className="h-3.5 w-3.5 shrink-0" />
            <span>Watch and see performance</span>
          </Link>
          <Link href={campaignHref} className="submission-row-link">
            <span>Campaign</span>
          </Link>
          <a href={submission.url} target="_blank" rel="noreferrer" className="submission-row-link">
            <ExternalLink aria-hidden className="h-3.5 w-3.5 shrink-0" />
            <span>Original post</span>
            <span className="sr-only">(opens in a new tab)</span>
          </a>
        </p>
        {decision && (decision.note || decision.reasonCode) ? (
          <div className="submission-decision" data-decision={decision.decision}>
            <p className="submission-decision-label">
              {decision.decision === "REJECT" ? "Rejected" : decision.decision === "APPROVE" ? "Approved" : "Brand asked"}
              {decision.reasonCode ? `: ${REASONS[decision.reasonCode] ?? humanize(decision.reasonCode)}` : ""} ·{" "}
              {formatDate(decision.createdAt)}
            </p>
            {decision.note ? <p>{decision.note}</p> : null}
          </div>
        ) : null}
      </div>
      <dl className="submission-row-stats">
        <div>
          <dt>Verified views</dt>
          <dd>{submission.latestViews ? Number(submission.latestViews).toLocaleString("en-IN") : "Not verified"}</dd>
        </div>
        <div>
          <dt>Evidence</dt>
          <dd>
            {submission.evidence ? (
              <>
                <ShieldCheck aria-hidden className="inline h-3.5 w-3.5 text-gold-deep" />{" "}
                {submission.evidence.source === "MANUAL" ? "Checked by a person" : "Platform API"},{" "}
                {formatDate(submission.evidence.observedAt)}
                {submission.evidence.url ? (
                  <>
                    {" "}
                    <a href={submission.evidence.url} target="_blank" rel="noreferrer" className="underline">
                      view
                    </a>
                  </>
                ) : null}
              </>
            ) : (
              humanize(submission.verificationStatus)
            )}
          </dd>
        </div>
      </dl>
    </li>
  );
}
