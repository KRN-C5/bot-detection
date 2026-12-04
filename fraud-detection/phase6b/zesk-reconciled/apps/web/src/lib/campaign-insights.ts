export interface CampaignInsights {
  generatedAt: string;
  isDemo: boolean;
  verification: "MANUAL" | "API";
  budget: {
    totalMinor: string;
    settledMinor: string;
    accruedMinor: string;
    spentMinor: string;
    remainingMinor: string;
    spentBps: number;
  };
  payout: {
    ratePerThousandMinor: string;
    minimumPayoutMinor: string;
    minimumEligibleViews: number;
    maximumPayoutMinor: string | null;
    maximumPerCreatorMinor: string | null;
    limitScope: "SUBMISSION";
  } | null;
  totals: {
    verifiedViews: string;
    approvedSubmissions: number;
    activeCreators: number;
    approvedEarningsMinor: string;
    viewsInRange: number;
  };
  platforms: Array<{ platform: string; earnedMinor: string; views: string; submissions: number; shareBps: number }>;
  leaderboard: Array<{
    rank: number;
    name: string;
    handle: string | null;
    avatarUrl: string | null;
    anonymous: boolean;
    views: string;
    earnedMinor: string;
    submissions: number;
  }>;
  series: {
    from: string;
    to: string;
    rangeDays: number;
    platform: string | null;
    points: Array<{ date: string; total: number; platforms: Record<string, number> }>;
  };
}

export interface CampaignResource {
  id: string;
  kind: string;
  title: string;
  description: string | null;
  host: string;
  membersOnly: boolean;
  url: string | null;
  locked: boolean;
}

/** 12,34,567 → "12.3L"; used on axes and tiles where the exact figure is one hover away. */
export function compactCount(value: number | string | bigint): string {
  const number = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(number)) return "0";
  if (number >= 1_00_00_000) return `${(number / 1_00_00_000).toFixed(number % 1_00_00_000 === 0 ? 0 : 1)}Cr`;
  if (number >= 1_00_000) return `${(number / 1_00_000).toFixed(number % 1_00_000 === 0 ? 0 : 1)}L`;
  if (number >= 1_000) return `${(number / 1_000).toFixed(number >= 10_000 || number % 1_000 === 0 ? 0 : 1)}K`;
  return String(Math.round(number));
}

export function fullCount(value: number | string | bigint): string {
  return Number(value).toLocaleString("en-IN");
}
