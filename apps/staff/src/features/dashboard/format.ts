import { formatPercent, type IsoDate } from "@mtb/domain";
import type { CSSProperties } from "react";

/** A percentage, or "—" when there is no value (nothing marked yet). */
export function percentOrDash(v: number | null | undefined, fractionDigits = 1): string {
  return v === null || v === undefined ? "—" : formatPercent(v, fractionDigits);
}

/** Days from today (the server's day, DashboardSummary.today), in words: "Today", "Tomorrow", "In 3 days". */
export function fromToday(d: IsoDate, today: IsoDate): string {
  const days = Math.round((Date.parse(`${d}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / 86_400_000);
  if (days === 0) return "Today";
  if (days === 1) return "Tomorrow";
  if (days === -1) return "Yesterday";
  if (days < 0) return `${-days} days ago`;
  return `In ${days} days`;
}

/** "Good morning" by the time of day in Pakistan. */
export function greeting(now = new Date()): string {
  const hour = Number(new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Karachi", hour: "2-digit", hour12: false }).format(now));
  return hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening";
}

/** "Mrs Sadia Rehman" → "Sadia". */
export function firstName(name: string): string {
  return name.replace(/^(Mr|Mrs|Ms|Miss|Dr)\.?\s+/i, "").split(/\s+/)[0] ?? name;
}

/** Stagger index for .mtb-rise / .mtb-slide-in. */
export const stagger = (i: number) => ({ "--i": i }) as CSSProperties;
