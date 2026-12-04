"use client";

import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { ArrowRight, Building2, ListChecks, Megaphone, ShieldAlert, Users, Wallet } from "lucide-react";
import { actionLabel, AdminPage, relativeTime, useCan } from "@/components/admin/kit";
import { InfoTip } from "@/components/os/tooltip";
import { api } from "@/lib/api";
import { rupees, rupeesCompact } from "@/lib/utils";

interface Dashboard {
  overview: {
    users: number;
    creators: number;
    brands: number;
    activeCampaigns: number;
    pendingSubmissions: number;
    pendingPayouts: number;
    openIssues: number;
    newInquiries: number;
    revenueMinor: string | null;
  };
  metrics: { pendingCampaigns: number; pendingReviews: number; verificationQueue: number; openFraud: number };
  postedRounds: Array<{ id: string; campaign: string; status: string; netMinor: string; createdAt: string }>;
  recentAudit: Array<{ id: string; actor: string; action: string; targetType: string; createdAt: string }>;
}

/**
 * The console's first screen answers one question: what needs me now? Work that is
 * waiting comes first and is marked; totals follow; history is last.
 */
export default function AdminOverviewPage() {
  const can = useCan();
  const query = useQuery({ queryKey: ["admin", "dashboard"], queryFn: () => api<Dashboard>("/admin/dashboard"), refetchInterval: 60_000 });
  const data = query.data;
  const waiting = data?.postedRounds.filter((round) => round.status === "POSTED") ?? [];

  return (
    <AdminPage title="Overview">
      {query.isError ? (
        <div className="empty2" role="alert">
          <p className="empty2-title">The overview could not be loaded</p>
          <button type="button" className="cgrid-more" onClick={() => void query.refetch()}>
            Try again
          </button>
        </div>
      ) : !data ? (
        <div className="aover" aria-busy="true">
          <div className="atiles">
            {Array.from({ length: 4 }, (_, index) => (
              <div key={index} className="skeleton h-[4.75rem] rounded-2xl" />
            ))}
          </div>
          <div className="skeleton h-64 rounded-2xl" />
        </div>
      ) : (
        <div className="aover">
          <section aria-labelledby="needs-title">
            <div className="os-headrow asection-title">
              <h2 id="needs-title" className="os-section-title">
                Needs attention
              </h2>
              <InfoTip label="Queues with work waiting. A red dot means at least one item." />
            </div>
            <div className="atiles">
              <Tile href="/admin/campaigns" allowed={can("campaigns:view")} icon={Megaphone} label="Campaigns to approve" value={data.metrics.pendingCampaigns} attention />
              <Tile href="/admin/submissions" allowed={can("submissions:view")} icon={ListChecks} label="Submissions waiting" value={data.overview.pendingSubmissions} sub={`${data.metrics.verificationQueue} to verify · ${data.metrics.pendingReviews} to review`} attention />
              <Tile href="/admin/payouts" allowed={can("payouts:view")} icon={Wallet} label="Payouts pending" value={data.overview.pendingPayouts} attention />
              <Tile href="/admin/reports" allowed={can("reports:view")} icon={ShieldAlert} label="Open issues" value={data.metrics.openFraud} sub={`${data.overview.newInquiries} new inquiries this week`} attention />
            </div>
          </section>

          <section aria-labelledby="platform-title">
            <h2 id="platform-title" className="os-section-title asection-title">
              Platform
            </h2>
            <div className="atiles">
              <Tile href="/admin/users" allowed={can("users:view")} icon={Users} label="Creators" value={data.overview.creators} sub={`${data.overview.users.toLocaleString("en-IN")} active accounts`} />
              <Tile href="/admin/brands" allowed={can("brands:view")} icon={Building2} label="Brands" value={data.overview.brands} />
              <Tile href="/admin/campaigns" allowed={can("campaigns:view")} icon={Megaphone} label="Live campaigns" value={data.overview.activeCampaigns} />
              {data.overview.revenueMinor !== null ? (
                <div className="atile">
                  <span className="atile-label">
                    Platform revenue
                    <InfoTip label={`Balance of the ledger's revenue accounts: ${rupees(data.overview.revenueMinor.replace("-", ""))}. Sandbox money.`} size={12} />
                  </span>
                  <span className="atile-value">{rupeesCompact(data.overview.revenueMinor.replace("-", ""))}</span>
                </div>
              ) : null}
            </div>
          </section>

          <div className="asplit">
            <section className="os-panel" aria-labelledby="release-title">
              <header className="os-panel-head">
                <div className="os-headrow">
                  <h2 id="release-title" className="os-panel-title">
                    Awaiting release
                  </h2>
                  <InfoTip label="Posted payout rounds. The operator who posted a round cannot release it." />
                </div>
                {can("payouts:view") ? (
                  <Link href="/admin/payouts" className="shelf2-all">
                    All payouts
                  </Link>
                ) : null}
              </header>
              {waiting.length === 0 ? (
                <p className="panel-empty px-4 pb-3">Nothing is waiting for release.</p>
              ) : (
                <ul className="alist mt-2">
                  {waiting.slice(0, 6).map((round) => (
                    <li key={round.id}>
                      <span className="alist-main">
                        <b>{round.campaign}</b>
                        <small>Posted {relativeTime(round.createdAt)}</small>
                      </span>
                      <span className="alist-end font-semibold text-ink">{rupees(round.netMinor)}</span>
                    </li>
                  ))}
                </ul>
              )}
            </section>

            <section className="os-panel" aria-labelledby="activity-title">
              <header className="os-panel-head">
                <h2 id="activity-title" className="os-panel-title">
                  Recent activity
                </h2>
                {can("audit:view") ? (
                  <Link href="/admin/audit" className="shelf2-all">
                    Audit log
                  </Link>
                ) : null}
              </header>
              <ul className="alist mt-2">
                {data.recentAudit.map((event) => (
                  <li key={event.id}>
                    <span className="alist-main">
                      <b>{actionLabel(event.action)}</b>
                      <small>{event.actor}</small>
                    </span>
                    <time dateTime={event.createdAt}>{relativeTime(event.createdAt)}</time>
                  </li>
                ))}
              </ul>
            </section>
          </div>
        </div>
      )}
    </AdminPage>
  );
}

function Tile({
  href,
  allowed,
  icon: Icon,
  label,
  value,
  sub,
  attention = false,
}: {
  href: string;
  allowed: boolean;
  icon: React.ElementType;
  label: string;
  value: number;
  sub?: string;
  attention?: boolean;
}) {
  const body = (
    <>
      <span className="atile-label">
        <Icon size={13} aria-hidden />
        {label}
      </span>
      <span className="atile-value">{value.toLocaleString("en-IN")}</span>
      {sub ? <span className="atile-sub">{sub}</span> : null}
    </>
  );
  const marked = attention && value > 0;
  return allowed ? (
    <Link href={href} className="atile" data-attention={marked || undefined} aria-label={`${label}: ${value}`}>
      {body}
      <ArrowRight size={13} aria-hidden className="absolute bottom-3 right-3 text-[var(--text-subtle)]" style={marked ? { display: "none" } : undefined} />
    </Link>
  ) : (
    <div className="atile" data-attention={marked || undefined}>
      {body}
    </div>
  );
}
