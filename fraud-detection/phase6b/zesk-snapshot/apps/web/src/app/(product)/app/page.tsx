"use client";

import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import {
  ArrowDownToLine,
  ArrowRight,
  ArrowUpRight,
  BadgeCheck,
  Clock3,
  Compass,
  Sparkles,
  Wallet,
} from "lucide-react";
import { AppShell } from "@/components/app-shell";
import { CampaignCard } from "@/components/campaign-card";
import { ActiveCampaigns, SetupChecklist } from "@/components/creator-overview";
import { Badge, Button, Card, EmptyState, Skeleton, StatusBadge } from "@/components/ui";
import { api, type MyCampaigns, type Recommendations, type SubmissionSummary, type WalletSummary } from "@/lib/api";
import { formatDate, formatShortDate, humanize, rupees } from "@/lib/utils";

export default function CreatorOverviewPage() {
  const wallet = useQuery({
    queryKey: ["wallet"],
    queryFn: () => api<WalletSummary>("/wallet"),
  });
  const submissions = useQuery({
    queryKey: ["submissions", "me"],
    queryFn: () => api<{ items: SubmissionSummary[] }>("/submissions/me"),
  });
  const campaigns = useQuery({
    queryKey: ["campaigns", "recommended", 4],
    queryFn: () => api<Recommendations>("/campaigns/recommended?limit=4"),
  });
  const mine = useQuery({
    queryKey: ["campaigns", "mine"],
    queryFn: () => api<MyCampaigns>("/campaigns/mine"),
  });

  const data = wallet.data;
  const submissionItems = submissions.data?.items ?? [];

  return (
    <AppShell
      section="creator"
      title="Your workspace"
      subtitle="Campaigns, submissions, and the money behind them. Every balance here is a projection of the ledger."
      actions={
        <>
          <Button asChild variant="outline">
            <Link href="/discover">
              <Compass className="h-4 w-4" /> Find campaigns
            </Link>
          </Button>
          <Button asChild variant="dark">
            <Link href="/app/wallet">
              <ArrowDownToLine className="h-4 w-4" /> Withdraw
            </Link>
          </Button>
        </>
      }
    >
      <SetupChecklist data={mine.data} loading={mine.isLoading} error={mine.isError} onRetry={() => void mine.refetch()} />
      <ActiveCampaigns data={mine.data} loading={mine.isLoading} />

      <div className="mt-8 grid gap-4 lg:grid-cols-[1.35fr_0.65fr]">
        <div className="relative overflow-hidden rounded-2xl bg-ink p-6 text-paper sm:p-7">

          <div className="relative">
            <div className="flex items-center justify-between">
              <p className="text-xs font-semibold text-paper/70">
                Available to withdraw
              </p>
              <Badge tone="dark">INR · sandbox</Badge>
            </div>
            {wallet.isLoading ? (
              <div className="mt-4 h-12 w-52 animate-pulse rounded-lg bg-white/10" />
            ) : (
              <p className="mt-3 font-display text-[2.6rem] leading-none tracking-tight sm:text-5xl">
                {rupees(data?.availableMinor ?? "0")}
              </p>
            )}
            <div className="mt-6 grid grid-cols-2 gap-4 border-t border-white/10 pt-4 sm:grid-cols-3">
              <MiniStat label="Pending settlement" value={rupees(data?.pendingMinor ?? "0")} />
              <MiniStat label="Held for review" value={rupees(data?.heldMinor ?? "0")} />
              <MiniStat label="Lifetime earned" value={rupees(data?.lifetimeMinor ?? "0")} />
            </div>
            <div className="mt-6 flex flex-wrap items-center gap-3">
              <Button asChild variant="gold" size="sm">
                <Link href="/app/wallet">Open wallet</Link>
              </Button>
              <p className="text-xs text-paper/70">
                {data?.nextSettlementAt
                  ? `Next settlement ${formatDate(data.nextSettlementAt)}`
                  : "No settlement scheduled yet"}
              </p>
            </div>
          </div>
        </div>

        <Card className="p-6">
          <div className="flex items-center justify-between">
            <p className="text-xs font-semibold text-muted-2">
              This month
            </p>
            <Sparkles className="h-4 w-4 text-gold-deep" />
          </div>
          {wallet.isLoading ? (
            <Skeleton className="mt-4 h-9 w-32" />
          ) : (
            <p className="mt-3 font-display text-3xl tracking-tight text-ink">
              {rupees(data?.thisMonthMinor ?? "0")}
            </p>
          )}
          <p className="mt-1 text-xs text-muted">Net earnings posted since the 1st.</p>

          <div className="mt-6 space-y-3 border-t border-line-light pt-4">
            <div className="flex items-center justify-between text-xs">
              <span className="text-muted">Service fee</span>
              <span className="font-semibold text-ink">5% at settlement</span>
            </div>
            <div className="flex items-center justify-between text-xs">
              <span className="text-muted">Payout mode</span>
              <span className="font-semibold text-ink">Sandbox</span>
            </div>
            <div className="flex items-center justify-between text-xs">
              <span className="text-muted">Currency</span>
              <span className="font-semibold text-ink">INR · paise</span>
            </div>
          </div>

          <div className="mt-5 rounded-lg bg-paper-2 p-3">
            <p className="text-xs leading-relaxed text-muted">
              <span className="font-semibold text-ink">Sandbox only.</span> Withdrawals move demo
              money through the real ledger path. No bank transfer is initiated.
            </p>
          </div>
        </Card>
      </div>

      <div className="mt-8 grid gap-6 lg:grid-cols-[1.35fr_0.65fr]">
        <section>
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-ink">Recent submissions</h2>
            <Link href="/app/submissions" className="text-xs font-semibold text-gold-deep">
              View all
            </Link>
          </div>

          <div className="mt-3">
            {submissions.isLoading ? (
              <div className="space-y-2">
                {[0, 1, 2].map((index) => (
                  <Skeleton key={index} className="h-16 w-full" />
                ))}
              </div>
            ) : submissionItems.length === 0 ? (
              <EmptyState
                title="No clips submitted yet"
                description="Join a campaign, publish your clip, then submit the post URL. Verification comes next."
                action={
                  <Button asChild variant="dark" size="sm">
                    <Link href="/discover">Find a campaign</Link>
                  </Button>
                }
              />
            ) : (
              <div className="divide-y divide-line-light overflow-hidden rounded-xl border border-line-light bg-paper">
                {submissionItems.slice(0, 5).map((submission) => (
                  <Link
                    key={submission.id}
                    href={`/campaigns/${submission.campaign?.slug ?? submission.campaignId}`}
                    className="flex items-center gap-3 px-4 py-3.5 transition hover:bg-paper-2"
                  >
                    <span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-paper-2 text-xs font-semibold uppercase text-gold-deep">
                      {submission.platform.slice(0, 2)}
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-xs font-semibold text-ink">
                        {submission.campaign?.title ?? "Campaign"}
                      </p>
                      <p className="mt-0.5 truncate text-xs text-muted">
                        {submission.campaign?.brand ?? humanize(submission.platform)} · submitted{" "}
                        {formatShortDate(submission.submittedAt)}
                      </p>
                    </div>
                    <div className="hidden text-right sm:block">
                      <p className="text-xs text-muted-2">Views</p>
                      <p className="text-xs font-semibold text-ink">
                        {submission.latestViews ? Number(submission.latestViews).toLocaleString("en-IN") : "—"}
                      </p>
                    </div>
                    <StatusBadge status={submission.reviewStatus} />
                  </Link>
                ))}
              </div>
            )}
          </div>

          <div className="mt-8">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-ink">
                {campaigns.data?.basis === "newest" ? "New campaigns" : "Campaigns for you"}
              </h2>
              <Link href="/discover" className="text-xs font-semibold text-gold-deep">
                Browse all
              </Link>
            </div>
            <div className="mt-3 grid gap-3 sm:grid-cols-2">
              {campaigns.isLoading
                ? [0, 1].map((index) => <Skeleton key={index} className="h-56 w-full" />)
                : (campaigns.data?.items ?? []).slice(0, 2).map((campaign) => (
                    <CampaignCard key={campaign.id} campaign={campaign} />
                  ))}
            </div>
          </div>
        </section>

        <aside>
          <h2 className="text-sm font-semibold text-ink">Earnings</h2>
          <div className="mt-3 rounded-xl border border-line-light bg-paper">
            {wallet.isLoading ? (
              <div className="space-y-2 p-4">
                <Skeleton className="h-12 w-full" />
                <Skeleton className="h-12 w-full" />
              </div>
            ) : (data?.earnings.length ?? 0) === 0 ? (
              <div className="p-5 text-center">
                <Wallet className="mx-auto h-5 w-5 text-muted-2" />
                <p className="mt-2 text-xs font-semibold text-ink">No earnings yet</p>
                <p className="mt-1 text-xs leading-relaxed text-muted">
                  Earnings appear after a campaign settles and the payout round is released.
                </p>
              </div>
            ) : (
              <ul className="divide-y divide-line-light">
                {data?.earnings.map((earning) => (
                  <li key={earning.id} className="flex items-center justify-between gap-3 px-4 py-3">
                    <div>
                      <p className="text-xs font-semibold text-ink">{rupees(earning.netMinor)}</p>
                      <p className="mt-0.5 text-xs text-muted">{formatShortDate(earning.createdAt)}</p>
                    </div>
                    <StatusBadge status={earning.status} />
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div className="mt-4 rounded-xl border border-line-light bg-paper p-4">
            <p className="flex items-center gap-1.5 text-xs font-semibold text-ink">
              <BadgeCheck className="h-3.5 w-3.5 text-gold-deep" /> How verification works
            </p>
            <p className="mt-1.5 text-xs leading-relaxed text-muted">
              Platform APIs are not connected in this pilot. An admin reviews the post and records an
              evidence link and view count. Nothing is estimated.
            </p>
            <Link
              href="/app/submissions"
              className="mt-3 inline-flex items-center gap-1 text-xs font-semibold text-gold-deep"
            >
              Open submissions <ArrowRight className="h-3 w-3" />
            </Link>
          </div>

          <div className="mt-4 rounded-xl border border-gold/25 bg-gold-pale/50 p-4">
            <p className="flex items-center gap-1.5 text-xs font-semibold text-gold-deep">
              <Clock3 className="h-3.5 w-3.5" /> Settlement window
            </p>
            <p className="mt-1.5 text-xs leading-relaxed text-gold-deep/80">
              Tracking runs for the campaign&apos;s configured window. Settlement then waits for the
              brand and finance to release the payout round.
            </p>

          </div>
        </aside>
      </div>

      <div className="mt-8 flex flex-col gap-3 rounded-xl border border-line-light bg-paper px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-xs text-muted">
          Looking for your creator profile? Public profiles are part of the next phase.
        </p>
        <Link
          href="/discover"
          className="inline-flex items-center gap-1 text-xs font-semibold text-ink"
        >
          Keep exploring <ArrowUpRight className="h-3 w-3" />
        </Link>
      </div>
    </AppShell>
  );
}

function MiniStat({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <p className="text-xs text-paper/70">{label}</p>
      <p className="mt-1 text-sm font-semibold text-paper">{value}</p>
    </div>
  );
}
