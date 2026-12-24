"use client";

import { errorText } from "@/lib/shared/i18n";
import { useT } from "@/components/ui/i18n";
import type { useStock } from "./use-stock";

/** The live region stays mounted: only its content changes, so every sale is announced. */
export function StockToast({ stock, displayed }: { stock: ReturnType<typeof useStock>; displayed: number }) {
  const t = useT();
  const { last, problem } = stock;
  const text = problem
    ? problem.error.code === "OUT_OF_STOCK"
      ? t.stock.noUnits(problem.size, problem.name)
      : `${errorText(t, problem.error)} ${t.stock.unchanged(problem.size)}`
    : last
      ? t.stock.sold(last.count, last.size, last.name)
      : "";
  return (
    <div className="flex items-stretch bg-coal text-chalk [--ring:var(--color-lemon)]">
      <p role="status" className={`min-w-0 flex-1 leading-tight font-bold ${text ? "px-4 py-3" : ""}`}>
        {text}
      </p>
      {last && !problem ? (
        <button type="button" className="btn-text px-4 text-lemon" onClick={() => stock.undo(displayed)}>
          {t.stock.undo}
        </button>
      ) : null}
    </div>
  );
}
