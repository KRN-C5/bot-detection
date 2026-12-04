"use client";

import * as React from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, ExternalLink, Loader2, PenLine, X } from "lucide-react";
import { Button, FieldError, Label, StatusBadge, Textarea } from "./primitives";
import { useToast } from "./providers";
import { api, ApiError, type DraftItem } from "@/lib/api";
import { formatDate } from "@/lib/utils";

type Decision = "APPROVE" | "REQUEST_CHANGES" | "REJECT";

/**
 * Pre-publication drafts for campaigns that review before posting. Brands
 * approve, ask for changes with a note, or reject with a note. Every decision
 * is kept in the draft's history for the creator.
 */
export function BrandDraftReview() {
  const query = useQuery({
    queryKey: ["brand", "drafts"],
    queryFn: () => api<{ items: Array<DraftItem & { creator: string }> }>("/drafts/review-queue"),
  });
  const items = query.data?.items ?? [];
  const pending = items.filter((item) => item.status === "PENDING");
  if (query.isLoading || query.isError || items.length === 0) return null;

  return (
    <section className="mt-8" aria-labelledby="draft-review-title">
      <h2 id="draft-review-title" className="text-base font-semibold text-ink">
        Drafts before posting ({pending.length})
      </h2>
      <p className="mt-1 text-sm text-muted">Creators on review-first campaigns wait for your decision before they publish.</p>
      {pending.length === 0 ? (
        <p className="mt-3 rounded-xl border border-dashed border-line-2 p-4 text-sm text-muted">No drafts waiting for review.</p>
      ) : (
        <ul className="mt-3 space-y-3">
          {pending.map((draft) => (
            <DraftReviewRow key={draft.id} draft={draft} />
          ))}
        </ul>
      )}
    </section>
  );
}

function DraftReviewRow({ draft }: { draft: DraftItem & { creator: string } }) {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [mode, setMode] = React.useState<Decision | null>(null);
  const [note, setNote] = React.useState("");
  const latest = draft.revisions[0];

  const decide = useMutation({
    mutationFn: (decision: Decision) =>
      api(`/drafts/${draft.id}/review`, {
        method: "POST",
        body: JSON.stringify({ decision, note: note.trim() || undefined, expectedVersion: draft.version }),
      }),
    onSuccess: async (_data, decision) => {
      toast({
        title: decision === "APPROVE" ? "Draft approved" : decision === "REJECT" ? "Draft rejected" : "Changes requested",
        description: "The creator sees your decision in Drafts.",
        tone: "success",
      });
      setMode(null);
      setNote("");
      await queryClient.invalidateQueries({ queryKey: ["brand", "drafts"] });
    },
  });

  const id = `draft-note-${draft.id}`;
  return (
    <li className="app-card p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-sm font-semibold text-ink">{draft.title}</p>
          <p className="mt-0.5 text-xs text-muted">
            {draft.creator} · {draft.campaign.title} · revision {draft.currentRevision} · {formatDate(draft.updatedAt)}
          </p>
          {latest ? (
            <a href={latest.mediaUrl} target="_blank" rel="noreferrer" className="mt-2 inline-flex items-center gap-1 text-sm underline">
              Open draft <ExternalLink aria-hidden className="h-3.5 w-3.5" />
              <span className="sr-only">(opens in a new tab)</span>
            </a>
          ) : null}
          {latest?.notes ? <p className="mt-1 text-sm text-muted">“{latest.notes}”</p> : null}
        </div>
        <StatusBadge status={draft.status} />
      </div>
      {mode && mode !== "APPROVE" ? (
        <div className="mt-3">
          <Label htmlFor={id}>{mode === "REJECT" ? "Why it cannot run" : "What to change"}</Label>
          <Textarea id={id} rows={2} maxLength={1000} value={note} onChange={(event) => setNote(event.target.value)} />
        </div>
      ) : null}
      <FieldError message={decide.error instanceof ApiError ? decide.error.message : decide.error ? "Try again." : undefined} />
      <div className="mt-3 flex flex-wrap gap-2">
        {mode && mode !== "APPROVE" ? (
          <>
            <Button size="sm" variant="dark" disabled={decide.isPending} onClick={() => decide.mutate(mode)}>
              {decide.isPending ? <Loader2 aria-hidden className="h-4 w-4 animate-spin" /> : null}
              {mode === "REJECT" ? "Reject draft" : "Send feedback"}
            </Button>
            <Button size="sm" variant="ghost" onClick={() => setMode(null)}>
              Cancel
            </Button>
          </>
        ) : (
          <>
            <Button size="sm" variant="dark" disabled={decide.isPending} onClick={() => decide.mutate("APPROVE")}>
              <Check aria-hidden className="h-4 w-4" /> Approve
            </Button>
            <Button size="sm" variant="outline" onClick={() => setMode("REQUEST_CHANGES")}>
              <PenLine aria-hidden className="h-4 w-4" /> Request changes
            </Button>
            <Button size="sm" variant="ghost" onClick={() => setMode("REJECT")}>
              <X aria-hidden className="h-4 w-4" /> Reject
            </Button>
          </>
        )}
      </div>
    </li>
  );
}
