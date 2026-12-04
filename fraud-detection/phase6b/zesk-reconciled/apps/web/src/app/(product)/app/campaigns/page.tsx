"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { Compass, RotateCcw, Search } from "lucide-react";
import { AppShell } from "@/components/app-shell";
import { Badge, Button, EmptyState, Progress, Skeleton } from "@/components/ui";
import { api, type MyCampaignItem, type MyCampaigns } from "@/lib/api";
import { daysLeft, formatDate, humanize } from "@/lib/utils";

const FILTERS = [
  ["all", "All"],
  ["action", "Needs action"],
  ["active", "Active"],
  ["applied", "Applications"],
  ["closed", "Closed"],
] as const;
type Filter = (typeof FILTERS)[number][0];

function matches(item: MyCampaignItem, filter: Filter): boolean {
  const closed = item.participation.closedReason !== null;
  switch (filter) {
    case "action":
      return !closed && item.nextAction.tone === "action";
    case "active":
      return !closed && item.participation.state === "JOINED";
    case "applied":
      return item.participation.state.startsWith("APPLICATION") || (item.appliedAt !== null && item.joinedAt === null);
    case "closed":
      return closed;
    default:
      return true;
  }
}

const EMPTY: Record<Filter, { title: string; body: string }> = {
  all: { title: "No campaigns yet", body: "Join a campaign on Discover. It shows up here with your progress and next step." },
  action: { title: "Nothing needs you right now", body: "When a campaign is waiting on a post, draft or revision from you, it shows here." },
  active: { title: "No active campaigns", body: "Campaigns you have joined that are still open appear here." },
  applied: { title: "No applications", body: "Campaigns marked Apply to join show your application status here." },
  closed: { title: "No closed campaigns", body: "Campaigns move here after they end or their budget is used." },
};

function statusLabel(item: MyCampaignItem): { label: string; tone: "green" | "amber" | "red" | "neutral" } {
  if (item.participation.state === "APPLICATION_PENDING") return { label: "Application pending", tone: "amber" };
  if (item.participation.state === "APPLICATION_DECLINED") return { label: "Application declined", tone: "red" };
  if (item.participation.closedReason) return { label: "Closed", tone: "neutral" };
  if (item.participation.state === "JOINED") return { label: "Joined", tone: "green" };
  return { label: humanize(item.participation.state), tone: "neutral" };
}

export default function MyCampaignsPage() {
  // Filters live in the URL; Suspense lets the shell prerender while they are read.
  return (
    <React.Suspense fallback={<Skeleton className="mx-auto mt-10 h-64 w-[min(100%-2rem,76rem)]" />}>
      <MyCampaignsView />
    </React.Suspense>
  );
}

function MyCampaignsView() {
  const params = useSearchParams();
  const router = useRouter();
  const filter = (FILTERS.find(([key]) => key === params.get("status"))?.[0] ?? "all") as Filter;
  const [search, setSearch] = React.useState(params.get("q") ?? "");

  const query = useQuery({ queryKey: ["campaigns", "mine"], queryFn: () => api<MyCampaigns>("/campaigns/mine") });
  const items = query.data?.items ?? [];
  const needle = search.trim().toLowerCase();
  const visible = items.filter(
    (item) =>
      matches(item, filter) &&
      (!needle || `${item.campaign.title} ${item.campaign.brand.name}`.toLowerCase().includes(needle)),
  );

  function setFilter(next: Filter) {
    const url = new URLSearchParams(params.toString());
    if (next === "all") url.delete("status");
    else url.set("status", next);
    router.replace(`/app/campaigns${url.size ? `?${url}` : ""}`, { scroll: false });
  }

  return (
    <AppShell
      section="creator"
      title="My campaigns"
      subtitle="Every campaign you joined or applied to, how close each post is to qualifying, and what to do next."
      actions={
        <Button asChild variant="outline">
          <Link href="/discover">
            <Compass aria-hidden className="h-4 w-4" /> Find campaigns
          </Link>
        </Button>
      }
    >
      <div className="toolbar">
        <label className="toolbar-search">
          <Search aria-hidden size={16} />
          <span className="sr-only">Search my campaigns</span>
          <input
            type="search"
            className="app-input"
            placeholder="Search by campaign or brand"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
          />
        </label>
        <div className="segmented" role="group" aria-label="Filter by status">
          {FILTERS.map(([key, label]) => {
            const count = items.filter((item) => matches(item, key)).length;
            return (
              <button key={key} type="button" aria-pressed={filter === key} onClick={() => setFilter(key)}>
                {label}
                <span className="segmented-count">{count}</span>
              </button>
            );
          })}
        </div>
      </div>

      {query.isLoading ? (
        <div className="mt-5 space-y-3">
          {[0, 1, 2].map((index) => (
            <Skeleton key={index} className="h-28 w-full" />
          ))}
        </div>
      ) : query.isError ? (
        <div className="mt-5" role="alert">
          <EmptyState
            title="Your campaigns did not load"
            description="Nothing was lost. Try again in a moment."
            action={
              <Button variant="outline" onClick={() => void query.refetch()}>
                <RotateCcw aria-hidden className="h-4 w-4" /> Try again
              </Button>
            }
          />
        </div>
      ) : visible.length === 0 ? (
        <div className="mt-5">
          <EmptyState
            title={needle ? "No campaigns match that search" : EMPTY[filter].title}
            description={needle ? "Check the spelling, or clear the search." : EMPTY[filter].body}
            action={
              needle ? (
                <Button variant="outline" onClick={() => setSearch("")}>
                  Clear search
                </Button>
              ) : filter === "all" ? (
                <Button asChild variant="dark">
                  <Link href="/discover">Find a campaign</Link>
                </Button>
              ) : undefined
            }
          />
        </div>
      ) : (
        <ul className="my-campaigns">
          {visible.map((item) => (
            <CampaignRow key={item.campaign.id} item={item} />
          ))}
        </ul>
      )}
    </AppShell>
  );
}

function CampaignRow({ item }: { item: MyCampaignItem }) {
  const { campaign, nextAction } = item;
  const status = statusLabel(item);
  const count = (record: Partial<Record<string, number>>, key: string) => record[key] ?? 0;
  const inReview = count(item.submissions, "VERIFICATION_REQUIRED") + count(item.submissions, "PENDING_REVIEW");
  return (
    <li className="my-campaign">
      <div className="my-campaign-main">
        <div className="flex flex-wrap items-center gap-2">
          <Badge tone={status.tone}>{status.label}</Badge>
          {campaign.isDemo ? <Badge tone="neutral">Sandbox</Badge> : null}
          {campaign.requiresDraftReview ? <Badge tone="blue">Draft review</Badge> : null}
        </div>
        <Link href={`/campaigns/${campaign.slug}`} className="my-campaign-title">
          {campaign.title}
        </Link>
        <p className="my-campaign-meta">
          {campaign.brand.name} · {campaign.rateLabel} · {daysLeft(campaign.endsAt)}
          {item.joinedAt ? ` · joined ${formatDate(item.joinedAt)}` : item.appliedAt ? ` · applied ${formatDate(item.appliedAt)}` : ""}
        </p>
      </div>

      {item.participation.state === "JOINED" ? (
        <div className="my-campaign-progress">
          <p>
            <span>Best verified post</span>
            <strong>
              {item.bestVerifiedViews ? Number(item.bestVerifiedViews).toLocaleString("en-IN") : "0"} /{" "}
              {item.minimumEligibleViews.toLocaleString("en-IN")} views
            </strong>
          </p>
          <Progress value={item.qualificationPercent} label={`Progress toward ${item.minimumEligibleViews} qualifying views`} />
          <p className="my-campaign-counts">
            {item.submissionTotal} {item.submissionTotal === 1 ? "submission" : "submissions"}
            {count(item.submissions, "APPROVED") ? ` · ${count(item.submissions, "APPROVED")} approved` : ""}
            {inReview ? ` · ${inReview} in review` : ""}
            {count(item.submissions, "REJECTED") ? ` · ${count(item.submissions, "REJECTED")} rejected` : ""}
            {campaign.requiresDraftReview
              ? ` · ${Object.values(item.drafts).reduce<number>((sum, value) => sum + (value ?? 0), 0)} drafts`
              : ""}
          </p>
        </div>
      ) : null}

      <div className="my-campaign-action">
        {nextAction.href ? (
          <Button asChild size="sm" variant={nextAction.tone === "action" ? "dark" : "outline"}>
            <Link href={nextAction.href}>
              {nextAction.label}
              <span className="sr-only"> for {campaign.title}</span>
            </Link>
          </Button>
        ) : (
          <Badge tone={nextAction.tone === "waiting" ? "amber" : "neutral"}>{nextAction.label}</Badge>
        )}
      </div>
    </li>
  );
}
