"use client";

import * as React from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Bar, BarChart, ResponsiveContainer, Tooltip, XAxis } from "recharts";
import Link from "next/link";
import { ArrowUpRight, Ban, Check, ChevronRight, CirclePause, CirclePlay, ExternalLink, Eye, Lock, RotateCcw, ShieldAlert, ShieldCheck, Star, StarOff, X } from "lucide-react";
import type { PublicCampaign } from "@clipx/contracts";
import { PLATFORM_NAMES, PlatformIcon, PlatformRow } from "@/components/os/platform-icon";
import type { MenuAction } from "@/components/os/menu";
import { Listbox } from "@/components/os/select";
import { Tip } from "@/components/os/tooltip";
import { useToast } from "@/components/providers";
import { Button, Input, Label, StatusBadge, Textarea } from "@/components/ui";
import { api, ApiError } from "@/lib/api";
import { campaignArt } from "@/lib/campaign-art";
import { compactCount, fullCount } from "@/lib/campaign-insights";
import { formatDate, humanize, initials, rupees, rupeesCompact } from "@/lib/utils";
import { rememberQueue } from "@/lib/workspace";
import { actionLabel, AdminPage, ConfirmDialog, DataTable, Drawer, Facts, Pager, relativeTime, StatusFilter, Toolbar, useAdminList, useCan, type Column } from "./kit";

type Confirm = { title: string; description?: React.ReactNode; confirmLabel: string; destructive?: boolean; reason?: { label: string; minLength: number }; run: (reason: string) => Promise<unknown> } | null;

function useConfirm(invalidate: string[]) {
  const [confirm, setConfirm] = React.useState<Confirm>(null);
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const element = (
    <ConfirmDialog
      open={confirm !== null}
      onClose={() => setConfirm(null)}
      title={confirm?.title ?? ""}
      description={confirm?.description}
      confirmLabel={confirm?.confirmLabel ?? "Confirm"}
      destructive={confirm?.destructive ?? false}
      reason={confirm?.reason}
      onConfirm={async (reason) => {
        if (!confirm) return;
        await confirm.run(reason);
        // Success is only announced after the server confirms.
        toast({ title: "Done", tone: "success" });
        await Promise.all(invalidate.map((key) => queryClient.invalidateQueries({ queryKey: ["admin", key] })));
        await queryClient.invalidateQueries({ queryKey: ["admin", "dashboard"] });
      }}
    />
  );
  return [setConfirm, element] as const;
}

const post = (path: string, body?: unknown) => api(path, { method: "POST", ...(body !== undefined ? { body: JSON.stringify(body) } : {}) });

/* ------------------------------------------------------------- campaigns */

type AdminCampaign = PublicCampaign & { featured: boolean };

export function CampaignsModule() {
  const can = useCan();
  const list = useAdminList<AdminCampaign>("/admin/campaigns", "campaigns");
  const [open, setOpen] = React.useState<AdminCampaign | null>(null);
  const [setConfirm, confirmElement] = useConfirm(["campaigns"]);

  const lifecycle = (campaign: AdminCampaign, action: string, title: string, needsReason: boolean, destructive = false) =>
    setConfirm({
      title,
      description: campaign.title,
      confirmLabel: title.split(" ")[0]!,
      destructive,
      ...(needsReason ? { reason: { label: "Reason (recorded in the audit log)", minLength: 3 } } : {}),
      run: (reason) => post(`/admin/campaigns/${campaign.id}/lifecycle`, { action, expectedVersion: campaign.version, ...(reason ? { reason } : {}) }).then(() => setOpen(null)),
    });
  const decide = (campaign: AdminCampaign, mode: "approve" | "reject") =>
    setConfirm({
      title: mode === "approve" ? "Approve campaign" : "Reject campaign",
      description: campaign.title,
      confirmLabel: mode === "approve" ? "Approve" : "Reject",
      destructive: mode === "reject",
      reason: { label: mode === "approve" ? "Note for the brand" : "Why it is rejected", minLength: 5 },
      run: (reason) => post(`/admin/campaigns/${campaign.id}/${mode}`, { expectedVersion: campaign.version, reason }).then(() => setOpen(null)),
    });

  const actionsFor = (campaign: AdminCampaign): MenuAction[] => {
    const actions: MenuAction[] = [{ label: "View details", icon: <Eye size={14} />, onSelect: () => setOpen(campaign) }];
    if (campaign.status === "PENDING_REVIEW") {
      if (can("campaigns:approve")) actions.push({ label: "Approve", icon: <Check size={14} />, onSelect: () => decide(campaign, "approve") });
      if (can("campaigns:reject")) actions.push({ label: "Reject", icon: <X size={14} />, destructive: true, onSelect: () => decide(campaign, "reject") });
    }
    if (can("campaigns:manage")) {
      if (campaign.status === "ACTIVE") {
        actions.push({
          label: campaign.featured ? "Remove from Featured" : "Feature on Discover",
          icon: campaign.featured ? <StarOff size={14} /> : <Star size={14} />,
          onSelect: () =>
            setConfirm({
              title: campaign.featured ? "Remove from Featured" : "Feature on Discover",
              description: campaign.title,
              confirmLabel: campaign.featured ? "Remove" : "Feature",
              run: () => post(`/admin/campaigns/${campaign.id}/feature`, { featured: !campaign.featured }),
            }),
        });
        actions.push({ label: "Pause", icon: <CirclePause size={14} />, onSelect: () => lifecycle(campaign, "pause", "Pause campaign", false) });
        actions.push({ label: "Suspend", icon: <ShieldAlert size={14} />, destructive: true, onSelect: () => lifecycle(campaign, "suspend", "Suspend campaign", true, true) });
      }
      if (campaign.status === "PAUSED") actions.push({ label: "Resume", icon: <CirclePlay size={14} />, onSelect: () => lifecycle(campaign, "resume", "Resume campaign", false) });
      if (campaign.status === "SUSPENDED") actions.push({ label: "Reinstate", icon: <RotateCcw size={14} />, onSelect: () => lifecycle(campaign, "reinstate", "Reinstate campaign", true) });
      if (["ACTIVE", "PAUSED"].includes(campaign.status)) actions.push({ label: "Close submissions", icon: <Lock size={14} />, onSelect: () => lifecycle(campaign, "close", "Close submissions", false) });
    }
    return actions;
  };

  const columns: Column<AdminCampaign>[] = [
    {
      key: "title",
      head: "Campaign",
      cell: (campaign) => (
        <span className="acell">
          <img className="acell-thumb" src={campaignArt(campaign)} alt="" loading="lazy" />
          <span>{campaign.title}</span>
        </span>
      ),
    },
    { key: "brand", head: "Brand", wide: true, cell: (campaign) => campaign.brand.name },
    { key: "status", head: "Status", cell: (campaign) => <StatusBadge status={campaign.status} /> },
    { key: "platforms", head: "Platforms", wide: true, cell: (campaign) => <PlatformRow platforms={campaign.platforms} size={13} /> },
    { key: "rate", head: "Rate / 1K", align: "right", wide: true, cell: (campaign) => (campaign.rules ? rupees(campaign.rules.ratePerThousandMinor).replace(".00", "") : "—") },
    { key: "budget", head: "Budget", align: "right", cell: (campaign) => rupeesCompact(campaign.rewardBudgetMinor) },
    { key: "creators", head: "Creators", align: "right", wide: true, cell: (campaign) => campaign.creatorCount },
  ];

  return (
    <AdminPage title="Campaigns" permission="campaigns:view">
      <Toolbar
        search={list.text}
        onSearch={list.setText}
        placeholder="Search campaigns or brands"
        filter={
          <StatusFilter
            value={list.status}
            onChange={list.setStatus}
            counts={list.counts}
            options={[
              ["PENDING_REVIEW", "To review"],
              ["ACTIVE", "Live"],
              ["PAUSED", "Paused"],
              ["SUBMISSIONS_CLOSED", "Closed"],
            ]}
          />
        }
      />
      <DataTable label="Campaigns" rows={list.items} columns={columns} loading={list.query.isFetching} error={list.query.isError} onRetry={() => void list.query.refetch()} empty="No campaigns match" onOpen={setOpen} actions={actionsFor} selected={open?.id ?? null} />
      <Pager page={list.page} pageSize={list.pageSize} total={list.total} onPage={list.setPage} />

      <Drawer
        open={open !== null}
        onClose={() => setOpen(null)}
        title={open?.title ?? ""}
        subtitle={
          open ? (
            <>
              <StatusBadge status={open.status} />
              <span>{open.brand.name}</span>
              {open.isDemo ? <span className="chip2 chip2-demo px-2">Demo</span> : null}
            </>
          ) : null
        }
        footer={
          open ? (
            <>
              <Button asChild variant="ghost" size="sm">
                <a href={`/campaigns/${open.slug}`} target="_blank" rel="noreferrer">
                  Open page <ArrowUpRight aria-hidden />
                </a>
              </Button>
              {open.status === "PENDING_REVIEW" && can("campaigns:reject") ? (
                <Button variant="outline" size="sm" onClick={() => decide(open, "reject")}>
                  Reject
                </Button>
              ) : null}
              {open.status === "PENDING_REVIEW" && can("campaigns:approve") ? (
                <Button variant="primary" size="sm" onClick={() => decide(open, "approve")}>
                  Approve
                </Button>
              ) : null}
            </>
          ) : null
        }
      >
        {open ? (
          <>
            <img src={campaignArt(open)} alt="" className="aspect-[16/9] w-full rounded-xl object-cover" />
            <p className="text-[0.8125rem] leading-relaxed text-muted">{open.description}</p>
            <Facts
              items={[
                ["Rate", open.rateLabel],
                ["Max per post", open.rules?.perSubmissionCapMinor ? rupees(open.rules.perSubmissionCapMinor) : "No cap"],
                ["Minimum views", open.rules ? fullCount(open.rules.minimumEligibleViews) : "—"],
                ["Budget", rupees(open.rewardBudgetMinor)],
                ["Allocated", rupees(open.allocatedMinor)],
                ["Runs", `${formatDate(open.startsAt)} – ${formatDate(open.endsAt)}`],
                ["Platforms", open.platforms.map((platform) => PLATFORM_NAMES[platform] ?? platform).join(", ")],
                ["Creators", open.creatorCount],
              ]}
            />
          </>
        ) : null}
      </Drawer>
      {confirmElement}
    </AdminPage>
  );
}

/* ----------------------------------------------------------- submissions */

interface AdminSubmission {
  id: string;
  url: string;
  platform: string;
  reviewStatus: string;
  verificationStatus: string;
  verificationSource: string;
  submittedAt: string;
  version: number;
  creator: string;
  creatorId: string;
  campaign: string;
  campaignId: string;
  brand: string;
  latestViews: string | null;
}

const REJECT_REASONS = [
  { value: "REQUIREMENTS_NOT_MET", label: "Requirements not met" },
  { value: "LOW_QUALITY", label: "Quality below the brief" },
  { value: "WRONG_PLATFORM", label: "Wrong platform or format" },
  { value: "SUSPECTED_INAUTHENTIC", label: "Suspected inauthentic views" },
  { value: "OTHER", label: "Other" },
];

export function SubmissionsModule() {
  const can = useCan();
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const list = useAdminList<AdminSubmission>("/admin/submissions", "submissions");
  const [open, setOpen] = React.useState<AdminSubmission | null>(null);
  const [verify, setVerify] = React.useState({ evidenceUrl: "", observedViews: "", publishedAt: new Date().toISOString().slice(0, 10), note: "" });
  const [reject, setReject] = React.useState({ reasonCode: "REQUIREMENTS_NOT_MET", note: "" });
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  React.useEffect(() => {
    setError(null);
    setVerify({ evidenceUrl: "", observedViews: "", publishedAt: new Date().toISOString().slice(0, 10), note: "" });
    setReject({ reasonCode: "REQUIREMENTS_NOT_MET", note: "" });
  }, [open?.id]);

  // After a decision the panel moves to the next row in the queue, so a reviewer never returns to the table.
  const act = async (run: () => Promise<unknown>, done: string) => {
    if (!open) return;
    setBusy(true);
    setError(null);
    try {
      await run();
      toast({ title: done, tone: "success" });
      const index = list.items.findIndex((item) => item.id === open.id);
      const next = list.items.filter((item) => item.id !== open.id)[index] ?? null;
      setOpen(next && next.reviewStatus === open.reviewStatus ? next : null);
      await queryClient.invalidateQueries({ queryKey: ["admin"] });
    } catch (cause) {
      setError(cause instanceof ApiError ? cause.message : "That did not go through. Nothing was changed.");
    } finally {
      setBusy(false);
    }
  };

  const views = Number(verify.observedViews);
  const verifyReady = /^https:\/\/.+\..+/.test(verify.evidenceUrl) && Number.isInteger(views) && views >= 0 && verify.observedViews !== "" && verify.note.trim().length >= 10;

  const columns: Column<AdminSubmission>[] = [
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
    { key: "platform", head: "Platform", wide: true, cell: (row) => <span className="acell"><PlatformIcon platform={row.platform} size={14} tone /><span>{PLATFORM_NAMES[row.platform] ?? row.platform}</span></span> },
    { key: "status", head: "Status", cell: (row) => <StatusBadge status={row.reviewStatus} /> },
    { key: "views", head: "Verified views", align: "right", wide: true, cell: (row) => (row.latestViews && row.verificationStatus === "VERIFIED" ? fullCount(row.latestViews) : <span className="amuted">—</span>) },
    { key: "when", head: "Submitted", align: "right", wide: true, cell: (row) => <span className="amuted">{relativeTime(row.submittedAt)}</span> },
  ];

  return (
    <AdminPage title="Submissions" tip="Verify views with evidence, then the brand reviews. Admins can decide on a brand's behalf." permission="submissions:view">
      <Toolbar
        search={list.text}
        onSearch={list.setText}
        placeholder="Search creator or campaign"
        filter={
          <StatusFilter
            value={list.status}
            onChange={list.setStatus}
            counts={list.counts}
            options={[
              ["VERIFICATION_REQUIRED", "To verify"],
              ["PENDING_REVIEW", "To review"],
              ["ESCALATED", "Escalated"],
              ["ON_HOLD", "On hold"],
              ["APPROVED", "Approved"],
              ["REJECTED", "Rejected"],
            ]}
          />
        }
      />
      <DataTable label="Submissions" rows={list.items} columns={columns} loading={list.query.isFetching} error={list.query.isError} onRetry={() => void list.query.refetch()} empty="Nothing in this queue" onOpen={setOpen} selected={open?.id ?? null} />
      <Pager page={list.page} pageSize={list.pageSize} total={list.total} onPage={list.setPage} />

      <Drawer
        open={open !== null}
        onClose={() => setOpen(null)}
        title={open?.creator ?? ""}
        subtitle={
          open ? (
            <>
              <StatusBadge status={open.reviewStatus} />
              <span>{open.campaign}</span>
            </>
          ) : null
        }
        footer={
          open?.reviewStatus === "VERIFICATION_REQUIRED" && can("submissions:approve") ? (
            <Button
              variant="primary"
              size="sm"
              disabled={busy || !verifyReady}
              onClick={() =>
                void act(
                  () => post(`/admin/submissions/${open.id}/verify-manual`, { evidenceUrl: verify.evidenceUrl, observedViews: views, publishedAt: new Date(`${verify.publishedAt}T12:00:00.000Z`).toISOString(), note: verify.note.trim() }),
                  "Verification recorded",
                )
              }
            >
              Record verification
            </Button>
          ) : open?.reviewStatus === "PENDING_REVIEW" && (can("reviews:approve") || can("reviews:reject")) ? (
            <>
              {can("reviews:reject") ? (
                <Button variant="outline" size="sm" disabled={busy || reject.note.trim().length < 3} onClick={() => void act(() => post(`/submissions/${open.id}/reject`, { expectedVersion: open.version, reasonCode: reject.reasonCode, note: reject.note.trim() }), "Rejected")}>
                  Reject
                </Button>
              ) : null}
              {can("reviews:approve") ? (
                <Button variant="primary" size="sm" disabled={busy} onClick={() => void act(() => post(`/submissions/${open.id}/approve`, { expectedVersion: open.version }), "Approved")}>
                  Approve
                </Button>
              ) : null}
            </>
          ) : null
        }
      >
        {open ? (
          <>
            <a className="res" href={open.url} target="_blank" rel="noopener noreferrer nofollow">
              <span className="res-icon" aria-hidden>
                <PlatformIcon platform={open.platform} size={16} tone />
              </span>
              <span className="res-text">
                <span className="res-title">Open the post</span>
                <span className="res-kind">{open.url.replace(/^https:\/\/(www\.)?/, "")}</span>
              </span>
              <ExternalLink size={14} aria-hidden className="res-open" />
            </a>
            <Link className="res" href={`/admin/submissions/${open.id}`} onClick={() => rememberQueue("/admin/submissions", list.items.map((item) => item.id))}>
              <span className="res-icon" aria-hidden>
                <ShieldCheck size={16} />
              </span>
              <span className="res-text">
                <span className="res-title">Open workspace</span>
                <span className="res-kind">Player, analytics, checks and history</span>
              </span>
              <ChevronRight size={14} aria-hidden className="res-open" />
            </Link>
            <Facts
              items={[
                ["Brand", open.brand],
                ["Platform", PLATFORM_NAMES[open.platform] ?? open.platform],
                ["Submitted", formatDate(open.submittedAt)],
                ["Verification", `${humanize(open.verificationStatus)} · ${humanize(open.verificationSource)}`],
                ["Verified views", open.latestViews && open.verificationStatus === "VERIFIED" ? fullCount(open.latestViews) : "Not recorded"],
              ]}
            />

            {open.reviewStatus === "VERIFICATION_REQUIRED" && can("submissions:approve") ? (
              <div className="grid gap-3">
                <p className="adrawer-label">Record verification</p>
                <div className="wiz-two">
                  <div>
                    <Label htmlFor="v-views">Views seen</Label>
                    <Input id="v-views" inputMode="numeric" value={verify.observedViews} onChange={(event) => setVerify({ ...verify, observedViews: event.target.value.replace(/[^\d]/g, "") })} />
                  </div>
                  <div>
                    <Label htmlFor="v-date">Published</Label>
                    <Input id="v-date" type="date" value={verify.publishedAt} onChange={(event) => setVerify({ ...verify, publishedAt: event.target.value })} />
                  </div>
                </div>
                <div>
                  <Label htmlFor="v-evidence">Evidence link</Label>
                  <Input id="v-evidence" inputMode="url" placeholder="https://…" value={verify.evidenceUrl} onChange={(event) => setVerify({ ...verify, evidenceUrl: event.target.value })} />
                </div>
                <div>
                  <Label htmlFor="v-note">Note</Label>
                  <Textarea id="v-note" rows={2} className="min-h-0" placeholder="Where the count was read, and when" value={verify.note} onChange={(event) => setVerify({ ...verify, note: event.target.value })} />
                </div>
              </div>
            ) : null}

            {open.reviewStatus === "PENDING_REVIEW" && can("reviews:reject") ? (
              <div className="grid gap-3">
                <p className="adrawer-label">If rejecting</p>
                <Listbox aria-label="Rejection reason" value={reject.reasonCode} onValueChange={(value) => setReject({ ...reject, reasonCode: value })} options={REJECT_REASONS} />
                <Textarea aria-label="Rejection note" rows={2} className="min-h-0" placeholder="What the creator should know" value={reject.note} onChange={(event) => setReject({ ...reject, note: event.target.value })} />
              </div>
            ) : null}

            {error ? (
              <p role="alert" className="wiz-error">
                {error}
              </p>
            ) : null}
          </>
        ) : null}
      </Drawer>
    </AdminPage>
  );
}

/* ----------------------------------------------------------------- users */

interface AdminUser {
  id: string;
  email: string;
  displayName: string | null;
  username: string | null;
  status: string;
  isDemo: boolean;
  campaigns: number;
  submissions: number;
  createdAt: string;
}

export function UsersModule() {
  const can = useCan();
  const list = useAdminList<AdminUser>("/admin/users", "users");
  const [setConfirm, confirmElement] = useConfirm(["users"]);
  const columns: Column<AdminUser>[] = [
    {
      key: "name",
      head: "Creator",
      cell: (user) => (
        <span className="acell">
          <span className="acell-avatar" aria-hidden>
            {initials(user.displayName ?? user.email)}
          </span>
          <span>
            <b className="font-semibold">{user.displayName ?? "—"}</b> {user.username ? <span className="acell-sub">@{user.username}</span> : null}
          </span>
        </span>
      ),
    },
    { key: "email", head: "Email", wide: true, cell: (user) => <span className="amuted">{user.email}</span> },
    { key: "status", head: "Status", cell: (user) => <StatusBadge status={user.status} /> },
    { key: "campaigns", head: "Campaigns", align: "right", wide: true, cell: (user) => user.campaigns },
    { key: "submissions", head: "Posts", align: "right", wide: true, cell: (user) => user.submissions },
    { key: "joined", head: "Joined", align: "right", cell: (user) => <span className="amuted">{formatDate(user.createdAt)}</span> },
  ];
  const actionsFor = (user: AdminUser): MenuAction[] | null =>
    can("users:manage")
      ? [
          user.status === "ACTIVE"
            ? {
                label: "Suspend account",
                icon: <Ban size={14} />,
                destructive: true,
                onSelect: () =>
                  setConfirm({
                    title: "Suspend this account?",
                    description: `${user.displayName ?? user.email} is signed out everywhere and cannot sign in.`,
                    confirmLabel: "Suspend",
                    destructive: true,
                    reason: { label: "Reason (recorded in the audit log)", minLength: 3 },
                    run: (reason) => post(`/admin/users/${user.id}/status`, { status: "SUSPENDED", reason }),
                  }),
              }
            : {
                label: "Restore account",
                icon: <RotateCcw size={14} />,
                onSelect: () =>
                  setConfirm({
                    title: "Restore this account?",
                    description: user.displayName ?? user.email,
                    confirmLabel: "Restore",
                    reason: { label: "Reason (recorded in the audit log)", minLength: 3 },
                    run: (reason) => post(`/admin/users/${user.id}/status`, { status: "ACTIVE", reason }),
                  }),
              },
        ]
      : null;
  return (
    <AdminPage title="Creators" permission="users:view">
      <Toolbar search={list.text} onSearch={list.setText} placeholder="Search name, handle or email" filter={<StatusFilter value={list.status} onChange={list.setStatus} options={[["ACTIVE", "Active"], ["SUSPENDED", "Suspended"]]} />} />
      <DataTable label="Creators" rows={list.items} columns={columns} loading={list.query.isFetching} error={list.query.isError} onRetry={() => void list.query.refetch()} empty="No creators match" {...(can("users:manage") ? { actions: actionsFor } : {})} />
      <Pager page={list.page} pageSize={list.pageSize} total={list.total} onPage={list.setPage} />
      {confirmElement}
    </AdminPage>
  );
}

/* ---------------------------------------------------------------- brands */

interface AdminBrand {
  id: string;
  name: string;
  status: string;
  brands: string[];
  members: number;
  campaigns: number;
  liveCampaigns: number;
  budgetMinor: string;
  allocatedMinor: string;
  createdAt: string;
}

export function BrandsModule() {
  const can = useCan();
  const list = useAdminList<AdminBrand>("/admin/brands", "brands");
  const [setConfirm, confirmElement] = useConfirm(["brands"]);
  const columns: Column<AdminBrand>[] = [
    {
      key: "name",
      head: "Workspace",
      cell: (brand) => (
        <span className="acell">
          <span className="acell-avatar" style={{ borderRadius: "0.375rem" }} aria-hidden>
            {initials(brand.name).slice(0, 1)}
          </span>
          <span className="font-semibold">{brand.name}</span>
        </span>
      ),
    },
    { key: "status", head: "Status", cell: (brand) => <StatusBadge status={brand.status} /> },
    { key: "live", head: "Live", align: "right", cell: (brand) => brand.liveCampaigns },
    { key: "campaigns", head: "Campaigns", align: "right", wide: true, cell: (brand) => brand.campaigns },
    { key: "budget", head: "Funded", align: "right", wide: true, cell: (brand) => rupeesCompact(brand.budgetMinor) },
    { key: "members", head: "Members", align: "right", wide: true, cell: (brand) => brand.members },
  ];
  const actionsFor = (brand: AdminBrand): MenuAction[] | null =>
    can("brands:manage")
      ? [
          brand.status === "ACTIVE"
            ? {
                label: "Suspend workspace",
                icon: <Ban size={14} />,
                destructive: true,
                onSelect: () => setConfirm({ title: "Suspend this workspace?", description: `${brand.name} stops appearing in trending. Existing obligations stay in place.`, confirmLabel: "Suspend", destructive: true, reason: { label: "Reason (recorded in the audit log)", minLength: 3 }, run: (reason) => post(`/admin/brands/${brand.id}/status`, { status: "SUSPENDED", reason }) }),
              }
            : {
                label: "Restore workspace",
                icon: <RotateCcw size={14} />,
                onSelect: () => setConfirm({ title: "Restore this workspace?", description: brand.name, confirmLabel: "Restore", reason: { label: "Reason (recorded in the audit log)", minLength: 3 }, run: (reason) => post(`/admin/brands/${brand.id}/status`, { status: "ACTIVE", reason }) }),
              },
        ]
      : null;
  return (
    <AdminPage title="Brands" permission="brands:view">
      <Toolbar search={list.text} onSearch={list.setText} placeholder="Search brand workspaces" filter={<StatusFilter value={list.status} onChange={list.setStatus} options={[["ACTIVE", "Active"], ["SUSPENDED", "Suspended"]]} />} />
      <DataTable label="Brand workspaces" rows={list.items} columns={columns} loading={list.query.isFetching} error={list.query.isError} onRetry={() => void list.query.refetch()} empty="No brands match" {...(can("brands:manage") ? { actions: actionsFor } : {})} />
      <Pager page={list.page} pageSize={list.pageSize} total={list.total} onPage={list.setPage} />
      {confirmElement}
    </AdminPage>
  );
}

/* --------------------------------------------------------------- payouts */

interface Round {
  id: string;
  campaign: string;
  campaignId: string;
  brand: string;
  status: string;
  grossMinor: string;
  netMinor: string;
  postedBySelf: boolean;
  createdAt: string;
}
interface WithdrawalRow {
  id: string;
  creator: string;
  status: string;
  amountMinor: string;
  createdAt: string;
}

export function PayoutsModule() {
  const can = useCan();
  const [tab, setTab] = React.useState("");
  const query = useQuery({ queryKey: ["admin", "payouts"], queryFn: () => api<{ rounds: Round[]; withdrawals: WithdrawalRow[] }>("/admin/payouts") });
  const [setConfirm, confirmElement] = useConfirm(["payouts"]);
  const rounds = (query.data?.rounds ?? []).filter((round) => !tab || round.status === tab);
  const waiting = (query.data?.rounds ?? []).filter((round) => round.status === "POSTED").length;

  const columns: Column<Round>[] = [
    { key: "campaign", head: "Payout round", cell: (round) => <span className="font-semibold">{round.campaign}</span> },
    { key: "brand", head: "Brand", wide: true, cell: (round) => round.brand },
    {
      key: "status",
      head: "Status",
      cell: (round) => (round.status === "POSTED" ? <StatusBadge status="PENDING" className="[&]:bg-[var(--warning-bg)]" /> : <StatusBadge status={round.status === "CLOSED" ? "PAID" : round.status} />),
    },
    { key: "gross", head: "Gross", align: "right", wide: true, cell: (round) => rupees(round.grossMinor) },
    { key: "net", head: "To creators", align: "right", cell: (round) => <b className="font-semibold">{rupees(round.netMinor)}</b> },
    { key: "date", head: "Posted", align: "right", wide: true, cell: (round) => <span className="amuted">{formatDate(round.createdAt)}</span> },
    {
      key: "act",
      head: "",
      align: "right",
      cell: (round) =>
        round.status !== "POSTED" || !can("payouts:approve") ? null : round.postedBySelf ? (
          <Tip label="You posted this round. A second operator must release it.">
            <span className="amuted inline-flex items-center gap-1 text-xs" tabIndex={0}>
              <Lock size={12} aria-hidden /> Needs second operator
            </span>
          </Tip>
        ) : (
          <Button
            size="xs"
            variant="primary"
            onClick={() =>
              setConfirm({
                title: "Release this payout?",
                description: (
                  <>
                    <b className="tabular-nums text-ink">{rupees(round.netMinor)}</b> moves to creators’ available balances for {round.campaign}. This cannot be undone.
                  </>
                ),
                confirmLabel: "Release",
                run: () => post(`/admin/payout-rounds/${round.id}/release`),
              })
            }
          >
            Release
          </Button>
        ),
    },
  ];
  const withdrawalColumns: Column<WithdrawalRow>[] = [
    { key: "creator", head: "Creator", cell: (row) => <span className="font-semibold">{row.creator}</span> },
    { key: "status", head: "Status", cell: (row) => <StatusBadge status={row.status} /> },
    { key: "amount", head: "Amount", align: "right", cell: (row) => rupees(row.amountMinor) },
    { key: "date", head: "Requested", align: "right", cell: (row) => <span className="amuted">{formatDate(row.createdAt)}</span> },
  ];

  return (
    <AdminPage title="Payouts" tip="A round is posted by one operator and released by another. Sandbox money only." permission="payouts:view">
      <Toolbar filter={<StatusFilter value={tab} onChange={setTab} counts={{ POSTED: waiting }} options={[["POSTED", "Awaiting release"], ["CLOSED", "Released"]]} />} />
      <DataTable label="Payout rounds" rows={rounds} columns={columns} loading={query.isLoading} error={query.isError} onRetry={() => void query.refetch()} empty="No payout rounds here" />
      <h2 className="os-section-title asection-title">Withdrawals</h2>
      <DataTable label="Withdrawals" rows={query.data?.withdrawals ?? []} columns={withdrawalColumns} loading={query.isLoading} empty="No withdrawals yet" />
      {confirmElement}
    </AdminPage>
  );
}

/* ---------------------------------------------------------------- ledger */

interface LedgerTxn {
  id: string;
  kind: string;
  referenceType: string;
  referenceId: string;
  createdAt: string;
  entries: Array<{ accountCode: string; accountName: string; subledgerKey: string; direction: string; amountMinor: string }>;
}

export function LedgerModule() {
  const query = useQuery({ queryKey: ["admin", "ledger"], queryFn: () => api<{ items: LedgerTxn[] }>("/admin/ledger/transactions") });
  const [open, setOpen] = React.useState<LedgerTxn | null>(null);
  const total = (txn: LedgerTxn) => txn.entries.filter((entry) => entry.direction === "DEBIT").reduce((sum, entry) => sum + BigInt(entry.amountMinor), 0n);
  const columns: Column<LedgerTxn>[] = [
    { key: "kind", head: "Journal", cell: (txn) => actionLabel(txn.kind) },
    { key: "ref", head: "Reference", wide: true, cell: (txn) => <span className="amuted font-mono text-xs">{txn.referenceId.slice(0, 22)}</span> },
    { key: "entries", head: "Lines", align: "right", wide: true, cell: (txn) => txn.entries.length },
    { key: "amount", head: "Amount", align: "right", cell: (txn) => rupees(total(txn)) },
    { key: "date", head: "Posted", align: "right", cell: (txn) => <span className="amuted">{formatDate(txn.createdAt)}</span> },
  ];
  return (
    <AdminPage title="Ledger" tip="Double-entry journals, newest first. Entries are append-only; every journal balances." permission="finance:view">
      <DataTable label="Ledger journals" rows={query.data?.items ?? []} columns={columns} loading={query.isLoading} error={query.isError} onRetry={() => void query.refetch()} empty="No journals yet" onOpen={setOpen} selected={open?.id ?? null} />
      <Drawer open={open !== null} onClose={() => setOpen(null)} title={open ? actionLabel(open.kind) : ""} subtitle={open ? <span className="font-mono">{open.id}</span> : null}>
        {open ? (
          <div>
            {open.entries.map((entry, index) => (
              <div key={index} className="ledger-entry">
                <span>
                  {entry.accountName} <span className="amuted">{entry.accountCode}</span>
                </span>
                <span className="amuted text-xs">{entry.direction === "DEBIT" ? "Dr" : "Cr"}</span>
                <span className="tabular-nums font-semibold">{rupees(entry.amountMinor)}</span>
              </div>
            ))}
          </div>
        ) : null}
      </Drawer>
    </AdminPage>
  );
}

/* --------------------------------------------------------------- reports */

interface Analytics {
  signups: Array<{ date: string; value: number }>;
  submissions: Array<{ date: string; value: number }>;
  platforms: Array<{ platform: string; count: number }>;
  campaignStatus: Array<{ status: string; count: number }>;
  budget: { fundedMinor: string; allocatedMinor: string; reservedMinor: string };
  feeAccounts: Array<{ code: string; name: string; balanceMinor: string }>;
}
interface Inquiry {
  id: string;
  name?: string | null;
  email?: string | null;
  companyName?: string | null;
  audience?: string | null;
  campaignInterest?: string | null;
  createdAt: string;
}

function MiniBars({ data, label }: { data: Array<{ date: string; value: number }>; label: string }) {
  const total = data.reduce((sum, point) => sum + point.value, 0);
  return (
    <section className="os-panel">
      <header className="os-panel-head">
        <h2 className="os-panel-title">{label}</h2>
        <span className="os-panel-aside tabular-nums">{fullCount(total)}</span>
      </header>
      <div className="os-panel-body">
        {data.length === 0 ? (
          <p className="panel-empty">Nothing in the last 30 days.</p>
        ) : (
          <div className="mini-chart" role="img" aria-label={`${label}: ${total} in the last 30 days`}>
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data} margin={{ top: 4, right: 0, left: 0, bottom: 0 }}>
                <XAxis dataKey="date" tickFormatter={(value: string) => value.slice(8)} tickLine={false} axisLine={false} tick={{ fill: "var(--text-subtle)", fontSize: 10 }} minTickGap={14} />
                <Tooltip cursor={{ fill: "var(--surface-2)" }} isAnimationActive={false} contentStyle={{ background: "var(--surface)", border: "1px solid var(--hairline)", borderRadius: 8, fontSize: 12, padding: "4px 8px" }} labelStyle={{ color: "var(--text-subtle)" }} formatter={(value) => [fullCount(Number(value)), label]} />
                <Bar dataKey="value" fill="var(--text)" radius={[3, 3, 0, 0]} maxBarSize={14} animationDuration={480} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        )}
      </div>
    </section>
  );
}

export function ReportsModule() {
  const can = useCan();
  const analytics = useQuery({ queryKey: ["admin", "analytics"], queryFn: () => api<Analytics>("/admin/analytics") });
  const inquiries = useQuery({ queryKey: ["admin", "inquiries"], queryFn: () => api<{ items: Inquiry[] }>("/admin/inquiries"), enabled: can("reports:view") });
  const data = analytics.data;
  const platformTotal = data?.platforms.reduce((sum, row) => sum + row.count, 0) ?? 0;
  const columns: Column<Inquiry>[] = [
    { key: "name", head: "From", cell: (row) => <span className="font-semibold">{row.name ?? row.email ?? "—"}</span> },
    { key: "company", head: "Company", cell: (row) => row.companyName ?? <span className="amuted">—</span> },
    { key: "audience", head: "Type", wide: true, cell: (row) => (row.audience ? humanize(row.audience) : "—") },
    { key: "interest", head: "Interested in", wide: true, cell: (row) => <span className="amuted">{row.campaignInterest ?? "—"}</span> },
    { key: "date", head: "Received", align: "right", cell: (row) => <span className="amuted">{relativeTime(row.createdAt)}</span> },
  ];
  return (
    <AdminPage title="Reports" tip="Totals across the platform, from stored records. Last 30 days unless noted." permission="analytics:view">
      {analytics.isError ? (
        <div className="empty2" role="alert">
          <p className="empty2-title">Reports could not be loaded</p>
          <button type="button" className="cgrid-more" onClick={() => void analytics.refetch()}>
            Try again
          </button>
        </div>
      ) : !data ? (
        <div className="asplit">
          <div className="skeleton h-48 rounded-2xl" />
          <div className="skeleton h-48 rounded-2xl" />
        </div>
      ) : (
        <div className="aover">
          <div className="atiles">
            <div className="atile">
              <span className="atile-label">Funded budgets</span>
              <span className="atile-value">{rupeesCompact(data.budget.fundedMinor)}</span>
            </div>
            <div className="atile">
              <span className="atile-label">Settled to creators</span>
              <span className="atile-value">{rupeesCompact(data.budget.allocatedMinor)}</span>
            </div>
            {data.feeAccounts.map((account) => (
              <div key={account.code} className="atile">
                <span className="atile-label">{account.name}</span>
                <span className="atile-value">{rupeesCompact(account.balanceMinor.replace("-", ""))}</span>
              </div>
            ))}
          </div>
          <div className="asplit">
            <MiniBars data={data.submissions} label="Submissions" />
            <MiniBars data={data.signups} label="New accounts" />
          </div>
          <div className="asplit">
            <section className="os-panel">
              <header className="os-panel-head">
                <h2 className="os-panel-title">Posts by platform</h2>
              </header>
              <div className="os-panel-body">
                <ul className="pbars">
                  {data.platforms.sort((a, b) => b.count - a.count).map((row) => (
                    <li key={row.platform}>
                      <span className="pbars-name">
                        <PlatformIcon platform={row.platform} size={15} tone />
                        {PLATFORM_NAMES[row.platform] ?? row.platform}
                      </span>
                      <span className="pbars-value tabular-nums">
                        {fullCount(row.count)}
                        <small>{platformTotal ? Math.round((row.count / platformTotal) * 100) : 0}%</small>
                      </span>
                      <span className="pbars-track" aria-hidden>
                        <span style={{ transform: `scaleX(${platformTotal ? row.count / platformTotal : 0})`, background: `var(--plat-${row.platform.toLowerCase()})` }} />
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            </section>
            <section className="os-panel">
              <header className="os-panel-head">
                <h2 className="os-panel-title">Campaigns by status</h2>
              </header>
              <div className="os-panel-body">
                <Facts items={data.campaignStatus.sort((a, b) => b.count - a.count).map((row) => [humanize(row.status), compactCount(row.count)] as [string, React.ReactNode])} />
              </div>
            </section>
          </div>
        </div>
      )}
      {can("reports:view") ? (
        <>
          <h2 className="os-section-title asection-title">Inquiries</h2>
          <DataTable label="Inquiries" rows={inquiries.data?.items ?? []} columns={columns} loading={inquiries.isLoading} error={inquiries.isError} empty="No inquiries yet" />
        </>
      ) : null}
    </AdminPage>
  );
}

/* -------------------------------------------------------------- settings */

interface Settings {
  flags: Array<{ key: string; enabled: boolean; description: string | null }>;
  settings: Array<{ key: string; value: unknown }>;
}

const SETTING_LABELS: Record<string, (value: unknown) => [string, string]> = {
  brand_platform_fee_bps: (value) => ["Brand platform fee", `${Number(value) / 100}%`],
  creator_service_fee_bps: (value) => ["Creator service fee", `${Number(value) / 100}%`],
  minimum_withdrawal_minor: (value) => ["Minimum withdrawal", rupees(String(value))],
  post_settlement_hold_days: (value) => ["Hold after settlement", `${Number(value)} days`],
};

export function SettingsModule() {
  const can = useCan();
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const query = useQuery({ queryKey: ["admin", "settings"], queryFn: () => api<Settings>("/admin/settings") });
  const [pending, setPending] = React.useState<string | null>(null);

  const toggle = async (key: string, enabled: boolean) => {
    setPending(key);
    try {
      await api(`/admin/settings/flags/${key}`, { method: "PATCH", body: JSON.stringify({ enabled }) });
      await queryClient.invalidateQueries({ queryKey: ["admin", "settings"] });
    } catch (cause) {
      toast({ title: "Not changed", description: cause instanceof ApiError ? cause.message : "Try again.", tone: "error" });
    } finally {
      setPending(null);
    }
  };

  return (
    <AdminPage title="Settings" permission="settings:view">
      {query.isError ? (
        <div className="empty2" role="alert">
          <p className="empty2-title">Settings could not be loaded</p>
        </div>
      ) : (
        <div className="asplit">
          <section className="os-panel">
            <header className="os-panel-head">
              <h2 className="os-panel-title">Features</h2>
            </header>
            <ul className="alist mt-2">
              {(query.data?.flags ?? []).map((flag) => (
                <li key={flag.key}>
                  <span className="alist-main">
                    <b>{actionLabel(flag.key)}</b>
                    <small>{flag.description}</small>
                  </span>
                  <input
                    type="checkbox"
                    className="os-switch"
                    role="switch"
                    aria-label={actionLabel(flag.key)}
                    checked={flag.enabled}
                    disabled={!can("settings:edit") || pending === flag.key}
                    onChange={(event) => void toggle(flag.key, event.target.checked)}
                  />
                </li>
              ))}
            </ul>
          </section>
          <section className="os-panel">
            <header className="os-panel-head">
              <h2 className="os-panel-title">Fees and limits</h2>
            </header>
            <div className="os-panel-body">
              <Facts items={(query.data?.settings ?? []).map((setting) => SETTING_LABELS[setting.key]?.(setting.value) ?? [actionLabel(setting.key), String(setting.value)])} />
              <p className="wiz-help">Fees are part of every posted journal, so they change through a release, not from this screen.</p>
            </div>
          </section>
        </div>
      )}
    </AdminPage>
  );
}

/* ----------------------------------------------------------------- audit */

interface AuditRow {
  id: string;
  actor: string;
  action: string;
  targetType: string;
  targetId: string;
  reason: string | null;
  createdAt: string;
}

export function AuditModule() {
  const list = useAdminList<AuditRow>("/admin/audit-logs", "audit", 40);
  const columns: Column<AuditRow>[] = [
    { key: "action", head: "Action", cell: (row) => <span className="font-semibold">{actionLabel(row.action)}</span> },
    { key: "actor", head: "By", cell: (row) => row.actor },
    { key: "target", head: "On", wide: true, cell: (row) => <span className="amuted">{humanize(row.targetType)} · <span className="font-mono text-xs">{row.targetId.slice(0, 18)}</span></span> },
    { key: "reason", head: "Reason", wide: true, cell: (row) => (row.reason ? row.reason : <span className="amuted">—</span>) },
    { key: "when", head: "When", align: "right", cell: (row) => <Tip label={new Date(row.createdAt).toLocaleString("en-IN")}><span className="amuted" tabIndex={0}>{relativeTime(row.createdAt)}</span></Tip> },
  ];
  return (
    <AdminPage title="Audit log" tip="Every administrative action. Entries cannot be edited or deleted." permission="audit:view">
      <Toolbar search={list.text} onSearch={list.setText} placeholder="Search action or record ID" />
      <DataTable label="Audit log" rows={list.items} columns={columns} loading={list.query.isFetching} error={list.query.isError} onRetry={() => void list.query.refetch()} empty="No entries match" />
      <Pager page={list.page} pageSize={list.pageSize} total={list.total} onPage={list.setPage} />
    </AdminPage>
  );
}

