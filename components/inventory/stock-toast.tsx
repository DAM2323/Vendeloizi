"use client";

import { errorText } from "@/lib/shared/i18n";
import type { Variant } from "@/lib/shared/types";
import { useT } from "@/components/ui/i18n";
import type { Stock } from "./use-stock";

/** The live region stays mounted: only its content changes, so every sale is announced. */
export function StockToast({ stock, variants }: { stock: Stock; variants: Pick<Variant, "id" | "quantity">[] }) {
  const t = useT();
  const { notice } = stock;
  let text = "";
  if (notice?.kind === "text") text = notice.text;
  else if (notice?.kind === "sold") text = t.stock.sold(notice.saleIds.length, notice.size, notice.name);
  else if (notice?.kind === "added") text = t.stock.added(notice.units, notice.size, notice.name);
  else if (notice?.kind === "problem") {
    text =
      notice.error.code === "OUT_OF_STOCK"
        ? t.stock.noUnits(notice.size, notice.name)
        : `${errorText(t, notice.error)} ${t.stock.unchanged(notice.size)}`;
  }
  const sold = notice?.kind === "sold" ? variants.find((variant) => variant.id === notice.variantId) : undefined;
  return (
    <div className="flex items-stretch bg-coal text-chalk [--ring:var(--color-lemon)] lg:justify-center">
      <p
        role="status"
        className={`min-w-0 leading-tight font-bold [overflow-wrap:anywhere] max-lg:flex-1 ${text ? "px-4 py-3" : ""}`}
      >
        {text}
      </p>
      {notice?.kind === "sold" ? (
        <button
          type="button"
          className="btn-text px-4 text-lemon"
          onClick={() => stock.undo(sold ? stock.quantityOf(sold.id, sold.quantity) : 0)}
        >
          {t.stock.undo}
        </button>
      ) : null}
    </div>
  );
}
