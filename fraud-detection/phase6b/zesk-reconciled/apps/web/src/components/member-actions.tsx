"use client";

import * as React from "react";
import Link from "next/link";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowUpRight, CheckCircle2, Clock3, Loader2, RotateCcw, Send, ShieldCheck, XCircle } from "lucide-react";
import { CLOSED_REASON_COPY, draftNextStep, type PublicCampaign } from "@clipx/contracts";
import { Button, FieldError, Input, Label, StatusBadge, Textarea } from "./primitives";
import { useAuth, useToast } from "./providers";
import { Drawer } from "./admin/kit";
import { OwnedVideos, useSocialAccounts } from "./connected-accounts";
import { PlatformIcon } from "./os/platform-icon";
import { api, ApiError, type CampaignDetail } from "@/lib/api";
import { formatDate, humanize } from "@/lib/utils";

/** Plain-language feedback for submission failures, with the input kept in place. */
function submissionError(error: unknown): { message: string; retryable: boolean; href?: string } {
  if (!(error instanceof ApiError)) return { message: "The request did not go through. Your link is still here; try again.", retryable: true };
  switch (error.code) {
    case "DUPLICATE_SUBMISSION":
      return { message: error.message, retryable: false, href: "/app/submissions" };
    case "UNSUPPORTED_PLATFORM":
    case "INVALID_CONTENT_URL":
    case "SUBMISSION_WINDOW_EXPIRED":
    case "CAMPAIGN_NOT_ACTIVE":
    case "CREATOR_NOT_ELIGIBLE":
    case "DRAFT_REVIEW_REQUIRED":
      return { message: error.message, retryable: false };
    case "CAMPAIGN_VERSION_CONFLICT":
      return { message: "The campaign rules changed. Reload the page to accept the new version.", retryable: false };
    case "RATE_LIMITED":
    case "NETWORK_ERROR":
    case "INTERNAL_ERROR":
      return { message: `${error.message} Your link is still here; try again.`, retryable: true };
    default:
      return { message: error.message, retryable: error.status >= 500 };
  }
}

export default function MemberActions({ initialCampaign }: { initialCampaign: PublicCampaign }) {
  const { user } = useAuth();
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [accepted, setAccepted] = React.useState(false);
  const key = ["campaign", initialCampaign.slug];

  const query = useQuery({
    queryKey: key,
    queryFn: () => api<CampaignDetail>(`/campaigns/${initialCampaign.slug}`),
    staleTime: 0,
    refetchOnMount: "always",
  });

  const refresh = () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: key }),
      queryClient.invalidateQueries({ queryKey: ["campaigns", "mine"] }),
      // Joining unlocks the member-only reference materials.
      queryClient.invalidateQueries({ queryKey: ["campaign-resources", initialCampaign.slug] }),
    ]);

  const campaign = query.data?.campaign ?? initialCampaign;

  const join = useMutation({
    mutationFn: () =>
      api<{ joined: boolean; alreadyJoined: boolean }>(`/campaigns/${campaign.id}/join`, {
        method: "POST",
        body: JSON.stringify({ acceptedRuleVersionId: campaign.ruleVersionId }),
      }),
    onSuccess: async (result) => {
      toast({
        title: result.alreadyJoined ? "You were already in" : "You're in",
        description: "Your terms are locked to this rule version.",
        tone: "success",
      });
      await refresh();
    },
  });

  const [pitch, setPitch] = React.useState("");
  const [portfolio, setPortfolio] = React.useState("");
  const apply = useMutation({
    mutationFn: () =>
      api<{ alreadyApplied: boolean }>(`/campaigns/${campaign.id}/apply`, {
        method: "POST",
        body: JSON.stringify({ message: pitch.trim() || undefined, portfolioUrl: portfolio.trim() || undefined }),
      }),
    onSuccess: async (result) => {
      toast({
        title: result.alreadyApplied ? "Application already sent" : "Application sent",
        description: "The brand reviews applications. You can join as soon as it is accepted.",
        tone: "success",
      });
      await refresh();
    },
  });

  const [postUrl, setPostUrl] = React.useState("");
  const [postError, setPostError] = React.useState("");
  // A video chosen from the creator's connected channel: the link, and the channel it came from.
  const [picked, setPicked] = React.useState<{ url: string; accountId: string } | null>(null);
  const [choosing, setChoosing] = React.useState(false);
  const social = useSocialAccounts(Boolean(user) && campaign.platforms.includes("YOUTUBE"));
  const channel = social.data?.items.find((item) => item.platform === "YOUTUBE" && item.managed && item.state === "connected") ?? null;
  const submit = useMutation({
    mutationFn: (url: string) =>
      api<{ submission: { id: string } }>(`/campaigns/${campaign.id}/submissions`, {
        method: "POST",
        body: JSON.stringify({
          url,
          acceptedRuleVersionId: campaign.ruleVersionId,
          // Sent only for the untouched link of a chosen video. The server asks YouTube again either way.
          ...(picked && picked.url === url ? { socialAccountId: picked.accountId } : {}),
        }),
      }),
    onSuccess: async () => {
      toast({
        title: "Clip submitted",
        description: "It is queued for verification. A person checks the evidence in this pilot.",
        tone: "success",
      });
      setPostUrl("");
      setPostError("");
      await Promise.all([refresh(), queryClient.invalidateQueries({ queryKey: ["submissions", "me"] })]);
    },
  });

  if (query.isError) {
    return (
      <div className="mt-5" role="alert">
        <p className="text-sm text-muted">Your status for this campaign did not load.</p>
        <Button variant="outline" className="mt-3 w-full" onClick={() => void query.refetch()}>
          <RotateCcw aria-hidden className="h-4 w-4" /> Try again
        </Button>
      </div>
    );
  }
  if (!query.data) {
    return (
      <div className="mt-5 space-y-3" aria-busy="true">
        <div className="h-10 animate-pulse rounded-full bg-paper-3" />
        <div className="h-3 w-2/3 animate-pulse rounded bg-paper-3" />
      </div>
    );
  }

  const detail = query.data;
  const { participation } = detail;

  if (participation.state === "NOT_CREATOR") {
    return (
      <div className="mt-5 rounded-xl border border-line-light bg-paper-2 p-4">
        <p className="text-sm font-semibold text-ink">
          You&apos;re signed in as {user?.isAdmin ? "a platform admin" : "a brand workspace"}.
        </p>
        <p className="mt-1 text-sm leading-relaxed text-muted">
          Creator actions are off for this role. Sign in with a creator account to join.
        </p>
        <Button asChild variant="dark" className="mt-3 w-full" size="sm">
          <Link href={user?.isAdmin ? "/admin" : "/brand"}>Go to {user?.isAdmin ? "admin console" : "brand dashboard"}</Link>
        </Button>
      </div>
    );
  }

  const closedNote = participation.closedReason ? CLOSED_REASON_COPY[participation.closedReason] : null;

  if (participation.state === "CLOSED") {
    return <StateNote icon={XCircle} title="Campaign closed" body={closedNote ?? "This campaign is not open."} />;
  }

  if (participation.state === "APPLICATION_PENDING") {
    return (
      <StateNote
        icon={Clock3}
        title="Application pending"
        body={`Sent ${formatDate(detail.application?.createdAt)}. The brand reviews applications; you can join once it is accepted.`}
      />
    );
  }

  if (participation.state === "APPLICATION_DECLINED") {
    return (
      <StateNote
        icon={XCircle}
        title="Application declined"
        body="The brand did not accept your application for this campaign. Other campaigns are open on Discover."
        action={<Link href="/discover" className="text-sm font-semibold underline">Browse campaigns</Link>}
      />
    );
  }

  if (participation.state === "CAN_APPLY") {
    const error = apply.error ? submissionError(apply.error).message : "";
    return (
      <form
        className="mt-5 space-y-3"
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          apply.mutate();
        }}
      >
        <p className="text-sm text-muted">This campaign takes applications. The brand picks creators, then you join.</p>
        <div>
          <Label htmlFor="apply-pitch">Why you (optional)</Label>
          <Textarea id="apply-pitch" rows={3} maxLength={1000} value={pitch} onChange={(event) => setPitch(event.target.value)} />
        </div>
        <div>
          <Label htmlFor="apply-portfolio">Link to your best clip (optional)</Label>
          <Input
            id="apply-portfolio"
            type="url"
            inputMode="url"
            placeholder="https://"
            value={portfolio}
            onChange={(event) => setPortfolio(event.target.value)}
            aria-invalid={Boolean(error)}
            aria-describedby={error ? "apply-error" : undefined}
          />
          <FieldError id="apply-error" message={error} />
        </div>
        <Button type="submit" variant="gold" size="lg" className="w-full" disabled={apply.isPending}>
          {apply.isPending ? <Loader2 aria-hidden className="h-4 w-4 animate-spin" /> : <Send aria-hidden className="h-4 w-4" />}
          Apply
        </Button>
      </form>
    );
  }

  if (participation.state === "CAN_JOIN") {
    const error = join.error ? submissionError(join.error).message : "";
    return (
      <div className="mt-5">
        <label className="flex cursor-pointer items-start gap-2.5 rounded-lg border border-line-light bg-paper-2 p-3">
          <input
            type="checkbox"
            checked={accepted}
            onChange={(event) => setAccepted(event.target.checked)}
            className="mt-0.5 h-4 w-4 accent-[var(--accent)]"
          />
          <span className="text-sm leading-relaxed text-muted">
            I&apos;ve read the payout terms and accept rule version{" "}
            <span className="font-mono text-xs text-ink">{campaign.ruleVersionId}</span>.
          </span>
        </label>
        <Button
          variant="gold"
          className="mt-3 w-full"
          size="lg"
          disabled={!accepted || join.isPending}
          onClick={() => join.mutate()}
        >
          {join.isPending ? <Loader2 aria-hidden className="h-4 w-4 animate-spin" /> : <ShieldCheck aria-hidden className="h-4 w-4" />}
          Join
        </Button>
        <FieldError message={error} />
        <p className="mt-2 text-center text-xs text-muted-2">Joining is free. You submit once your post is live.</p>
      </div>
    );
  }

  // JOINED
  const latest = detail.latestSubmission;
  const latestBlock = latest ? (
    <div className="mt-4 rounded-xl border border-line-light p-3.5">
      <div className="flex items-center justify-between gap-2">
        <p className="text-xs font-semibold text-muted-2">Latest submission</p>
        <StatusBadge status={latest.reviewStatus} />
      </div>
      <a href={latest.url} target="_blank" rel="noreferrer" className="mt-2 block truncate text-sm font-medium text-ink underline underline-offset-2">
        {latest.url}
      </a>
      <p className="mt-2 text-xs text-muted">
        Verification: {humanize(latest.verificationStatus)} · submitted {formatDate(latest.submittedAt)}
      </p>
      <Link href="/app/submissions" className="mt-3 inline-flex items-center gap-1 text-sm font-semibold text-gold-deep">
        Track in Submissions <ArrowUpRight aria-hidden className="h-3 w-3" />
      </Link>
    </div>
  ) : null;

  const joinedBanner = (
    <div className="flex items-center gap-2 rounded-lg bg-[var(--success-bg)] px-3 py-2">
      <CheckCircle2 aria-hidden className="h-4 w-4 text-success" />
      <p className="text-sm font-semibold text-success">
        Joined {detail.membership ? formatDate(detail.membership.joinedAt) : ""}
      </p>
    </div>
  );

  if (participation.cta.kind === "CLOSED") {
    return (
      <div className="mt-5">
        {joinedBanner}
        <StateNote icon={XCircle} title="Campaign closed" body={closedNote ?? "This campaign no longer takes content."} />
        {latestBlock}
      </div>
    );
  }

  if (participation.cta.kind === "SUBMIT_DRAFT") {
    const approved = detail.drafts.find((draft) => draft.status === "APPROVED");
    return (
      <div className="mt-5">
        {joinedBanner}
        <p className="mt-4 text-sm text-muted">
          This brand reviews a draft before you publish. Upload a private link to your draft; once approved, post it and add the live link.
        </p>
        {detail.drafts.length > 0 ? (
          <ul className="mt-3 divide-y divide-line-light rounded-xl border border-line-light">
            {detail.drafts.slice(0, 4).map((draft) => (
              <li key={draft.id} className="flex items-center justify-between gap-2 px-3 py-2.5">
                <span className="min-w-0">
                  <span className="block truncate text-sm font-medium text-ink">{draft.title}</span>
                  <span className="block text-xs text-muted">{draftNextStep(draft.status).label}</span>
                </span>
                <StatusBadge status={draft.status} />
              </li>
            ))}
          </ul>
        ) : null}
        <Button asChild variant="gold" size="lg" className="mt-3 w-full">
          <Link href={approved ? "/app/drafts?status=APPROVED" : `/app/drafts?new=${encodeURIComponent(campaign.slug)}`}>
            {approved ? "Add live post link" : "Submit draft"}
          </Link>
        </Button>
        {latestBlock}
      </div>
    );
  }

  const failure = submit.error ? submissionError(submit.error) : null;
  return (
    <div className="mt-5">
      {joinedBanner}
      {latestBlock}
      <form
        className="mt-4"
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          const url = postUrl.trim();
          if (!URL.canParse(url) || !/^https?:\/\//i.test(url)) {
            setPostError("Paste the full link of the published post, starting with https://.");
            return;
          }
          setPostError("");
          submit.mutate(url);
        }}
      >
        <Label htmlFor="clip-url">Submit content</Label>
        <Input
          id="clip-url"
          placeholder="https://youtube.com/shorts/…"
          type="url"
          inputMode="url"
          value={postUrl}
          onChange={(event) => {
            setPostUrl(event.target.value);
            if (submit.isError) submit.reset();
          }}
          aria-describedby="clip-help clip-error"
          aria-invalid={Boolean(postError || failure)}
        />
        <p id="clip-help" className="mt-1.5 text-xs text-muted">
          Accepted: {campaign.platforms.map(humanize).join(", ")}. One link per post.
        </p>
        {channel ? (
          <button type="button" className="mt-1.5 inline-flex items-center gap-1.5 text-xs font-semibold underline underline-offset-2" onClick={() => setChoosing(true)}>
            <PlatformIcon platform="YOUTUBE" size={13} tone /> Choose from {channel.displayName ?? channel.handle}
          </button>
        ) : null}
        <FieldError message={postError || failure?.message} id="clip-error" />
        {failure?.href ? (
          <Link href={failure.href} className="mt-1 inline-block text-xs font-semibold underline">
            Open Submissions
          </Link>
        ) : null}
        <Button type="submit" variant="dark" className="mt-3 w-full" disabled={submit.isPending}>
          {submit.isPending ? <Loader2 aria-hidden className="h-4 w-4 animate-spin" /> : <Send aria-hidden className="h-4 w-4" />}
          {failure?.retryable ? "Try again" : "Submit for verification"}
        </Button>
      </form>
      {channel ? (
        <Drawer open={choosing} onClose={() => setChoosing(false)} title="Choose a video" subtitle={channel.displayName ?? channel.handle}>
          {choosing ? (
            <OwnedVideos
              accountId={channel.id}
              onPick={(video) => {
                setPicked({ url: video.url, accountId: channel.id });
                setPostUrl(video.url);
                setPostError("");
                if (submit.isError) submit.reset();
                setChoosing(false);
              }}
            />
          ) : null}
        </Drawer>
      ) : null}
    </div>
  );
}

function StateNote({
  icon: Icon,
  title,
  body,
  action,
}: {
  icon: React.ElementType;
  title: string;
  body: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="mt-5 rounded-xl border border-line-light bg-paper-2 p-4" role="status">
      <p className="flex items-center gap-2 text-sm font-semibold text-ink">
        <Icon aria-hidden className="h-4 w-4" /> {title}
      </p>
      <p className="mt-1 text-sm leading-relaxed text-muted">{body}</p>
      {action ? <div className="mt-3">{action}</div> : null}
    </div>
  );
}
