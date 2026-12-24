"use client";

import { useState } from "react";
import type { Category } from "@/lib/shared/constants";
import { compareSizes } from "@/lib/shared/format";
import type { AppError, Result } from "@/lib/shared/result";
import {
  completeProductSchema,
  saveProductSchema,
  type ProductSuggestion,
  type SaveProductInput,
} from "@/lib/shared/schemas";
import type { Product } from "@/lib/shared/types";
import { check } from "@/components/ui/client";
import { parsePrice } from "./parse";

export type SizeRow = { size: string; quantity: string };
type Values = {
  name: string;
  category: Category | "";
  color: string;
  price: string;
  sizes: SizeRow[];
  showCutout: boolean;
  showOnModel: boolean;
};

/**
 * Form values for a garment. Only what the seller touched is stored; the rest is read from the saved
 * garment and then from the AI suggestion. So a late suggestion fills empty, untouched fields and nothing else.
 */
export function useProductDraft(product: Product, suggestion: ProductSuggestion | null) {
  const [edits, setEdits] = useState<Partial<Values>>({});
  const [error, setError] = useState<AppError | null>(null);

  const values: Values = {
    name: edits.name ?? product.name ?? suggestion?.name ?? "",
    category: edits.category ?? product.category ?? suggestion?.category ?? "",
    color: edits.color ?? product.color ?? suggestion?.color ?? "",
    price: edits.price ?? (product.price === null ? "" : product.price.toFixed(Number.isInteger(product.price) ? 0 : 2)),
    sizes: edits.sizes ?? product.variants.map((v) => ({ size: v.size, quantity: String(v.quantity) })),
    showCutout: edits.showCutout ?? product.showCutout,
    showOnModel: edits.showOnModel ?? product.showOnModel,
  };

  function set<K extends keyof Values>(key: K, value: Values[K]) {
    setEdits((previous) => ({ ...previous, [key]: value }));
  }

  return {
    values,
    set,
    error,
    setError,
    dirty: Object.keys(edits).length > 0,
    reset: () => setEdits({}),
    setSizes: (sizes: SizeRow[]) => set("sizes", [...sizes].sort((a, b) => compareSizes(a.size, b.size))),
    validate(complete: boolean): Result<SaveProductInput> {
      const input = {
        productId: product.id,
        name: values.name.trim() || null,
        category: values.category || null,
        color: values.color.trim() || null,
        price: values.price.trim() ? parsePrice(values.price) : null,
        showCutout: values.showCutout,
        showOnModel: values.showOnModel,
        variants: values.sizes.map(({ size, quantity }) => ({ size, quantity: Number(quantity || 0) })),
      };
      return check(complete ? completeProductSchema : saveProductSchema, input);
    },
  };
}
export type ProductDraft = ReturnType<typeof useProductDraft>;
