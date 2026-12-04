import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";
import { formatINR } from "@clipx/utilities/money";

export function cn(...inputs: ClassValue[]): string {
  return twMerge(clsx(inputs));
}

/** Format paise as full Indian currency. Display only. */
export function rupees(minor: string | bigint): string {
  try {
    return formatINR(typeof minor === "bigint" ? minor : BigInt(minor));
  } catch {
    return "₹0.00";
  }
}

/** Compact Indian display for budgets: ₹1.5L, ₹2.4Cr. Display only. */
export function rupeesCompact(minor: string | bigint): string {
  try {
    const value = Number(BigInt(minor)) / 100;
    if (value >= 1_00_00_000) return `₹${(value / 1_00_00_000).toFixed(value % 1_00_00_000 === 0 ? 0 : 1)}Cr`;
    if (value >= 1_00_000) return `₹${(value / 1_00_000).toFixed(value % 1_00_000 === 0 ? 0 : 1)}L`;
    if (value >= 1_000) return `₹${(value / 1_000).toFixed(value % 1_000 === 0 ? 0 : 1)}K`;
    return `₹${value.toFixed(0)}`;
  } catch {
    return "₹0";
  }
}

export function formatDate(value: string | Date | null | undefined): string {
  if (!value) return "—";
  const date = typeof value === "string" ? new Date(value) : value;
  if (Number.isNaN(date.getTime())) return "—";
  return new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", year: "numeric" }).format(date);
}

export function formatShortDate(value: string | Date | null | undefined): string {
  if (!value) return "—";
  const date = typeof value === "string" ? new Date(value) : value;
  if (Number.isNaN(date.getTime())) return "—";
  return new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short" }).format(date);
}

export function daysLeft(value: string | null | undefined): string {
  if (!value) return "Open";
  const end = new Date(value).getTime();
  const days = Math.ceil((end - Date.now()) / 86_400_000);
  if (days < 0) return "Ended";
  if (days === 0) return "Ends today";
  if (days === 1) return "1 day left";
  return `${days} days left`;
}

export function humanize(value: string): string {
  return value
    .toLowerCase()
    .split("_")
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");
}

export function initials(name: string): string {
  return name
    .split(" ")
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part.charAt(0).toUpperCase())
    .join("");
}

export function getCookie(name: string): string | null {
  if (typeof document === "undefined") return null;
  const match = document.cookie.match(new RegExp(`(?:^|; )${name.replace(/([.*+?^${}()|[\]\\])/g, "\\$1")}=([^;]*)`));
  return match?.[1] ? decodeURIComponent(match[1]) : null;
}
