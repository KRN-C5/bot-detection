"use client";

import Link from "next/link";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowUpRight,
  BarChart3,
  CheckCircle2,
  CircleDollarSign,
  Clock3,
  Loader2,
  PlusCircle,
  Send,
  Users,
  Wallet,
} from "lucide-react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import type { PublicCampaign } from "@clipx/contracts";
import { AppShell } from "@/components/app-shell";
import { Badge, Button, Card, EmptyState, Progress, Skeleton, StatusBadge } from "@/components/ui";
import { useToast } from "@/components/providers";
import { api, ApiError } from "@/lib/api";
import { formatDate, humanize, rupees, rupeesCompact } from "@/lib/utils";

interface BrandDashboard {
  metrics: {
    activeCampaigns: number;
    totalBudgetMinor: string;
    totalAllocatedMinor: string;
    pendingReviews: number;
    creators: number;
  };
  campaigns: PublicCampaign[];
  recentSubmissions: Array<{
    id: string;
    status: string;
    platform: string;
    submittedAt: string;
    creator: string;
    campaign: string;
    campaignId: string;
    url: string;
  }>;
}

interface CreatorRow {
  id: string;
  name: string;
  username: string | null;
  campaigns: string[];
  joinedAt: string;
}

export default function BrandDashboardPage() {
  const { toast } = useToast();
  const queryClient = useQueryClient();

  const dashboard = useQuery({
    queryKey: ["brand", "dashboard"],
    queryFn: () => api<BrandDashboard>("/brand/dashboard"),
  });
  const creators = useQuery({
    queryKey: ["brand", "creators"],
    queryFn: () => api<{ items: CreatorRow[] }>("/brand/creators"),
  });

  const submitForReview = useMutation({
    mutationFn: (campaign: PublicCampaign) =>
      api<{ campaignId: string; status: string }>(`/campaigns/${campaign.id}/submit-for-review`, {
        method: "POST",
        body: JSON.stringify({ expectedVersion: campaign.version }),
      }),
    onSuccess: async () => {
      toast({ title: "Sent for platform review", description: "Zesk checks the brief before funding.", tone: "success" });
      await queryClient.invalidateQueries({ queryKey: ["brand", "dashboard"] });
    },
    onError: (error) =>
      toast({
        title: "Could not submit",
        description: error instanceof ApiError ? error.message : "Try again.",
        tone: "error",
      }),
  });

  const fund = useMutation({
    mutationFn: async (campaign: PublicCampaign) => {
      const quote = await api<{ quote: { id: string } }>(`/campaigns/${campaign.id}/funding/quote`, {
        method: "POST",
        body: JSON.stringify({ rewardBudgetMinor: campaign.rewardBudgetMinor }),
      });
      return api<{ campaign: PublicCampaign; order: { status: string } }>(
        `/campaigns/${campaign.id}/funding/order`,
        {
          method: "POST",
          headers: {
            "Idempotency-Key": `web-fund-${campaign.id}-${quote.quote.id}`,
          },
          body: JSON.stringify({ quoteId: quote.quote.id, method: "SANDBOX" }),
        },
      );
    },
    onSuccess: async () => {
      toast({
        title: "Campaign funded in sandbox",
        description: "Funding posted to the ledger and the campaign is now live.",
        tone: "success",
      });
      await queryClient.invalidateQueries({ queryKey: ["brand", "dashboard"] });
    },
    onError: (error) =>
      toast({
        title: "Funding failed",
        description: error instanceof ApiError ? error.message : "Try again.",
        tone: "error",
      }),
  });

  const data = dashboard.data;
  const campaigns = data?.campaigns ?? [];
  const chartData = campaigns.map((campaign) => ({
    name: campaign.title.length > 18 ? `${campaign.title.slice(0, 18)}…` : campaign.title,
    budget: Number(campaign.rewardBudgetMinor) / 100,
    allocated: Number(campaign.allocatedMinor) / 100,
  }));

  return (
    <AppShell
      section="brand"
      title="Brand workspace"
      subtitle="Fund campaigns, review creator work, and watch every reward allocation post to the ledger."
      actions={
        <>
          <Button asChild variant="outline">
            <Link href="/brand/review">
              Review queue
              {data?.metrics.pendingReviews ? (
                <span className="rounded-full bg-accent px-1.5 py-0.5 text-xs font-bold text-[var(--on-accent)]">
                  {data.metrics.pendingReviews}
                </span>
              ) : null}
            </Link>
          </Button>
          <Button asChild variant="dark">
            <Link href="/brand/new">
              <PlusCircle className="h-4 w-4" /> New campaign
            </Link>
          </Button>
        </>
      }
    >
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Metric
          label="Active campaigns"
          value={String(data?.metrics.activeCampaigns ?? 0)}
          icon={BarChart3}
          loading={dashboard.isLoading}
        />
        <Metric
          label="Total reward budget"
          value={rupeesCompact(data?.metrics.totalBudgetMinor ?? "0")}
          icon={CircleDollarSign}
          loading={dashboard.isLoading}
        />
        <Metric
          label="Allocated to creators"
          value={rupeesCompact(data?.metrics.totalAllocatedMinor ?? "0")}
          icon={Wallet}
          loading={dashboard.isLoading}
        />
        <Metric
          label="Creators joined"
          value={String(data?.metrics.creators ?? 0)}
          icon={Users}
          loading={dashboard.isLoading}
        />
      </div>

      <div className="mt-6 grid gap-4 lg:grid-cols-[1.5fr_0.8fr]">
        <Card className="p-5">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2 className="text-sm font-semibold text-ink">Budget vs allocated</h2>
              <p className="mt-1 text-xs text-muted">
                Reward budget and creator allocation per campaign, in rupees.
              </p>
            </div>
            <Badge tone="neutral">INR</Badge>
          </div>
          <div className="mt-4 h-64">
            {dashboard.isLoading ? (
              <Skeleton className="h-full w-full" />
            ) : chartData.length === 0 ? (
              <div className="grid h-full place-items-center rounded-xl border border-dashed border-line-light">
                <p className="text-xs text-muted">Create a campaign to see the allocation chart.</p>
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={chartData} barGap={6}>
                  <CartesianGrid stroke="var(--border)" vertical={false} />
                  <XAxis dataKey="name" tick={{ fontSize: 12, fill: "var(--text-muted)" }} axisLine={false} tickLine={false} />
                  <YAxis
                    tick={{ fontSize: 12, fill: "var(--text-muted)" }}
                    axisLine={false}
                    tickLine={false}
                    width={54}
                    tickFormatter={(value: number) => rupeesCompact(BigInt(Math.round(value * 100)))}
                  />
                  <Tooltip
                    cursor={{ fill: "var(--surface-2)" }}
                    contentStyle={{
                      borderRadius: 10,
                      border: "1px solid var(--border)", background: "var(--surface)", color: "var(--text)",
                      fontSize: 11,
                      boxShadow: "var(--shadow-pop)",
                    }}
                    formatter={(value) => rupees(BigInt(Math.round(Number(value) * 100)))}
                  />
                  <Bar dataKey="budget" name="Reward budget" fill="var(--text-muted)" radius={[4, 4, 0, 0]} maxBarSize={34} />
                  <Bar dataKey="allocated" name="Allocated" fill="var(--accent)" radius={[4, 4, 0, 0]} maxBarSize={34} />
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>
        </Card>

        <Card className="p-5">
          <h2 className="text-sm font-semibold text-ink">Needs attention</h2>
          <div className="mt-4 space-y-3">
            <Attention
              label="Submissions waiting for review"
              value={data?.metrics.pendingReviews ?? 0}
              href="/brand/review"
            />
            <Attention
              label="Drafts to submit"
              value={campaigns.filter((campaign) => campaign.status === "DRAFT").length}
              href="/brand"
            />
            <Attention
              label="Approved, awaiting funding"
              value={campaigns.filter((campaign) => ["APPROVED", "FUNDING_REQUIRED"].includes(campaign.status)).length}
              href="/brand"
            />
          </div>
          <div className="mt-5 rounded-lg bg-paper-2 p-3">
            <p className="text-xs leading-relaxed text-muted">
              Funding uses the sandbox payment adapter. A 10% brand fee is added on top of the reward
              budget and posted as a separate ledger line.
            </p>
          </div>
        </Card>
      </div>

      <section className="mt-8">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold text-ink">Your campaigns</h2>
          <Link href="/brand/new" className="text-xs font-semibold text-gold-deep">
            Create new
          </Link>
        </div>
        <Card className="mt-3 overflow-hidden">
          {dashboard.isLoading ? (
            <div className="space-y-2 p-4">
              {[0, 1, 2].map((index) => (
                <Skeleton key={index} className="h-20 w-full" />
              ))}
            </div>
          ) : campaigns.length === 0 ? (
            <div className="p-6">
              <EmptyState
                title="No campaigns yet"
                description="Create a CPM campaign, set the frozen rules, then send it for platform review."
                action={
                  <Button asChild variant="dark" size="sm">
                    <Link href="/brand/new">Create a campaign</Link>
                  </Button>
                }
              />
            </div>
          ) : (
            <div className="divide-y divide-line-light">
              {campaigns.map((campaign) => (
                <div key={campaign.id} className="p-4 sm:p-5">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <StatusBadge status={campaign.status} />
                        {campaign.isDemo ? <Badge tone="neutral">Demo</Badge> : null}
                        <span className="text-xs text-muted">v{campaign.version}</span>
                      </div>
                      <Link
                        href={`/campaigns/${campaign.slug}`}
                        className="mt-2 block text-sm font-semibold text-ink hover:underline"
                      >
                        {campaign.title}
                      </Link>
                      <p className="mt-0.5 text-xs text-muted">
                        {campaign.rateLabel} · {campaign.platforms.map(humanize).join(" / ")} ·{" "}
                        {campaign.endsAt ? `ends ${formatDate(campaign.endsAt)}` : "no end date"}
                      </p>
                    </div>
                    <div className="text-right">
                      <p className="text-xs font-semibold text-muted-2">
                        Budget
                      </p>
                      <p className="mt-0.5 text-sm font-semibold text-ink">
                        {rupees(campaign.rewardBudgetMinor)}
                      </p>
                    </div>
                  </div>

                  <div className="mt-3">
                    <Progress value={campaign.capacityPercent} />
                    <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-xs text-muted">
                      <span>
                        {campaign.capacityPercent.toFixed(0)}% allocated · {campaign.creatorCount} creators
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <Clock3 className="h-3 w-3" /> {campaign.status === "ACTIVE" ? "Live" : "Not live"}
                      </span>
                    </div>
                  </div>

                  <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-line-light pt-3">
                    <Button asChild variant="ghost" size="sm">
                      <Link href={`/campaigns/${campaign.slug}`}>
                        Preview <ArrowUpRight className="h-3 w-3" />
                      </Link>
                    </Button>
                    {campaign.status === "DRAFT" ? (
                      <Button
                        variant="dark"
                        size="sm"
                        disabled={submitForReview.isPending}
                        onClick={() => submitForReview.mutate(campaign)}
                      >
                        {submitForReview.isPending ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <Send className="h-3.5 w-3.5" />
                        )}
                        Submit for review
                      </Button>
                    ) : null}
                    {["APPROVED", "FUNDING_REQUIRED"].includes(campaign.status) ? (
                      <Button
                        variant="gold"
                        size="sm"
                        disabled={fund.isPending}
                        onClick={() => fund.mutate(campaign)}
                      >
                        {fund.isPending ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <CircleDollarSign className="h-3.5 w-3.5" />
                        )}
                        Fund sandbox
                      </Button>
                    ) : null}
                    {campaign.status === "PENDING_REVIEW" ? (
                      <span className="inline-flex items-center gap-1.5 text-xs text-muted">
                        <Clock3 className="h-3 w-3" /> Waiting for platform review
                      </span>
                    ) : null}
                    {campaign.status === "ACTIVE" ? (
                      <span className="inline-flex items-center gap-1.5 text-xs text-success">
                        <CheckCircle2 className="h-3 w-3" /> Accepting submissions
                      </span>
                    ) : null}
                  </div>
                </div>
              ))}
            </div>
          )}
        </Card>
      </section>

      <div className="mt-8 grid gap-4 lg:grid-cols-2">
        <section>
          <h2 className="text-sm font-semibold text-ink">Recent submissions</h2>
          <Card className="mt-3 overflow-hidden">
            {dashboard.isLoading ? (
              <div className="p-4">
                <Skeleton className="h-24 w-full" />
              </div>
            ) : (data?.recentSubmissions.length ?? 0) === 0 ? (
              <div className="p-5 text-center text-xs text-muted">No submissions yet.</div>
            ) : (
              <div className="divide-y divide-line-light">
                {data?.recentSubmissions.map((submission) => (
                  <div key={submission.id} className="flex items-center gap-3 px-4 py-3">
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-xs font-semibold text-ink">{submission.creator}</p>
                      <p className="mt-0.5 truncate text-xs text-muted">
                        {submission.campaign} · {humanize(submission.platform)} ·{" "}
                        {formatDate(submission.submittedAt)}
                      </p>
                    </div>
                    <StatusBadge status={submission.status} />
                  </div>
                ))}
              </div>
            )}
          </Card>
        </section>

        <section>
          <h2 className="text-sm font-semibold text-ink">Creators in your campaigns</h2>
          <Card className="mt-3 overflow-hidden">
            {creators.isLoading ? (
              <div className="p-4">
                <Skeleton className="h-24 w-full" />
              </div>
            ) : (creators.data?.items.length ?? 0) === 0 ? (
              <div className="p-5 text-center text-xs text-muted">No creators have joined yet.</div>
            ) : (
              <div className="divide-y divide-line-light">
                {creators.data?.items.slice(0, 6).map((creator) => (
                  <div key={creator.id} className="flex items-center gap-3 px-4 py-3">
                    <span className="grid h-8 w-8 place-items-center rounded-full bg-ink text-xs font-semibold text-paper">
                      {creator.name.charAt(0)}
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-xs font-semibold text-ink">{creator.name}</p>
                      <p className="mt-0.5 truncate text-xs text-muted">
                        {creator.campaigns.join(" · ")}
                      </p>
                    </div>
                    <span className="text-xs text-muted">{creator.campaigns.length} campaign{creator.campaigns.length === 1 ? "" : "s"}</span>
                  </div>
                ))}
              </div>
            )}
          </Card>
        </section>
      </div>
    </AppShell>
  );
}

function Metric({
  label,
  value,
  icon: Icon,
  loading,
}: {
  label: string;
  value: string;
  icon: React.ElementType;
  loading: boolean;
}) {
  return (
    <Card className="p-5">
      <div className="flex items-center justify-between">
        <p className="text-xs font-semibold text-muted-2">{label}</p>
        <Icon className="h-4 w-4 text-gold-deep" />
      </div>
      {loading ? (
        <Skeleton className="mt-2 h-8 w-24" />
      ) : (
        <p className="mt-2 font-display text-3xl tracking-tight text-ink">{value}</p>
      )}
    </Card>
  );
}

function Attention({ label, value, href }: { label: string; value: number; href: string }) {
  return (
    <Link
      href={href}
      className="flex items-center justify-between rounded-lg border border-line-light bg-paper-2 px-3 py-2.5 transition hover:border-gold/50"
    >
      <span className="text-xs text-muted">{label}</span>
      <span className={`text-xs font-semibold ${value > 0 ? "text-gold-deep" : "text-ink"}`}>{value}</span>
    </Link>
  );
}
