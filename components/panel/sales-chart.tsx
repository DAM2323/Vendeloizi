"use client";

import type { Currency } from "@/lib/shared/constants";
import { formatPrice } from "@/lib/shared/format";
import { shortDate, weekday } from "@/lib/shared/i18n/dates";
import type { Dashboard } from "@/lib/shared/types";
import { useT } from "@/components/ui/i18n";

/** Pieces sold per day. The number is on every bar, and screen readers get the same as a list. */
export function SalesChart({ days, currency }: { days: Dashboard["days"]; currency: Currency }) {
  const t = useT();
  const most = Math.max(...days.map((day) => day.units), 1);
  const label = (date: string, index: number) => (index === days.length - 1 ? t.dates.today : weekday(t, date));
  return (
    <>
      <div aria-hidden="true" className="grid grid-cols-7 gap-1.5 sm:gap-2.5">
        {days.map((day, index) => {
          const today = index === days.length - 1;
          return (
            <div key={day.date} className="min-w-0 text-center">
              <div className="flex h-40 flex-col justify-end border-b-[3px] border-ink">
                <span className="text-[0.9375rem] font-bold tabular-nums">{day.units}</span>
                <span
                  className={today ? "bg-ink" : "bg-tarp"}
                  style={{ height: day.units ? `${(day.units / most) * 82}%` : 0 }}
                />
              </div>
              <span className={`mt-1 block text-sm ${today ? "font-bold" : "text-soft"}`}>{label(day.date, index)}</span>
            </div>
          );
        })}
      </div>
      <ul className="sr-only">
        {days.map((day, index) => (
          <li key={day.date}>
            {t.overview.chartDay(
              `${label(day.date, index)} ${shortDate(t, day.date)}`,
              t.overview.units(day.units),
              formatPrice(day.amount, currency),
            )}
          </li>
        ))}
      </ul>
    </>
  );
}
