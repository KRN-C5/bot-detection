"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ExternalLink, FilePlus2, Info, Loader2, RotateCcw, Send, Upload } from "lucide-react";
import { DRAFT_STATUSES, draftNextStep, type DraftStatus } from "@clipx/contracts";
import { AppShell } from "@/components/app-shell";
import { Badge, Button, EmptyState, FieldError, Input, Label, Select, Skeleton, StatusBadge, Textarea } from "@/components/ui";
import { useToast } from "@/components/providers";
import { api, ApiError, type DraftItem, type DraftList } from "@/lib/api";
import { formatDate, humanize } from "@/lib/utils";

const LABELS: Record<DraftStatus, string> = {
  NEEDS_CHANGES: "Needs changes",
  PENDING: "Pending",
  APPROVED: "Approved",
  POSTED: "Posted",
  REJECTED: "Rejected",
};

const EMPTY: Record<DraftStatus, { title: string; body: string }> = {
  NEEDS_CHANGES: { title: "Nothing to revise", body: "When a brand asks for changes, the draft and their feedback land here." },
  PENDING: { title: "No drafts waiting", body: "Drafts you upload wait here until the brand reviews them." },
  APPROVED: { title: "No approved drafts", body: "Approved drafts appear here so you can publish and add the live link." },
  POSTED: { title: "Nothing posted yet", body: "After you add a live link, the draft moves here and the post goes to Submissions." },
  REJECTED: { title: "No rejected drafts", body: "Drafts a brand declines stay here with their reason." },
};

const UPLOAD_NOTE =
  "File uploads are not available in this deployment. Paste a private link to the video (Google Drive, Dropbox or an unlisted YouTube link).";

function errorText(error: unknown): string {
  if (error instanceof ApiError) return error.message;
  return "The request did not go through. Your input is still here; try again.";
}

export default function DraftsPage() {
  return (
    <React.Suspense fallback={<Skeleton className="mx-auto mt-10 h-64 w-[min(100%-2rem,76rem)]" />}>
      <DraftsView />
    </React.Suspense>
  );
}

function DraftsView() {
  const params = useSearchParams();
  const router = useRouter();
  const query = useQuery({ queryKey: ["drafts", "me"], queryFn: () => api<DraftList>("/drafts/me") });
  const items = query.data?.items ?? [];
  const counts = Object.fromEntries(DRAFT_STATUSES.map((status) => [status, items.filter((item) => item.status === status).length])) as Record<
    DraftStatus,
    number
  >;
  const requested = DRAFT_STATUSES.find((status) => status === params.get("status"));
  const status: DraftStatus = requested ?? DRAFT_STATUSES.find((value) => counts[value] > 0) ?? "NEEDS_CHANGES";
  const newFor = params.get("new");
  const [composing, setComposing] = React.useState(Boolean(newFor));
  React.useEffect(() => {
    if (newFor) setComposing(true);
  }, [newFor]);

  function setStatus(next: DraftStatus) {
    const url = new URLSearchParams(params.toString());
    url.set("status", next);
    url.delete("new");
    router.replace(`/app/drafts?${url}`, { scroll: false });
  }

  const visible = items.filter((item) => item.status === status);
  const campaigns = query.data?.draftCampaigns ?? [];

  return (
    <AppShell
      section="creator"
      title="Drafts"
      subtitle="For campaigns that review your cut before it goes live. Upload a draft, act on feedback, then add the live link once approved."
      actions={
        campaigns.length > 0 ? (
          <Button variant="dark" onClick={() => setComposing((value) => !value)} aria-expanded={composing} aria-controls="new-draft">
            <FilePlus2 aria-hidden className="h-4 w-4" /> New draft
          </Button>
        ) : null
      }
    >
      {composing && campaigns.length > 0 ? (
        <NewDraftForm
          campaigns={campaigns}
          initialSlug={newFor}
          onDone={() => {
            setComposing(false);
            setStatus("PENDING");
          }}
        />
      ) : null}

      {query.isSuccess && campaigns.length === 0 && items.length === 0 ? (
        <EmptyState
          title="No campaigns need drafts"
          description="Some campaigns ask to see your cut before you publish. Join one and its drafts will live here."
          action={
            <Button asChild variant="dark">
              <Link href="/discover">Find a campaign</Link>
            </Button>
          }
        />
      ) : (
        <>
          <div className="segmented mt-2" role="group" aria-label="Filter drafts by status">
            {DRAFT_STATUSES.map((value) => (
              <button key={value} type="button" aria-pressed={status === value} onClick={() => setStatus(value)}>
                {LABELS[value]}
                <span className="segmented-count">{counts[value]}</span>
              </button>
            ))}
          </div>

          {query.isLoading ? (
            <div className="mt-5 space-y-3">
              <Skeleton className="h-36 w-full" />
              <Skeleton className="h-36 w-full" />
            </div>
          ) : query.isError ? (
            <div className="mt-5" role="alert">
              <EmptyState
                title="Drafts did not load"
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
              <EmptyState title={EMPTY[status].title} description={EMPTY[status].body} />
            </div>
          ) : (
            <ul className="draft-list">
              {visible.map((draft) => (
                <DraftCard key={draft.id} draft={draft} />
              ))}
            </ul>
          )}
        </>
      )}
    </AppShell>
  );
}

function NewDraftForm({
  campaigns,
  initialSlug,
  onDone,
}: {
  campaigns: DraftList["draftCampaigns"];
  initialSlug: string | null;
  onDone: () => void;
}) {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [campaignId, setCampaignId] = React.useState(
    campaigns.find((campaign) => campaign.slug === initialSlug)?.id ?? campaigns[0]?.id ?? "",
  );
  const [title, setTitle] = React.useState("");
  const [mediaUrl, setMediaUrl] = React.useState("");
  const [notes, setNotes] = React.useState("");
  const [localError, setLocalError] = React.useState("");
  const selected = campaigns.find((campaign) => campaign.id === campaignId);

  const create = useMutation({
    mutationFn: () =>
      api(`/campaigns/${campaignId}/drafts`, {
        method: "POST",
        body: JSON.stringify({ title: title.trim(), mediaUrl: mediaUrl.trim(), notes: notes.trim() || undefined }),
      }),
    onSuccess: async () => {
      toast({ title: "Draft sent for review", description: "The brand will approve it or ask for changes.", tone: "success" });
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["drafts", "me"] }),
        queryClient.invalidateQueries({ queryKey: ["campaigns", "mine"] }),
      ]);
      onDone();
    },
  });

  const error = localError || (create.error ? errorText(create.error) : "");
  return (
    <form
      id="new-draft"
      className="draft-form app-card"
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        if (title.trim().length < 3) return setLocalError("Give the draft a short title.");
        if (!/^https:\/\/\S+$/i.test(mediaUrl.trim())) return setLocalError("Paste a full https:// link to the draft video.");
        setLocalError("");
        create.mutate();
      }}
    >
      <h2>New draft</h2>
      <div className="draft-form-grid">
        <div>
          <Label htmlFor="draft-campaign">Campaign</Label>
          <Select id="draft-campaign" value={campaignId} onChange={(event) => setCampaignId(event.target.value)}>
            {campaigns.map((campaign) => (
              <option key={campaign.id} value={campaign.id}>
                {campaign.title} · {campaign.brand}
              </option>
            ))}
          </Select>
        </div>
        <div>
          <Label htmlFor="draft-title">Title</Label>
          <Input id="draft-title" value={title} maxLength={100} onChange={(event) => setTitle(event.target.value)} />
        </div>
        <div className="draft-form-wide">
          <Label htmlFor="draft-url">Link to the draft video</Label>
          <Input
            id="draft-url"
            type="url"
            inputMode="url"
            placeholder="https://drive.google.com/…"
            value={mediaUrl}
            onChange={(event) => setMediaUrl(event.target.value)}
            aria-describedby="draft-url-help draft-error"
            aria-invalid={Boolean(error)}
          />
          <p id="draft-url-help" className="mt-1.5 text-xs text-muted">
            {UPLOAD_NOTE}
          </p>
        </div>
        <div className="draft-form-wide">
          <Label htmlFor="draft-notes">Note for the brand (optional)</Label>
          <Textarea id="draft-notes" rows={2} maxLength={1000} value={notes} onChange={(event) => setNotes(event.target.value)} />
        </div>
      </div>
      {selected?.contentRequirements.length ? (
        <div className="draft-requirements">
          <p>Requirements for {selected.title}</p>
          <ul>
            {selected.contentRequirements.map((item) => (
              <li key={item}>{item}</li>
            ))}
          </ul>
        </div>
      ) : null}
      <FieldError id="draft-error" message={error} />
      <div className="mt-4 flex flex-wrap gap-2">
        <Button type="submit" variant="dark" disabled={create.isPending}>
          {create.isPending ? <Loader2 aria-hidden className="h-4 w-4 animate-spin" /> : <Send aria-hidden className="h-4 w-4" />}
          {create.isError ? "Try again" : "Send for review"}
        </Button>
        <Button type="button" variant="ghost" onClick={onDone}>
          Cancel
        </Button>
      </div>
    </form>
  );
}

function DraftCard({ draft }: { draft: DraftItem }) {
  const next = draftNextStep(draft.status);
  const feedback = draft.reviews[0];
  const history = [
    ...draft.revisions.map((revision) => ({
      at: revision.createdAt,
      key: revision.id,
      text: `Revision ${revision.revisionNumber} uploaded`,
      detail: revision.notes,
      href: revision.mediaUrl,
    })),
    ...draft.reviews.map((review) => ({
      at: review.createdAt,
      key: review.id,
      text: `${humanize(review.decision)} on revision ${review.revisionNumber}`,
      detail: review.note,
      href: null as string | null,
    })),
  ].sort((a, b) => Date.parse(b.at) - Date.parse(a.at));

  return (
    <li className="draft-card app-card">
      <div className="draft-card-head">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <StatusBadge status={draft.status} />
            <Badge tone="neutral">Revision {draft.currentRevision}</Badge>
            {draft.campaign.isDemo ? <Badge tone="neutral">Sandbox</Badge> : null}
          </div>
          <h2 className="draft-title">{draft.title}</h2>
          <p className="draft-meta">
            <Link href={`/campaigns/${draft.campaign.slug}`} className="underline underline-offset-2">
              {draft.campaign.title}
            </Link>{" "}
            · {draft.campaign.brand} · updated {formatDate(draft.updatedAt)}
          </p>
        </div>
      </div>

      {feedback?.note ? (
        <div className="draft-feedback" data-decision={feedback.decision}>
          <p className="draft-feedback-label">Brand feedback on revision {feedback.revisionNumber}</p>
          <p>{feedback.note}</p>
        </div>
      ) : null}

      <p className="draft-next">
        <Info aria-hidden className="h-4 w-4 shrink-0" /> {next.label}
      </p>

      {next.action === "REVISE" ? <RevisionForm draft={draft} /> : null}
      {next.action === "POST" ? <LiveLinkForm draft={draft} /> : null}
      {draft.status === "POSTED" && draft.submission ? (
        <p className="draft-posted">
          Live post{" "}
          <a href={draft.submission.url} target="_blank" rel="noreferrer" className="underline">
            {draft.submission.url}
          </a>{" "}
          · {humanize(draft.submission.reviewStatus)}.{" "}
          <Link href="/app/submissions" className="font-semibold underline">
            Track in Submissions
          </Link>
        </p>
      ) : null}

      <details className="draft-history">
        <summary>History ({history.length})</summary>
        <ol>
          {history.map((entry) => (
            <li key={entry.key}>
              <time dateTime={entry.at}>{formatDate(entry.at)}</time>
              <span>
                {entry.text}
                {entry.href ? (
                  <>
                    {" "}
                    <a href={entry.href} target="_blank" rel="noreferrer" className="underline">
                      open <ExternalLink aria-hidden className="inline h-3 w-3" />
                      <span className="sr-only">(opens in a new tab)</span>
                    </a>
                  </>
                ) : null}
                {entry.detail ? <span className="draft-history-detail">{entry.detail}</span> : null}
              </span>
            </li>
          ))}
        </ol>
      </details>
    </li>
  );
}

function useDraftMutation(path: string, success: { title: string; description: string }) {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: Record<string, unknown>) => api(path, { method: "POST", body: JSON.stringify(body) }),
    onSuccess: async () => {
      toast({ ...success, tone: "success" });
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["drafts", "me"] }),
        queryClient.invalidateQueries({ queryKey: ["campaigns", "mine"] }),
        queryClient.invalidateQueries({ queryKey: ["submissions", "me"] }),
      ]);
    },
  });
}

function RevisionForm({ draft }: { draft: DraftItem }) {
  const [mediaUrl, setMediaUrl] = React.useState("");
  const [notes, setNotes] = React.useState("");
  const [localError, setLocalError] = React.useState("");
  const revise = useDraftMutation(`/drafts/${draft.id}/revisions`, {
    title: "Revision sent",
    description: "The draft is back with the brand for review.",
  });
  const id = `revise-${draft.id}`;
  const error = localError || (revise.error ? errorText(revise.error) : "");
  return (
    <form
      className="draft-action"
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        if (!/^https:\/\/\S+$/i.test(mediaUrl.trim())) return setLocalError("Paste a full https:// link to the revised video.");
        setLocalError("");
        revise.mutate({ mediaUrl: mediaUrl.trim(), notes: notes.trim() || undefined, expectedVersion: draft.version });
      }}
    >
      <Label htmlFor={`${id}-url`}>Revised video link</Label>
      <Input
        id={`${id}-url`}
        type="url"
        inputMode="url"
        placeholder="https://"
        value={mediaUrl}
        onChange={(event) => setMediaUrl(event.target.value)}
        aria-describedby={`${id}-help ${id}-error`}
        aria-invalid={Boolean(error)}
      />
      <p id={`${id}-help`} className="mt-1.5 text-xs text-muted">
        {UPLOAD_NOTE}
      </p>
      <Label htmlFor={`${id}-notes`} className="mt-3">
        What changed (optional)
      </Label>
      <Textarea id={`${id}-notes`} rows={2} maxLength={1000} value={notes} onChange={(event) => setNotes(event.target.value)} />
      <FieldError id={`${id}-error`} message={error} />
      <Button type="submit" variant="dark" size="sm" className="mt-3" disabled={revise.isPending}>
        {revise.isPending ? <Loader2 aria-hidden className="h-4 w-4 animate-spin" /> : <Upload aria-hidden className="h-4 w-4" />}
        {revise.isError ? "Try again" : "Upload revision"}
      </Button>
    </form>
  );
}

function LiveLinkForm({ draft }: { draft: DraftItem }) {
  const [url, setUrl] = React.useState("");
  const [localError, setLocalError] = React.useState("");
  const post = useDraftMutation(`/drafts/${draft.id}/post`, {
    title: "Live link added",
    description: "The post is queued for verification in Submissions.",
  });
  const id = `post-${draft.id}`;
  const error = localError || (post.error ? errorText(post.error) : "");
  return (
    <form
      className="draft-action"
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        if (!URL.canParse(url.trim()) || !/^https?:\/\//i.test(url.trim())) {
          return setLocalError("Paste the full link of the published post.");
        }
        setLocalError("");
        post.mutate({ url: url.trim(), expectedVersion: draft.version });
      }}
    >
      <Label htmlFor={`${id}-url`}>Live post link</Label>
      <Input
        id={`${id}-url`}
        type="url"
        inputMode="url"
        placeholder="https://youtube.com/shorts/…"
        value={url}
        onChange={(event) => setUrl(event.target.value)}
        aria-describedby={`${id}-error`}
        aria-invalid={Boolean(error)}
      />
      <FieldError id={`${id}-error`} message={error} />
      <Button type="submit" variant="dark" size="sm" className="mt-3" disabled={post.isPending}>
        {post.isPending ? <Loader2 aria-hidden className="h-4 w-4 animate-spin" /> : <Send aria-hidden className="h-4 w-4" />}
        {post.isError ? "Try again" : "Add live link"}
      </Button>
    </form>
  );
}
