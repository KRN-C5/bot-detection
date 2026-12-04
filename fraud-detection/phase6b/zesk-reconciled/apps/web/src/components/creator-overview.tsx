"use client";

import Link from "next/link";
import { ArrowRight, CheckCircle2, Circle, RotateCcw } from "lucide-react";
import { Badge, Button, Skeleton } from "./primitives";
import type { MyCampaignItem, MyCampaigns } from "@/lib/api";
import { daysLeft } from "@/lib/utils";

interface Step {
  key: string;
  title: string;
  body: string;
  done: boolean;
  href: string | null;
  action: string;
  unavailable?: string | undefined;
}

/**
 * First-time setup, computed from real account state. Hidden once every step is
 * done. The first incomplete step carries the one direct action.
 */
export function SetupChecklist({
  data,
  loading,
  error,
  onRetry,
}: {
  data: MyCampaigns | undefined;
  loading: boolean;
  error: boolean;
  onRetry: () => void;
}) {
  if (loading) return <Skeleton className="h-40 w-full" />;
  if (error || !data) {
    return (
      <div className="setup" role="alert">
        <p className="text-sm text-muted">Your setup progress did not load.</p>
        <Button variant="outline" size="sm" className="mt-3" onClick={onRetry}>
          <RotateCcw aria-hidden className="h-4 w-4" /> Try again
        </Button>
      </div>
    );
  }

  const { setup } = data;
  const steps: Step[] = [
    {
      key: "account",
      title: "Finish your creator profile",
      body: "A username and at least one specialty, so brands and recommendations know what you make.",
      done: setup.account,
      href: "/app/profile",
      action: "Edit profile",
    },
    {
      key: "social",
      title: "Connect a social account",
      body: setup.socialConnectAvailable
        ? "Connected accounts let views verify automatically."
        : "Account connections are not available in this deployment yet. Views are verified by a person instead.",
      done: setup.social,
      href: setup.socialConnectAvailable ? "/app/profile" : null,
      action: "Connect",
      unavailable: setup.socialConnectAvailable ? undefined : "Not available yet",
    },
    {
      key: "join",
      title: "Join a campaign",
      body: "Pick one with a rate and rules that fit your channel.",
      done: setup.joined,
      href: "/discover",
      action: "Find a campaign",
    },
    {
      key: "submit",
      title: "Submit your first video",
      body: "Publish, then paste the live post link on the campaign page.",
      done: setup.submitted,
      href: data.items.find((item) => item.participation.state === "JOINED")?.nextAction.href ?? "/app/campaigns",
      action: "Submit content",
    },
  ];
  const remaining = steps.filter((step) => !step.done);
  if (remaining.length === 0) return null;
  const first = remaining.find((step) => step.href !== null);
  const done = steps.length - remaining.length;

  return (
    <section className="setup" aria-labelledby="setup-title">
      <div className="setup-head">
        <h2 id="setup-title">Get set up</h2>
        <p>
          {done} of {steps.length} done
        </p>
      </div>
      <ol className="setup-steps">
        {steps.map((step) => {
          const current = step === first;
          return (
            <li key={step.key} data-done={step.done ? "" : undefined} aria-current={current ? "step" : undefined}>
              {step.done ? (
                <CheckCircle2 aria-hidden className="setup-icon text-success" />
              ) : (
                <Circle aria-hidden className="setup-icon" />
              )}
              <div className="min-w-0 flex-1">
                <p className="setup-title">
                  {step.title}
                  <span className="sr-only">{step.done ? " (done)" : step.unavailable ? ` (${step.unavailable})` : " (to do)"}</span>
                </p>
                {!step.done ? <p className="setup-body">{step.body}</p> : null}
              </div>
              {current && step.href ? (
                <Button asChild size="sm" variant="primary">
                  <Link href={step.href}>
                    {step.action} <ArrowRight aria-hidden className="h-4 w-4" />
                  </Link>
                </Button>
              ) : !step.done && step.unavailable ? (
                <span className="setup-unavailable">{step.unavailable}</span>
              ) : null}
            </li>
          );
        })}
      </ol>
    </section>
  );
}

/** Joined and applied campaigns that are still open, each with its next action. */
export function ActiveCampaigns({ data, loading }: { data: MyCampaigns | undefined; loading: boolean }) {
  if (loading) return <Skeleton className="mt-6 h-32 w-full" />;
  const active = (data?.items ?? []).filter((item) => item.participation.closedReason === null).slice(0, 4);
  if (active.length === 0) return null;
  return (
    <section className="mt-6" aria-labelledby="active-title">
      <div className="flex items-center justify-between">
        <h2 id="active-title" className="text-sm font-semibold text-ink">
          Active campaigns
        </h2>
        <Link href="/app/campaigns" className="text-sm font-semibold text-gold-deep">
          All my campaigns
        </Link>
      </div>
      <ul className="active-campaigns">
        {active.map((item) => (
          <ActiveCampaignRow key={item.campaign.id} item={item} />
        ))}
      </ul>
    </section>
  );
}

function ActiveCampaignRow({ item }: { item: MyCampaignItem }) {
  const { campaign, nextAction } = item;
  return (
    <li className="active-campaign">
      <div className="min-w-0">
        <Link href={`/campaigns/${campaign.slug}`} className="active-campaign-title">
          {campaign.title}
        </Link>
        <p className="active-campaign-meta">
          {campaign.brand.name} · {daysLeft(campaign.endsAt)} · {item.submissionTotal}{" "}
          {item.submissionTotal === 1 ? "submission" : "submissions"}
        </p>
      </div>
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
    </li>
  );
}
