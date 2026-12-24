"use client";

import Link from "next/link";
import { ONE_SIZE } from "@/lib/shared/constants";
import type { Product, Variant } from "@/lib/shared/types";
import { useT } from "@/components/ui/i18n";

const MAX_TABS = 4;

/** One label per size on the edge of the photo. A tap sells one unit. */
export function SizeTabs({
  product,
  name,
  quantityOf,
  onSell,
}: {
  product: Product;
  name: string;
  quantityOf: (variant: Variant) => number;
  onSell: (variant: Variant) => void;
}) {
  const t = useT();
  const crowded = product.variants.length > MAX_TABS;
  const visible = crowded ? product.variants.slice(0, MAX_TABS - 1) : product.variants;
  const box = "relative flex h-[3.0625rem] w-full flex-col items-center justify-center border-2 leading-none";
  return (
    <ul aria-label={t.inventory.sizesOf(name)} className="flex w-[3.375rem] shrink-0 flex-col gap-1">
      {visible.map((variant) => {
        const quantity = quantityOf(variant);
        const empty = quantity === 0;
        const label = variant.size === ONE_SIZE ? t.inventory.one : variant.size;
        return (
          <li key={variant.id}>
            {/* aria-disabled, not disabled: the button keeps focus when the last unit is sold. */}
            <button
              type="button"
              aria-disabled={empty}
              onClick={() => {
                if (!empty) onSell(variant);
              }}
              className={`${box} ${
                empty
                  ? "border-dashed border-soft text-soft"
                  : quantity === 1
                    ? "border-ink bg-orange text-coal active:bg-lemon"
                    : "border-ink bg-paper active:bg-lemon active:text-coal"
              }`}
            >
              {/* The name is built around what is on screen, so asking for "M 3" by voice finds the button. */}
              <span className="sr-only">{empty ? t.inventory.tabEmpty(name) : t.inventory.tabSell(name)} </span>
              <span
                className={`max-w-full truncate font-bold ${label.length > 4 ? "text-xs" : "text-[1.0625rem]"} ${empty ? "line-through" : ""}`}
              >
                {label}
              </span>
              <span className="mt-1 text-[0.9375rem] tabular-nums"> {quantity}</span>
              <span className="sr-only"> {empty ? t.inventory.tabSoldOut : t.inventory.tabInStock}</span>
            </button>
          </li>
        );
      })}
      {crowded ? (
        <li>
          <Link
            href={`/app/products/${product.id}`}
            aria-label={t.inventory.moreSizes(name)}
            className={`${box} border-ink bg-paper font-bold`}
          >
            {t.inventory.more}
          </Link>
        </li>
      ) : null}
    </ul>
  );
}
