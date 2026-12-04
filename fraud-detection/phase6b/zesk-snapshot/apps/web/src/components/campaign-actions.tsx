"use client";

import { lazy, Suspense } from "react";
import Link from "next/link";
import { CLOSED_REASON_COPY, resolveParticipation, type PublicCampaign } from "@clipx/contracts";
import { useAuth } from "./providers";
import { Button, Skeleton } from "./primitives";

const MemberActions = lazy(() => import("./member-actions"));

export function CampaignActions({ campaign }: { campaign: PublicCampaign }) {
  const { user, loading } = useAuth();
  const pending = <Skeleton className="mt-5 h-12 w-full" />;
  if (loading) return pending;
  if (!user) {
    const publicState = resolveParticipation({
      campaign: {
        status: campaign.status,
        visibility: campaign.visibility,
        startsAt: campaign.startsAt,
        endsAt: campaign.endsAt,
        remainingMinor: campaign.remainingMinor ?? null,
      },
      viewer: null,
      membership: null,
      application: null,
    });
    if (publicState.cta.kind === "CLOSED") {
      return (
        <p className="mt-5 rounded-xl border border-line-light bg-paper-2 p-4 text-sm text-muted" role="status">
          <strong className="block text-ink">Campaign closed</strong>
          {publicState.closedReason ? CLOSED_REASON_COPY[publicState.closedReason] : null}
        </p>
      );
    }
    const verb = publicState.cta.kind === "APPLY" ? "apply" : "join";
    return (
      <div className="mt-5">
        <Button asChild variant="primary" className="w-full" size="lg">
          <Link href={`/login?next=/campaigns/${campaign.slug}`}>Sign in to {verb}</Link>
        </Button>
        <p className="mt-3 text-center text-xs text-muted">
          New here? <Link className="underline" href="/register">Create a creator account</Link>
        </p>
      </div>
    );
  }
  return (
    <Suspense fallback={pending}>
      <MemberActions initialCampaign={campaign} />
    </Suspense>
  );
}
