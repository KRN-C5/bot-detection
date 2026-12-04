import type { PublicCampaign } from "@clipx/contracts";
import { LivingCover } from "./discover/living-cover";
import { PlatformRow } from "./os/platform-icon";
import { cn, daysLeft, initials, rupeesCompact } from "@/lib/utils";

/** "₹150" from a rate stored in paise per 1,000 views. */
export function rateFigure(campaign: PublicCampaign): string | null {
  if (!campaign.rules) return null;
  const rupees = Number(BigInt(campaign.rules.ratePerThousandMinor)) / 100;
  return `₹${Number.isInteger(rupees) ? rupees : rupees.toFixed(2)}`;
}

function availability(campaign: PublicCampaign): { label: string; tone: "open" | "soon" | "closed" } {
  if (campaign.status !== "ACTIVE") return { label: campaign.status === "PAUSED" ? "Paused" : "Closed", tone: "closed" };
  if (BigInt(campaign.remainingMinor ?? "1") <= 0n) return { label: "Budget used", tone: "closed" };
  if (!campaign.endsAt) return { label: "Open", tone: "open" };
  const days = Math.ceil((Date.parse(campaign.endsAt) - Date.now()) / 86_400_000);
  if (days < 0) return { label: "Ended", tone: "closed" };
  if (days <= 3) return { label: days <= 0 ? "Ends today" : `${days}d left`, tone: "soon" };
  return { label: `${days}d left`, tone: "open" };
}

/**
 * The one campaign card. It shows only what a creator needs to decide whether to open
 * the campaign: cover, name, brand, platforms, rate, availability and how much budget
 * is left. Everything else lives on the campaign page. A plain anchor (not next/link)
 * keeps the cross-document view transition that carries the cover across.
 */
export function CampaignCard({
  campaign,
  className,
  artwork,
  badge,
  actionLabel,
  headingLevel = 3,
  priority = false,
}: {
  campaign: PublicCampaign;
  className?: string;
  artwork?: string | undefined;
  /** One short, data-backed label over the cover. */
  badge?: string | undefined;
  /** The viewer's own state, e.g. "Joined". */
  actionLabel?: string | undefined;
  headingLevel?: 2 | 3 | 4;
  priority?: boolean;
}) {
  const Heading = `h${headingLevel}` as const;
  const rate = rateFigure(campaign);
  const state = availability(campaign);
  const used = Math.round(campaign.capacityPercent);
  const remaining = campaign.remainingMinor ?? campaign.rewardBudgetMinor;

  return (
    <a href={`/campaigns/${campaign.slug}`} className={cn("ccard", className)} data-state={state.tone}>
      <LivingCover
        slug={campaign.slug}
        category={campaign.category}
        coverImageUrl={campaign.coverImageUrl}
        artwork={artwork}
        priority={priority}
        className="ccard-cover"
      >
        {campaign.isDemo || badge || actionLabel ? (
          <span className="ccard-flags">
            {campaign.isDemo ? <span className="ccard-flag">Demo</span> : null}
            {badge ? <span className="ccard-flag ccard-flag-strong">{badge}</span> : null}
            {actionLabel ? <span className="ccard-flag ccard-flag-strong">{actionLabel}</span> : null}
          </span>
        ) : null}
      </LivingCover>
      <span className="ccard-body">
        <span className="ccard-brand">
          <span className="ccard-mark" aria-hidden>
            {initials(campaign.brand.name).slice(0, 1)}
          </span>
          <span className="ccard-brand-name">{campaign.brand.name}</span>
          <PlatformRow platforms={campaign.platforms} size={13} />
        </span>
        <Heading className="ccard-title">{campaign.title}</Heading>
        <span className="ccard-foot">
          {rate ? (
            <span className="ccard-rate">
              <b>{rate}</b>
              <span>/1K</span>
            </span>
          ) : (
            <span className="ccard-rate">
              <b>{rupeesCompact(campaign.rewardBudgetMinor)}</b>
              <span>pool</span>
            </span>
          )}
          <span className="ccard-when" title={campaign.endsAt ? daysLeft(campaign.endsAt) : undefined}>
            {state.label}
          </span>
        </span>
        <span
          className="ccard-budget"
          role="img"
          aria-label={`${rupeesCompact(remaining)} of ${rupeesCompact(campaign.rewardBudgetMinor)} budget left`}
          title={`${rupeesCompact(remaining)} left of ${rupeesCompact(campaign.rewardBudgetMinor)}`}
        >
          <span style={{ transform: `scaleX(${Math.max(0.02, 1 - used / 100)})` }} />
        </span>
      </span>
    </a>
  );
}
