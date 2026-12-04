import type { PublicCampaign } from "@clipx/contracts";
import { rateFigure } from "@/components/campaign-card";
import { PlatformRow } from "@/components/os/platform-icon";
import { LivingCover } from "./living-cover";
import { Shelf } from "./shelf";

/**
 * Trending this week: the server's top fifteen, shown as a chart. The rank numeral sits
 * behind the poster so position reads before anything else.
 */
export function TrendingChart({ items }: { items: Array<{ rank: number; campaign: PublicCampaign }> }) {
  if (items.length === 0) return null;
  return (
    <Shelf
      id="trending"
      title="Trending this week"
      tip="Top 15 by the last 7 days: growth in verified views, creators posting, approved posts and new joins."
      className="trend"
    >
      {items.map(({ rank, campaign }) => {
        const rate = rateFigure(campaign);
        return (
          <a key={campaign.id} href={`/campaigns/${campaign.slug}`} className="trend-item">
            <span className="trend-rank" aria-hidden>
              {rank}
            </span>
            <LivingCover slug={campaign.slug} category={campaign.category} coverImageUrl={campaign.coverImageUrl} className="trend-cover" priority={rank <= 4} />
            <span className="trend-meta">
              <span className="sr-only">Rank {rank}. </span>
              <span className="trend-title">{campaign.title}</span>
              <span className="trend-sub">
                <span className="trend-brand">{campaign.brand.name}</span>
                <PlatformRow platforms={campaign.platforms} size={12} />
              </span>
              {rate ? (
                <span className="trend-rate">
                  <b>{rate}</b> /1K views
                </span>
              ) : null}
            </span>
          </a>
        );
      })}
    </Shelf>
  );
}
