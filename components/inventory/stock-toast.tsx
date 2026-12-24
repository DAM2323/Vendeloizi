"use client";

import type { useStock } from "./use-stock";

/** The live region stays mounted: only its content changes, so every sale is announced. */
export function StockToast({ stock, displayed }: { stock: ReturnType<typeof useStock>; displayed: number }) {
  const { last, problem } = stock;
  return (
    <div className="flex items-stretch bg-ink text-paper [--ring:var(--color-lemon)]">
      <p role="status" className={`min-w-0 flex-1 leading-tight font-bold ${last || problem ? "px-4 py-3" : ""}`}>
        {problem ?? (last ? `Sold ${last.count}, size ${last.size}: ${last.name}` : "")}
      </p>
      {last && !problem ? (
        <button type="button" className="btn-text px-4 text-lemon" onClick={() => stock.undo(displayed)}>
          Undo
        </button>
      ) : null}
    </div>
  );
}
