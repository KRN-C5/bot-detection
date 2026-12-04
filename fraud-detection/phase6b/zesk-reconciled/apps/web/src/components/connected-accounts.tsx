"use client";

import * as React from "react";
import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, BadgeCheck, BarChart3, CheckCircle2, ExternalLink, Film, Loader2, MoreHorizontal, Play, RefreshCw, RotateCw, Unplug } from "lucide-react";
import type {
  AuthorizedAnalyticsReport,
  AuthorizedAnalyticsResponse,
  AuthorizedAnalyticsValues,
  OwnedVideoView,
  OwnedVideosResponse,
  SocialAccountView,
  SocialAccountsResponse,
  SocialConnectStatus,
} from "@clipx/contracts";
import { ConfirmDialog, Drawer } from "@/components/admin/kit";
import { ActionMenu } from "@/components/os/menu";
import { PlatformIcon } from "@/components/os/platform-icon";
import { Tip } from "@/components/os/tooltip";
import { useToast } from "@/components/providers";
import { Button, Skeleton } from "@/components/ui";
import { UniversalPlayer } from "@/components/video/universal-player";
import { api, ApiError } from "@/lib/api";
import { formatCompact, formatDateTime } from "@/lib/insights";
import { formatDate } from "@/lib/utils";

/**
 * The channels a creator's posts are checked against. One row per platform: YouTube connects
 * through Google's own consent screen; the others say plainly that they are not built yet.
 * Everything shown about a channel was read from the platform. Nothing is filled in.
 */

const ACCOUNTS_KEY = ["me", "social-accounts"] as const;

const PLATFORM_TITLES: Record<string, string> = { YOUTUBE: "YouTube", INSTAGRAM: "Instagram", TIKTOK: "TikTok", FACEBOOK: "Facebook", X: "X" };

/** What the API's callback reports back in the address bar. Fixed words, mapped to fixed sentences. */
const OUTCOMES: Record<string, { title: string; description?: string; tone: "success" | "error" | "info" }> = {
  connected: { title: "YouTube channel connected", tone: "success" },
  cancelled: { title: "YouTube was not connected", description: "You closed Google's screen before allowing access.", tone: "info" },
  permission_denied: { title: "YouTube was not connected", description: "Zesk needs permission to view your channel. Try again and leave the box ticked.", tone: "error" },
  no_channel: { title: "No YouTube channel found", description: "That Google account has no channel. Choose another account, or create a channel first.", tone: "error" },
  channel_in_use: { title: "That channel cannot be connected", description: "It is linked to another Zesk account. Contact support if it is yours.", tone: "error" },
  expired: { title: "That attempt expired", description: "Start again from Connect.", tone: "error" },
  provider_error: { title: "YouTube did not respond", description: "Nothing was changed. Try again in a moment.", tone: "error" },
  unavailable: { title: "Connecting YouTube is not available", tone: "error" },
  analytics_connected: { title: "YouTube Analytics authorized", description: "The first sync is running. Open Analytics on your channel in a minute.", tone: "success" },
  analytics_declined: { title: "YouTube Analytics was not authorized", description: "The analytics box was left unticked. Your channel is still connected.", tone: "info" },
  analytics_wrong_channel: { title: "That was a different channel", description: "Choose the Google account that owns the connected channel. Nothing was changed.", tone: "error" },
};

function goToGoogle(authorizationUrl: string): void {
  // Only ever Google's consent screen.
  if (new URL(authorizationUrl).origin !== "https://accounts.google.com") throw new Error("Unexpected authorization address");
  window.location.assign(authorizationUrl);
}

export function useSocialAccounts(enabled = true) {
  return useQuery({ queryKey: ACCOUNTS_KEY, queryFn: () => api<SocialAccountsResponse>("/me/social-accounts"), enabled });
}

/** Sends the browser to Google. The page comes back through the API's callback. */
export function useConnectYouTube() {
  const { toast } = useToast();
  return useMutation({
    mutationFn: () => api<{ authorizationUrl: string }>("/social-accounts/youtube/connect", { method: "POST" }),
    onSuccess: ({ authorizationUrl }) => goToGoogle(authorizationUrl),
    onError: (error) => toast({ title: "Could not start connecting", description: error instanceof ApiError ? error.message : "Try again in a moment.", tone: "error" }),
  });
}

function count(value: string | null): string | null {
  if (value === null) return null;
  const number = Number(value);
  return Number.isFinite(number) ? formatCompact(number) : null;
}

function duration(seconds: number | null): string | null {
  if (seconds === null) return null;
  const minutes = Math.floor(seconds / 60);
  return `${minutes}:${String(seconds % 60).padStart(2, "0")}`;
}

export function ConnectedAccounts() {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const accounts = useSocialAccounts();
  const connect = useConnectYouTube();
  const [videosFor, setVideosFor] = React.useState<SocialAccountView | null>(null);
  const [removing, setRemoving] = React.useState<SocialAccountView | null>(null);
  const [analyticsFor, setAnalyticsFor] = React.useState<SocialAccountView | null>(null);

  // Report the outcome of the trip to Google once, then take it out of the address.
  React.useEffect(() => {
    const url = new URL(window.location.href);
    const outcome = url.searchParams.get("youtube");
    if (!outcome) return;
    url.searchParams.delete("youtube");
    window.history.replaceState(null, "", `${url.pathname}${url.search}${url.hash}`);
    const message = OUTCOMES[outcome];
    if (message) toast(message);
    void queryClient.invalidateQueries({ queryKey: ACCOUNTS_KEY });
    // Once, on arrival: the address is the only input.
  }, []);

  const refresh = useMutation({
    mutationFn: (id: string) => api<{ account: SocialAccountView }>(`/social-accounts/${encodeURIComponent(id)}/refresh`, { method: "POST" }),
    onSuccess: () => toast({ title: "Channel refreshed", tone: "success" }),
    onError: (error) => toast({ title: "Could not refresh", description: error instanceof ApiError ? error.message : "Try again in a moment.", tone: "error" }),
    onSettled: () => queryClient.invalidateQueries({ queryKey: ACCOUNTS_KEY }),
  });

  const disconnect = async (account: SocialAccountView) => {
    await api(`/social-accounts/${encodeURIComponent(account.id)}`, { method: "DELETE" });
    await queryClient.invalidateQueries({ queryKey: ACCOUNTS_KEY });
    toast({ title: "Channel disconnected", tone: "success" });
  };

  return (
    <section className="ci-section" id="profile-accounts" aria-labelledby="profile-accounts-title" aria-busy={accounts.isFetching}>
      <h2 id="profile-accounts-title">Connected accounts</h2>
      <p className="ci-section-lead">The channels your posts are checked against.</p>

      {accounts.isLoading ? (
        <div className="ca-list" aria-hidden>
          {[0, 1, 2].map((row) => (
            <div key={row} className="ca-row">
              <Skeleton className="h-8 w-8 rounded-lg" />
              <Skeleton className="h-4 w-32" />
            </div>
          ))}
          <p className="sr-only" role="status">
            Checking your connected accounts…
          </p>
        </div>
      ) : accounts.isError || !accounts.data ? (
        <div className="ci-failed" role="alert">
          <AlertTriangle aria-hidden size={20} />
          <div>
            <p className="ci-failed-title">We could not check your connected accounts</p>
            <p>This does not change them.</p>
            <Button variant="outline" size="sm" onClick={() => void accounts.refetch()}>
              <RotateCw size={14} aria-hidden /> Try again
            </Button>
          </div>
        </div>
      ) : (
        <ul className="ca-list">
          {accounts.data.connect.platforms.map(({ platform, status }) => {
            const mine = accounts.data.items.filter((item) => item.platform === platform);
            const hasManaged = mine.some((item) => item.managed || item.state === "error");
            return (
              <li key={platform} className="ca-platform">
                <div className="ca-row">
                  <span className="ca-mark" aria-hidden>
                    <PlatformIcon platform={platform} size={17} tone />
                  </span>
                  <span className="ca-name">{PLATFORM_TITLES[platform] ?? platform}</span>
                  {hasManaged ? null : <ConnectControl platform={platform} status={status} pending={connect.isPending} onConnect={() => connect.mutate()} />}
                </div>
                {mine.map((account) => (
                  <AccountRow
                    key={account.id}
                    account={account}
                    busy={(refresh.isPending && refresh.variables === account.id) || connect.isPending}
                    onRefresh={() => refresh.mutate(account.id)}
                    onVideos={() => setVideosFor(account)}
                    onAnalytics={accounts.data.analytics ? () => setAnalyticsFor(account) : null}
                    onReconnect={() => connect.mutate()}
                    onDisconnect={() => setRemoving(account)}
                  />
                ))}
              </li>
            );
          })}
        </ul>
      )}

      <Drawer
        open={videosFor !== null}
        onClose={() => setVideosFor(null)}
        title="Your videos"
        subtitle={videosFor ? (videosFor.displayName ?? videosFor.handle) : undefined}
      >
        {videosFor ? <OwnedVideos accountId={videosFor.id} /> : null}
      </Drawer>

      <Drawer
        open={analyticsFor !== null}
        onClose={() => setAnalyticsFor(null)}
        title="YouTube Analytics"
        subtitle={analyticsFor ? (analyticsFor.displayName ?? analyticsFor.handle) : undefined}
      >
        {analyticsFor ? <ChannelAnalytics accountId={analyticsFor.id} /> : null}
      </Drawer>

      <ConfirmDialog
        open={removing !== null}
        onClose={() => setRemoving(null)}
        title="Disconnect this channel?"
        description="Zesk deletes its access and asks Google to withdraw it. Posts you already submitted keep their history. New posts from this channel will be checked by a reviewer until you connect it again."
        confirmLabel="Disconnect"
        destructive
        onConfirm={() => (removing ? disconnect(removing) : Promise.resolve())}
      />
    </section>
  );
}

function ConnectControl({ platform, status, pending, onConnect }: { platform: string; status: SocialConnectStatus; pending: boolean; onConnect: () => void }) {
  const name = PLATFORM_TITLES[platform] ?? platform;
  if (status === "AVAILABLE") {
    return (
      <Button variant="outline" size="sm" onClick={onConnect} disabled={pending} aria-label={`Connect ${name}`}>
        {pending ? <Loader2 size={14} className="animate-spin" aria-hidden /> : null}
        {pending ? "Opening Google…" : "Connect"}
      </Button>
    );
  }
  const reason = status === "NOT_CONFIGURED" ? `${name} sign-in is not set up in this environment.` : `Connecting ${name} is not built yet. Posts are checked by a reviewer.`;
  return (
    <Tip label={reason}>
      <span className="ci-state ca-soon" tabIndex={0} aria-label={`${name}: ${status === "NOT_CONFIGURED" ? "unavailable" : "coming soon"}. ${reason}`}>
        {status === "NOT_CONFIGURED" ? "Unavailable" : "Soon"}
      </span>
    </Tip>
  );
}

function AccountRow({
  account,
  busy,
  onRefresh,
  onVideos,
  onAnalytics,
  onReconnect,
  onDisconnect,
}: {
  account: SocialAccountView;
  busy: boolean;
  onRefresh: () => void;
  onVideos: () => void;
  /** Null when YouTube Analytics is not switched on here. */
  onAnalytics: (() => void) | null;
  onReconnect: () => void;
  onDisconnect: () => void;
}) {
  const [pictureFailed, setPictureFailed] = React.useState(false);
  const name = account.displayName ?? account.handle;
  const handle = account.displayName && account.handle.startsWith("@") ? account.handle : null;
  const subscribers = count(account.subscriberCount);
  const facts = [
    subscribers ? `${subscribers} subscribers` : null,
    account.videoCount !== null ? `${formatCompact(account.videoCount)} videos` : null,
    account.lastSyncedAt ? `Synced ${formatDateTime(account.lastSyncedAt)}` : null,
  ].filter(Boolean);
  const needsReconnect = account.state === "error";
  const channelUrl = account.channelUrl;

  return (
    <div className="ca-account" data-busy={busy || undefined}>
      <span className="ca-avatar" aria-hidden>
        {account.avatarUrl && !pictureFailed ? <img src={account.avatarUrl} alt="" referrerPolicy="no-referrer" onError={() => setPictureFailed(true)} /> : name.slice(0, 1).toUpperCase()}
      </span>
      <div className="ca-account-main">
        <p className="ca-account-title">
          <span>{name}</span>
          {handle ? <span className="ci-muted">{handle}</span> : null}
        </p>
        <p className="ca-account-facts">
          {account.ownershipVerifiedAt ? (
            <Tip label={account.managed ? `You signed in to Google as this channel's owner on ${formatDate(account.ownershipVerifiedAt)}.` : `Recorded by the review team on ${formatDate(account.ownershipVerifiedAt)}.`}>
              <span className="ca-owner" tabIndex={0}>
                <BadgeCheck size={13} aria-hidden /> Owner verified
              </span>
            </Tip>
          ) : (
            <span>Ownership not verified</span>
          )}
          {facts.map((fact) => (
            <span key={fact} className="tabular-nums">
              {fact}
            </span>
          ))}
        </p>
      </div>
      {needsReconnect ? (
        <>
          <span className="ci-state" data-tone="red">
            <AlertTriangle size={13} aria-hidden /> Reconnect needed
          </span>
          <Button variant="outline" size="sm" onClick={onReconnect} disabled={busy}>
            Reconnect
          </Button>
        </>
      ) : account.managed ? (
        <span className="ci-state" data-tone="green">
          <CheckCircle2 size={13} aria-hidden /> Connected
        </span>
      ) : (
        // On file, but not signed in through the platform: Zesk cannot read or refresh it.
        <Tip label="Recorded by the review team. Connect the channel to manage it here.">
          <span className="ci-state" tabIndex={0}>
            On file
          </span>
        </Tip>
      )}
      {account.managed || needsReconnect ? (
        <ActionMenu
          label={`Actions for ${name}`}
          trigger={
            <button type="button" className="icon-button" aria-label={`Actions for ${name}`} disabled={busy}>
              {busy ? <Loader2 size={16} className="animate-spin" aria-hidden /> : <MoreHorizontal size={16} aria-hidden />}
            </button>
          }
          actions={[
            ...(channelUrl ? [{ label: "View channel", icon: <ExternalLink size={14} aria-hidden />, onSelect: () => void window.open(channelUrl, "_blank", "noopener,noreferrer") }] : []),
            { label: "Refresh", icon: <RefreshCw size={14} aria-hidden />, onSelect: onRefresh, disabled: !account.managed },
            { label: "View videos", icon: <Film size={14} aria-hidden />, onSelect: onVideos, disabled: !account.managed },
            ...(onAnalytics ? [{ label: "Analytics", icon: <BarChart3 size={14} aria-hidden />, onSelect: onAnalytics, disabled: !account.managed }] : []),
            { label: "Reconnect", icon: <RotateCw size={14} aria-hidden />, onSelect: onReconnect },
            "separator" as const,
            { label: "Disconnect", icon: <Unplug size={14} aria-hidden />, onSelect: onDisconnect, destructive: true },
          ]}
        />
      ) : null}
    </div>
  );
}

/**
 * The creator's own uploads, read live from YouTube. With `onPick`, each row offers the video
 * for a campaign submission; ownership is checked again on the server when it is submitted.
 */
export function OwnedVideos({ accountId, onPick }: { accountId: string; onPick?: ((video: OwnedVideoView) => void) | undefined }) {
  const [playing, setPlaying] = React.useState<string | null>(null);
  const videos = useInfiniteQuery({
    queryKey: ["social-account", accountId, "videos"],
    queryFn: ({ pageParam }) => api<OwnedVideosResponse>(`/social-accounts/${encodeURIComponent(accountId)}/videos${pageParam ? `?pageToken=${encodeURIComponent(pageParam)}` : ""}`),
    initialPageParam: "",
    getNextPageParam: (last) => last.nextPageToken ?? undefined,
    staleTime: 60_000,
  });

  if (videos.isLoading) {
    return (
      <div className="ca-videos" aria-busy="true">
        <p className="sr-only" role="status">
          Loading your videos from YouTube…
        </p>
        {[0, 1, 2, 3].map((row) => (
          <div key={row} className="ca-video" aria-hidden>
            <Skeleton className="ca-thumb" />
            <div className="grid flex-1 gap-2">
              <Skeleton className="h-4 w-3/4" />
              <Skeleton className="h-3 w-1/2" />
            </div>
          </div>
        ))}
      </div>
    );
  }

  if (videos.isError || !videos.data) {
    return (
      <div className="ci-failed" role="alert">
        <AlertTriangle aria-hidden size={20} />
        <div>
          <p className="ci-failed-title">Your videos could not load</p>
          <p>{videos.error instanceof ApiError ? videos.error.message : "YouTube did not answer."}</p>
          <Button variant="outline" size="sm" onClick={() => void videos.refetch()}>
            <RotateCw size={14} aria-hidden /> Try again
          </Button>
        </div>
      </div>
    );
  }

  const pages = videos.data.pages;
  const items = pages.flatMap((page) => page.items);
  const statistics = pages[0]?.statistics ?? false;
  if (items.length === 0) return <p className="ci-stage-empty">This channel has no uploads yet.</p>;

  return (
    <div className="ca-videos">
      <p className="ca-videos-note">
        Read from YouTube {pages[0] ? formatDateTime(pages[0].fetchedAt) : ""}. {statistics ? "Counts are YouTube's own and are not verified campaign views." : "Counts are not shown in this environment."}
      </p>
      <ul>
        {items.map((video) => {
          const facts = [
            video.publishedAt ? formatDate(video.publishedAt) : null,
            duration(video.durationSeconds),
            video.privacyStatus && video.privacyStatus !== "public" ? video.privacyStatus.charAt(0).toUpperCase() + video.privacyStatus.slice(1) : null,
          ].filter(Boolean);
          const open = playing === video.id;
          return (
            <li key={video.id}>
              <div className="ca-video">
                <button
                  type="button"
                  className="ca-thumb"
                  onClick={() => setPlaying(open ? null : video.id)}
                  aria-expanded={open}
                  aria-label={`${open ? "Close preview of" : "Preview"} ${video.title}`}
                >
                  {video.thumbnailUrl ? <img src={video.thumbnailUrl} alt="" loading="lazy" referrerPolicy="no-referrer" /> : null}
                  <span className="ca-thumb-play" aria-hidden>
                    <Play size={14} />
                  </span>
                </button>
                <div className="ca-video-main">
                  <p className="ca-video-title">{video.title}</p>
                  <p className="ca-video-facts tabular-nums">{facts.join(" · ")}</p>
                  <dl className="ca-video-stats tabular-nums">
                    {(["views", "likes", "comments"] as const).map((key) => (
                      <div key={key}>
                        <dt>{key.charAt(0).toUpperCase() + key.slice(1)}</dt>
                        <dd>{count(video[key]) ?? <span title="Not available">—</span>}</dd>
                      </div>
                    ))}
                  </dl>
                </div>
                <div className="ca-video-actions">
                  {video.submissionId ? (
                    <span className="ci-state" data-tone="blue">
                      Submitted
                    </span>
                  ) : onPick ? (
                    <Button variant="outline" size="sm" onClick={() => onPick(video)} disabled={video.privacyStatus === "private"} title={video.privacyStatus === "private" ? "Private videos cannot be submitted" : undefined}>
                      Use this video
                    </Button>
                  ) : null}
                </div>
              </div>
              {open ? (
                <UniversalPlayer
                  className="ca-player"
                  platform="YOUTUBE"
                  url={video.url}
                  state={video.embed ? "PLAYABLE" : video.privacyStatus === "private" ? "UNAVAILABLE" : "EMBED_DISABLED"}
                  embed={video.embed}
                  posterUrl={video.thumbnailUrl}
                  title={video.title}
                  durationSeconds={video.durationSeconds}
                  orientation="landscape"
                />
              ) : null}
            </li>
          );
        })}
      </ul>
      {videos.hasNextPage ? (
        <Button variant="ghost" size="sm" onClick={() => void videos.fetchNextPage()} disabled={videos.isFetchingNextPage}>
          {videos.isFetchingNextPage ? <Loader2 size={14} className="animate-spin" aria-hidden /> : null}
          Show more
        </Button>
      ) : null}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Authorized YouTube Analytics                                        */
/* ------------------------------------------------------------------ */

const ANALYTICS_LABELS: Array<{ key: keyof AuthorizedAnalyticsValues; label: string; format: (value: string) => string; hint?: string }> = [
  { key: "views", label: "Views", format: (value) => formatCompact(Number(value)) },
  { key: "engagedViews", label: "Engaged views", format: (value) => formatCompact(Number(value)), hint: "Views that continued past the first moment, as YouTube counts them." },
  { key: "estimatedMinutesWatched", label: "Watch time", format: watchTime },
  { key: "averageViewDuration", label: "Avg. view duration", format: (value) => duration(Number(value)) ?? value },
  { key: "likes", label: "Likes", format: (value) => formatCompact(Number(value)) },
  { key: "comments", label: "Comments", format: (value) => formatCompact(Number(value)) },
  { key: "shares", label: "Shares", format: (value) => formatCompact(Number(value)) },
];

/** Minutes, as YouTube reports them, shown as hours and minutes. A change of unit, not a new number. */
function watchTime(value: string): string {
  const minutes = Number(value);
  if (!Number.isFinite(minutes)) return value;
  return minutes < 60 ? `${minutes} min` : `${Math.floor(minutes / 60).toLocaleString("en-IN")} h ${minutes % 60} min`;
}

const SYNC_STATES: Record<string, string> = {
  QUOTA: "YouTube is limiting requests. The next sync is scheduled automatically.",
  UNAVAILABLE: "YouTube Analytics did not answer on the last sync. It will be tried again.",
  FORBIDDEN: "YouTube refused the analytics request for this channel. Authorize analytics again.",
  RECONNECT: "YouTube no longer allows access. Reconnect the channel.",
};

function AnalyticsTiles({ totals }: { totals: AuthorizedAnalyticsValues | null }) {
  return (
    <dl className="ca-an-tiles tabular-nums">
      {ANALYTICS_LABELS.map(({ key, label, format, hint }) => {
        const value = totals?.[key] ?? null;
        return (
          <div key={key} title={hint}>
            <dt>{label}</dt>
            <dd>{value === null ? <span className="ci-muted">Not available</span> : format(value)}</dd>
          </div>
        );
      })}
    </dl>
  );
}

function DailyTable({ report }: { report: AuthorizedAnalyticsReport }) {
  const [all, setAll] = React.useState(false);
  // Newest first.
  const days = [...report.daily].reverse();
  const shown = all ? days : days.slice(0, 14);
  if (days.length === 0) return <p className="ci-stage-empty">YouTube has no daily data for this period yet.</p>;
  return (
    <div className="ca-an-table-wrap">
      <table className="ca-an-table tabular-nums">
        <caption className="sr-only">Daily performance from YouTube Analytics</caption>
        <thead>
          <tr>
            <th scope="col">Day</th>
            {ANALYTICS_LABELS.map(({ key, label }) => (
              <th key={key} scope="col">
                {label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {shown.map((row) => (
            <tr key={row.day}>
              <th scope="row">{formatDate(row.day)}</th>
              {ANALYTICS_LABELS.map(({ key, format }) => (
                <td key={key}>{row[key] === null ? "—" : format(row[key]!)}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      {days.length > 14 ? (
        <Button variant="ghost" size="sm" onClick={() => setAll((value) => !value)}>
          {all ? "Show the last 14 days" : `Show all ${days.length} days`}
        </Button>
      ) : null}
    </div>
  );
}

/**
 * What the worker stored from the YouTube Analytics API. Every number is YouTube's; a metric it
 * did not return says so. These are not verified campaign views and never affect earnings.
 */
export function ChannelAnalytics({ accountId }: { accountId: string }) {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const key = ["social-account", accountId, "analytics"] as const;
  const analytics = useQuery({
    queryKey: key,
    queryFn: () => api<AuthorizedAnalyticsResponse>(`/social-accounts/${encodeURIComponent(accountId)}/analytics`),
    // While the worker is syncing, look again every few seconds.
    refetchInterval: (query) => (query.state.data?.syncing ? 4000 : false),
  });
  const authorize = useMutation({
    mutationFn: () => api<{ authorizationUrl: string }>(`/social-accounts/${encodeURIComponent(accountId)}/analytics/authorize`, { method: "POST" }),
    onSuccess: ({ authorizationUrl }) => goToGoogle(authorizationUrl),
    onError: (error) => toast({ title: "Could not start", description: error instanceof ApiError ? error.message : "Try again in a moment.", tone: "error" }),
  });
  const sync = useMutation({
    mutationFn: () => api<{ queued: boolean }>(`/social-accounts/${encodeURIComponent(accountId)}/analytics/sync`, { method: "POST" }),
    onError: (error) => toast({ title: "Could not start a sync", description: error instanceof ApiError ? error.message : "Try again in a moment.", tone: "error" }),
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: key });
      void queryClient.invalidateQueries({ queryKey: ACCOUNTS_KEY });
    },
  });

  if (analytics.isLoading) {
    return (
      <div className="ca-an" aria-busy="true">
        <p className="sr-only" role="status">
          Loading analytics…
        </p>
        <Skeleton className="h-24 w-full" />
        <Skeleton className="h-40 w-full" />
      </div>
    );
  }
  if (analytics.isError || !analytics.data) {
    return (
      <div className="ci-failed" role="alert">
        <AlertTriangle aria-hidden size={20} />
        <div>
          <p className="ci-failed-title">Analytics could not load</p>
          <p>{analytics.error instanceof ApiError ? analytics.error.message : "Try again in a moment."}</p>
          <Button variant="outline" size="sm" onClick={() => void analytics.refetch()}>
            <RotateCw size={14} aria-hidden /> Try again
          </Button>
        </div>
      </div>
    );
  }

  const data = analytics.data;
  if (!data.authorized) {
    return (
      <div className="ca-an">
        <p className="ca-an-lead">See how your channel and your submitted videos perform, from YouTube Analytics.</p>
        <ul className="ca-an-points">
          <li>Read-only: views, engaged views, watch time, average view duration, likes, comments and shares, day by day.</li>
          <li>Zesk does not ask for revenue or advertising data, and cannot change anything on your channel.</li>
          <li>These numbers are for you. Campaign earnings still come only from verified views.</li>
        </ul>
        <Button onClick={() => authorize.mutate()} disabled={authorize.isPending}>
          {authorize.isPending ? <Loader2 size={14} className="animate-spin" aria-hidden /> : null}
          {authorize.isPending ? "Opening Google…" : "Authorize YouTube Analytics"}
        </Button>
      </div>
    );
  }

  const channel = data.channel;
  const problem = data.status && data.status !== "OK" ? SYNC_STATES[data.status] : null;
  return (
    <div className="ca-an" aria-busy={data.syncing}>
      <div className="ca-an-head">
        <p className="ca-videos-note" role="status">
          {data.syncing
            ? "Syncing with YouTube Analytics…"
            : data.lastSyncedAt
              ? `Last synced ${formatDateTime(data.lastSyncedAt)}.`
              : "Not synced yet."}{" "}
          {channel?.dataThrough ? `YouTube has data through ${formatDate(channel.dataThrough)}; the most recent days are still being processed.` : null}
        </p>
        <Button variant="outline" size="sm" onClick={() => sync.mutate()} disabled={sync.isPending || data.syncing}>
          {sync.isPending || data.syncing ? <Loader2 size={14} className="animate-spin" aria-hidden /> : <RefreshCw size={14} aria-hidden />}
          Sync now
        </Button>
      </div>
      {problem ? (
        <p className="ca-an-problem" role="alert">
          <AlertTriangle size={14} aria-hidden /> {problem}
        </p>
      ) : null}

      {channel ? (
        <>
          <h3 className="ca-an-title">
            Channel <span className="ci-muted">{formatDate(channel.startDate)} to {formatDate(channel.endDate)}</span>
          </h3>
          {channel.totals ? <AnalyticsTiles totals={channel.totals} /> : <p className="ci-stage-empty">YouTube returned no activity for this period.</p>}
          <h3 className="ca-an-title">Daily</h3>
          <DailyTable report={channel} />
        </>
      ) : data.syncing ? null : (
        <p className="ci-stage-empty">No report has been stored yet. Choose Sync now.</p>
      )}

      {data.videos.length > 0 ? (
        <>
          <h3 className="ca-an-title">Your submitted videos</h3>
          <ul className="ca-an-videos">
            {data.videos.map((video) => (
              <li key={video.videoId}>
                <details>
                  <summary>
                    <span className="ca-an-video-id">{video.videoId}</span>
                    <span className="tabular-nums">{video.totals?.views != null ? `${formatCompact(Number(video.totals.views))} views` : "No data"}</span>
                  </summary>
                  <AnalyticsTiles totals={video.totals} />
                  <DailyTable report={video} />
                </details>
              </li>
            ))}
          </ul>
        </>
      ) : null}

      <p className="ca-videos-note">Source: YouTube Analytics API, authorized by you. Not verified campaign views; these numbers never change an earning.</p>
    </div>
  );
}
