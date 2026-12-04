import type { HomeCampaign } from "./data";

/** A campaign as it appears on Discover: cover, title, brand and rate. */
export function CoverCard({ campaign, eager = false }: { campaign: HomeCampaign; eager?: boolean }) {
  return (
    <span className="zh-card">
      <span className="zh-card-cover">
        <img src={campaign.cover} alt="" width="320" height="200" loading={eager ? "eager" : "lazy"} decoding="async" />
      </span>
      <span className="zh-card-body">
        <span className="zh-card-title">{campaign.title}</span>
        <span className="zh-card-meta">
          <span>{campaign.brand}</span>
          <b>{campaign.rate}</b>
        </span>
      </span>
    </span>
  );
}

