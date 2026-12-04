import type { PublicCampaign } from "@clipx/contracts";
import { rateFigure } from "@/components/campaign-card";
import { PlatformRow } from "@/components/os/platform-icon";
import { daysLeft, rupeesCompact } from "@/lib/utils";
import { LivingCover } from "./living-cover";
import { Shelf } from "./shelf";

/** Featured campaigns, chosen by the Zesk team. Wide posters with the essentials over a scrim. */
export function FeaturedRow({ campaigns }: { campaigns: PublicCampaign[] }) {
  if (campaigns.length === 0) return null;
  return (
    <Shelf id="featured" title="Featured" tip="Picked by the Zesk team." wide>
      {campaigns.map((campaign, index) => {
        const rate = rateFigure(campaign);
        return (
          <a key={campaign.id} href={`/campaigns/${campaign.slug}`} className="feat">
            <LivingCover slug={campaign.slug} category={campaign.category} coverImageUrl={campaign.coverImageUrl} className="feat-cover" priority={index < 2} />
            <span className="feat-scrim" aria-hidden />
            <span className="feat-copy">
              <span className="feat-brand">
                {campaign.brand.name}
                <PlatformRow platforms={campaign.platforms} size={13} />
              </span>
              <span className="feat-title">{campaign.title}</span>
              <span className="feat-facts">
                {rate ? (
                  <span>
                    <b>{rate}</b> /1K views
                  </span>
                ) : null}
                <span>{rupeesCompact(campaign.remainingMinor ?? campaign.rewardBudgetMinor)} left</span>
                <span>{daysLeft(campaign.endsAt)}</span>
              </span>
            </span>
          </a>
        );
      })}
    </Shelf>
  );
}
