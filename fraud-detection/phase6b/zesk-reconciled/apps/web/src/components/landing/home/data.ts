import type { PublicCampaign } from "@clipx/contracts";
import { campaignArt } from "@/lib/campaign-art";
import { rupees, rupeesCompact } from "@/lib/utils";

/**
 * Everything the landing page draws. Campaign names, rates and budgets come from the live
 * catalog. Performance and earnings on the page are one worked example, computed from the
 * lead campaign's real rate and cap, and labelled "Example" wherever they appear.
 */
export interface HomeCampaign {
  slug: string;
  title: string;
  brand: string;
  cover: string;
  rate: string;
  platforms: string[];
  category: string | null;
  budget: string;
  remaining: string;
  usedPercent: number;
  creators: number;
  isDemo: boolean;
}

export interface HomeExample {
  views: number;
  likes: number;
  comments: number;
  engagement: string;
  earned: string;
  earnedCompact: string;
  rate: string;
  cap: string | null;
  /** Cumulative verified views at seven readings, for the chart. */
  series: number[];
  ledger: Array<{ label: string; amount: string; state: string }>;
}

export interface HomeData {
  campaigns: HomeCampaign[];
  total: number;
  lead: HomeCampaign | null;
  example: HomeExample;
  requirements: string[];
  tags: string[];
  demo: boolean;
}

export const CLIPS = {
  creator: "/art/clip-creator.webp",
  creatorSmall: "/art/clip-creator-400.webp",
  side: ["/art/clip-streetwear.webp", "/art/clip-skincare.webp", "/art/clip-track.webp", "/art/clip-game.webp", "/art/clip-coffee.webp"],
} as const;

const toHome = (campaign: PublicCampaign): HomeCampaign => ({
  slug: campaign.slug,
  title: campaign.title,
  brand: campaign.brand.name,
  cover: campaignArt(campaign),
  rate: campaign.rateLabel.replace(" / 1K views", ""),
  platforms: campaign.platforms,
  category: campaign.category ?? null,
  budget: rupeesCompact(campaign.rewardBudgetMinor),
  remaining: rupeesCompact(campaign.remainingMinor ?? "0"),
  usedPercent: Math.round(campaign.capacityPercent),
  creators: campaign.creatorCount,
  isDemo: campaign.isDemo,
});

const EXAMPLE_VIEWS = 48_200;
const CURVE = [0.04, 0.13, 0.31, 0.55, 0.76, 0.91, 1];

export function buildHomeData(items: PublicCampaign[], total: number): HomeData {
  const source = items.find((campaign) => campaign.rules) ?? null;
  const rate = source?.rules ? BigInt(source.rules.ratePerThousandMinor) : 15_000n;
  const cap = source?.rules?.perSubmissionCapMinor ? BigInt(source.rules.perSubmissionCapMinor) : null;
  let earned = (BigInt(EXAMPLE_VIEWS) * rate) / 1000n;
  if (cap !== null && earned > cap) earned = cap;
  const fee = (earned * 5n) / 100n;
  const likes = Math.round(EXAMPLE_VIEWS * 0.058);
  const comments = Math.round(EXAMPLE_VIEWS * 0.004);

  return {
    campaigns: items.map(toHome),
    total,
    lead: source ? toHome(source) : null,
    example: {
      views: EXAMPLE_VIEWS,
      likes,
      comments,
      engagement: `${(((likes + comments) / EXAMPLE_VIEWS) * 100).toFixed(1)}%`,
      earned: rupees(earned - fee),
      earnedCompact: rupeesCompact(earned - fee),
      rate: rupeesCompact(rate),
      cap: cap !== null ? rupeesCompact(cap) : null,
      series: CURVE.map((point) => Math.round(EXAMPLE_VIEWS * point)),
      ledger: [
        { label: "Reward for verified views", amount: rupees(earned), state: "Settled" },
        { label: "Service fee, 5%", amount: `−${rupees(fee)}`, state: "Settled" },
        { label: "To your wallet", amount: rupees(earned - fee), state: "Available" },
      ],
    },
    requirements: source?.contentRequirements?.slice(0, 3) ?? [],
    tags: [...(source?.rules?.requiredHashtags ?? []), ...(source?.rules?.requiredMentions ?? [])].slice(0, 3),
    demo: items.some((campaign) => campaign.isDemo),
  };
}

/** SVG path for the example series in a 0..100 by 0..40 box. */
export function seriesPath(series: number[]): { line: string; area: string } {
  const max = Math.max(...series, 1);
  const points = series.map((value, index) => [(index / (series.length - 1)) * 100, 38 - (value / max) * 34] as const);
  let line = `M${points[0]![0]},${points[0]![1]}`;
  for (let index = 1; index < points.length; index += 1) {
    const [x0, y0] = points[index - 1]!;
    const [x1, y1] = points[index]!;
    const mid = (x0 + x1) / 2;
    line += ` C${mid},${y0} ${mid},${y1} ${x1},${y1}`;
  }
  return { line, area: `${line} L100,40 L0,40 Z` };
}

export const compactViews = (value: number) => (value >= 1000 ? `${(value / 1000).toFixed(value % 1000 === 0 ? 0 : 1)}K` : String(value));
