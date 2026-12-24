// lib/shared/i18n/dates.ts
import type { Dict } from "./index";

const ZONE = "America/Lima";
const DAY_MS = 86_400_000;

// Node and each browser abbreviate names and "p. m." in different ways, and the first HTML must match what the
// browser makes. So Intl only gives numbers, and the words come from the dictionary.

/** The calendar day in Lima as YYYY-MM-DD. */
export function limaDay(date: Date): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: ZONE, year: "numeric", month: "2-digit", day: "2-digit" }).format(date);
}

/** "Mon" or "Lun". */
export function weekday(t: Dict, day: string): string {
  return t.dates.days.split(" ")[new Date(`${day}T12:00:00Z`).getUTCDay()];
}

/** "Dec 20" or "20 dic". */
export function shortDate(t: Dict, day: string): string {
  const [, month, number] = day.split("-").map(Number);
  return t.dates.date(t.dates.months.split(" ")[month - 1], number);
}

/** "Today, 4:12 PM", "Yesterday, 4:12 PM" or "Dec 20, 4:12 PM". `today` is a day in Lima. */
export function saleTime(t: Dict, iso: string, today: string): string {
  const date = new Date(iso);
  const day = limaDay(date);
  const [hour, minute] = new Intl.DateTimeFormat("en-GB", { timeZone: ZONE, hour: "2-digit", minute: "2-digit" })
    .format(date)
    .split(":");
  const time = `${Number(hour) % 12 || 12}:${minute} ${Number(hour) < 12 ? t.dates.am : t.dates.pm}`;
  const yesterday = new Date(Date.parse(`${today}T12:00:00Z`) - DAY_MS).toISOString().slice(0, 10);
  return `${day === today ? t.dates.today : day === yesterday ? t.dates.yesterday : shortDate(t, day)}, ${time}`;
}
