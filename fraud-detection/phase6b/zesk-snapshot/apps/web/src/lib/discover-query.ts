/**
 * The one shared search, filter and sort state for Discover. It lives in the URL
 * so See all, refresh and Back all land on the same results.
 */
export const FILTER_KEYS = [
  "search",
  "specialty",
  "category",
  "platform",
  "rewardModel",
  "closingWithinDays",
  "minRateMinor",
  "minimumViewsAtMost",
  "sort",
] as const;

export type FilterKey = (typeof FILTER_KEYS)[number];

export const PLATFORMS = [
  ["YOUTUBE", "YouTube"],
  ["INSTAGRAM", "Instagram"],
  ["TIKTOK", "TikTok"],
  ["X", "X"],
  ["FACEBOOK", "Facebook"],
] as const;

export const SORTS = [
  ["", "Recommended"],
  ["newest", "Newest"],
  ["rate", "Highest rate per 1K views"],
  ["ending", "Closing soonest"],
  ["beginner", "Lowest qualifying views"],
  ["budget", "Biggest budget"],
] as const;

export const CLOSING = [
  ["3", "Within 3 days"],
  ["7", "Within a week"],
  ["14", "Within 2 weeks"],
] as const;

/** Rates are stored in paise per 1,000 views. */
export const MIN_RATES = [
  ["5000", "₹50 or more"],
  ["10000", "₹100 or more"],
  ["15000", "₹150 or more"],
] as const;

export const MAX_MIN_VIEWS = [
  ["500", "500 views or fewer"],
  ["1000", "1,000 views or fewer"],
  ["2500", "2,500 views or fewer"],
] as const;

function labelFrom(list: ReadonlyArray<readonly [string, string]>, value: string): string {
  return list.find(([key]) => key === value)?.[1] ?? value;
}

export function filterLabel(key: FilterKey, value: string): string {
  switch (key) {
    case "search":
      return `“${value}”`;
    case "specialty":
    case "category":
      return value;
    case "platform":
      return labelFrom(PLATFORMS, value);
    case "rewardModel":
      return value === "CPM" ? "Per 1,000 views" : value.charAt(0) + value.slice(1).toLowerCase().replaceAll("_", " ");
    case "closingWithinDays":
      return `Closes ${labelFrom(CLOSING, value).toLowerCase()}`;
    case "minRateMinor":
      return `Rate ${labelFrom(MIN_RATES, value)}`;
    case "minimumViewsAtMost":
      return `Qualifies at ${labelFrom(MAX_MIN_VIEWS, value)}`;
    case "sort":
      return `Sorted: ${labelFrom(SORTS, value)}`;
  }
}

/** Suggestions apply real filters, never a free-text guess. */
export function suggestions(specialties: string[]): Array<{ label: string; params: Record<string, string> }> {
  const list: Array<{ label: string; params: Record<string, string> }> = [];
  const gaming = specialties.find((name) => name.toLowerCase() === "gaming");
  if (gaming) list.push({ label: "Gaming campaigns", params: { specialty: gaming } });
  list.push({ label: "Highest rate per 1K views", params: { sort: "rate" } });
  list.push({ label: "Closing soon", params: { sort: "ending", closingWithinDays: "7" } });
  list.push({ label: "Easy to qualify", params: { sort: "beginner", minimumViewsAtMost: "1000" } });
  return list;
}

export function toQuery(raw: Record<string, string | string[] | undefined>): URLSearchParams {
  const query = new URLSearchParams();
  for (const key of FILTER_KEYS) {
    const value = raw[key];
    if (typeof value === "string" && value.trim()) query.set(key, value.trim());
  }
  return query;
}

export function catalogHref(params: URLSearchParams | Record<string, string>): string {
  const next = params instanceof URLSearchParams ? params : new URLSearchParams(params);
  const text = next.toString();
  return `/discover${text ? `?${text}` : ""}#catalog`;
}
