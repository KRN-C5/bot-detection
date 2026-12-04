/** Date and number helpers shared by Analytics and the Wallet payout timeline. Days are IST. */

const IST_OFFSET_MS = 330 * 60_000;

export function todayKey(now = new Date()): string {
  return new Date(now.getTime() + IST_OFFSET_MS).toISOString().slice(0, 10);
}

export function addDays(key: string, days: number): string {
  return new Date(Date.parse(`${key}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);
}

export function isDayKey(value: string | null | undefined): value is string {
  return typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(`${value}T00:00:00Z`));
}

export type RangePreset = "7d" | "30d" | "90d" | "365d" | "all" | "custom";

export const RANGE_PRESETS: Array<{ value: Exclude<RangePreset, "custom">; label: string; days: number | null }> = [
  { value: "7d", label: "7 days", days: 7 },
  { value: "30d", label: "30 days", days: 30 },
  { value: "90d", label: "90 days", days: 90 },
  { value: "365d", label: "12 months", days: 365 },
];

export function presetRange(preset: RangePreset, today = todayKey()): { from: string; to: string } | null {
  const match = RANGE_PRESETS.find((entry) => entry.value === preset);
  if (!match?.days) return null;
  return { from: addDays(today, -(match.days - 1)), to: today };
}

const dayFormat = new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", timeZone: "UTC" });
const longDayFormat = new Intl.DateTimeFormat("en-IN", {
  weekday: "short",
  day: "numeric",
  month: "short",
  year: "numeric",
  timeZone: "UTC",
});

/** "2 Nov" for a YYYY-MM-DD key (the key is already an IST day, so format it as UTC). */
export function formatDayKey(key: string): string {
  return dayFormat.format(new Date(`${key}T00:00:00Z`));
}

export function formatDayKeyLong(key: string): string {
  return longDayFormat.format(new Date(`${key}T00:00:00Z`));
}

const countFormat = new Intl.NumberFormat("en-IN");
const compactFormat = new Intl.NumberFormat("en-IN", { notation: "compact", maximumFractionDigits: 1 });

export function formatCount(value: number): string {
  return countFormat.format(value);
}

export function formatCompact(value: number): string {
  return compactFormat.format(value);
}

export function formatDateTime(value: string): string {
  return new Intl.DateTimeFormat("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
    timeZone: "Asia/Kolkata",
  }).format(new Date(value));
}

/** Where creators go for help. One definition so every entry point opens the same place. */
export const SUPPORT = {
  faqHref: "/pricing#questions",
  contactHref: "/book",
  contactLabel: "Contact the Zesk team",
  faqLabel: "Read common questions",
} as const;

export const PLATFORM_LABELS: Record<string, string> = {
  YOUTUBE: "YouTube",
  INSTAGRAM: "Instagram",
  TIKTOK: "TikTok",
  X: "X",
  FACEBOOK: "Facebook",
};

export function platformLabel(platform: string): string {
  return PLATFORM_LABELS[platform] ?? platform;
}
