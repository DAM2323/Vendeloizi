"use client";

import { useState } from "react";
import { LETTER_SIZES, MAX_QUANTITY, NUMBER_SIZES, ONE_SIZE, type Category } from "@/lib/shared/constants";
import { MESSAGES } from "@/lib/shared/messages";
import { sizeSchema } from "@/lib/shared/schemas";
import { MinusIcon, PlusIcon } from "@/components/ui/icons";
import { FieldError } from "@/components/ui/field";
import { useT } from "@/components/ui/i18n";
import type { SizeRow } from "./use-product-draft";

const GROUPS: Record<"letters" | "numbers" | "one", readonly string[]> = {
  letters: LETTER_SIZES,
  numbers: NUMBER_SIZES,
  one: [ONE_SIZE],
};
type Group = keyof typeof GROUPS;

function groupFor(category: Category | "", rows: SizeRow[]): Group {
  for (const key of Object.keys(GROUPS) as Group[]) {
    if (rows.some((row) => GROUPS[key].includes(row.size))) return key;
  }
  if (category === "pants" || category === "jeans" || category === "shorts") return "numbers";
  return category === "accessory" ? "one" : "letters";
}

/**
 * {t.product.sizes}. `savedStock` lists sizes that already have stock on the server: their quantity is
 * changed in the stock section, so here they can only be kept or removed.
 */
export function SizeEditor({
  rows,
  category,
  onChange,
  errors,
  savedStock,
}: {
  rows: SizeRow[];
  category: Category | "";
  onChange: (rows: SizeRow[]) => void;
  errors: Record<string, string> | undefined;
  savedStock?: ReadonlyMap<string, number>;
}) {
  const t = useT();
  const [picked, setPicked] = useState<Group | null>(null);
  const [custom, setCustom] = useState("");
  const [customError, setCustomError] = useState<string>();
  const group = picked ?? groupFor(category, rows);
  const has = (size: string) => rows.some((row) => row.size === size);
  const add = (size: string) => onChange([...rows, { size, quantity: "1" }]);
  const remove = (size: string) => onChange(rows.filter((row) => row.size !== size));
  const setQuantity = (size: string, quantity: string) =>
    onChange(rows.map((row) => (row.size === size ? { ...row, quantity } : row)));

  function addCustom() {
    const parsed = sizeSchema.safeParse(custom);
    if (!parsed.success) return setCustomError(parsed.error.issues[0].message);
    if (has(parsed.data)) return setCustomError(MESSAGES.sizeListed);
    setCustomError(undefined);
    setCustom("");
    add(parsed.data);
  }

  const listError = errors?.variants;
  return (
    <fieldset aria-describedby={listError ? "sizes-error" : undefined}>
      <legend className="label">{t.product.sizes}</legend>
      <div className="flex gap-4" role="group" aria-label={t.product.sizeKind}>
        {(Object.keys(GROUPS) as Group[]).map((key) => (
          <button
            key={key}
            type="button"
            aria-pressed={group === key}
            className={`min-h-12 min-w-12 border-b-4 font-bold ${group === key ? "border-tarp" : "border-transparent text-soft"}`}
            onClick={() => {
              setPicked(key);
              // Only one choice in this group, so picking the group picks the size.
              if (key === "one" && rows.length === 0) add(ONE_SIZE);
            }}
          >
            {t.product.sizeKinds[key]}
          </button>
        ))}
      </div>
      <div className="mt-2 flex flex-wrap gap-1.5">
        {GROUPS[group].map((size, index) => (
          <button
            key={size}
            type="button"
            aria-pressed={has(size)}
            aria-invalid={index === 0 && listError ? true : undefined}
            aria-describedby={index === 0 && listError ? "sizes-error" : undefined}
            className={`min-h-12 min-w-12 rounded-control border-2 px-1.5 font-bold ${
              has(size) ? "border-ink bg-ink text-paper" : listError ? "border-danger" : "border-ink"
            }`}
            onClick={() => (has(size) ? remove(size) : add(size))}
          >
            {size === ONE_SIZE ? t.common.oneSize : size}
          </button>
        ))}
      </div>
      <FieldError id="sizes-error" message={listError} />

      {rows.length > 0 ? (
        <ul className="mt-4 border-b-2 border-ink">
          {rows.map((row, index) => {
            const saved = savedStock?.get(row.size);
            const error = errors?.[`variants.${index}.quantity`] ?? errors?.[`variants.${index}.size`];
            const quantity = Number(row.quantity || 0);
            return (
              <li key={row.size} className="border-t-2 border-ink py-1">
                <div className="flex min-h-14 items-center justify-between gap-2">
                  <span className="sign min-w-0 text-2xl [overflow-wrap:anywhere]">
                    {row.size === ONE_SIZE ? t.common.oneSize : row.size}
                  </span>
                  {saved !== undefined ? (
                    <span className="flex items-center gap-3">
                      <span className="text-soft">{t.product.inStock(saved)}</span>
                      <button type="button" className="btn-text" onClick={() => remove(row.size)}>
                        <span aria-hidden="true">{t.product.remove}</span>
                        <span className="sr-only">{t.product.removeSize(row.size)}</span>
                      </button>
                    </span>
                  ) : (
                    <span className="flex items-center">
                      <button
                        type="button"
                        className="grid size-13 place-items-center"
                        aria-label={quantity <= 1 ? t.product.removeSize(row.size) : t.product.less(row.size)}
                        onClick={() =>
                          quantity <= 1 ? remove(row.size) : setQuantity(row.size, String(quantity - 1))
                        }
                      >
                        <MinusIcon width={24} height={24} />
                      </button>
                      <input
                        aria-label={t.product.pieces(row.size)}
                        aria-invalid={error ? true : undefined}
                        aria-describedby={error ? `size-${index}-error` : undefined}
                        className="input w-16 px-1 text-center text-xl font-bold"
                        inputMode="numeric"
                        maxLength={4}
                        value={row.quantity}
                        onFocus={(event) => event.target.select()}
                        onChange={(event) => setQuantity(row.size, event.target.value.replace(/\D/g, ""))}
                      />
                      <button
                        type="button"
                        className="grid size-13 place-items-center"
                        aria-label={t.product.more(row.size)}
                        onClick={() => setQuantity(row.size, String(Math.min(MAX_QUANTITY, quantity + 1)))}
                      >
                        <PlusIcon width={24} height={24} />
                      </button>
                    </span>
                  )}
                </div>
                <FieldError id={`size-${index}-error`} message={error} />
              </li>
            );
          })}
        </ul>
      ) : null}

      <details className="mt-1">
        <summary className="flex min-h-12 items-center font-bold underline underline-offset-4">
          {t.product.otherSize}
        </summary>
        <div className="flex gap-2 pt-1">
          <input
            aria-label={t.product.otherSize}
            aria-invalid={customError ? true : undefined}
            aria-describedby={customError ? "custom-size-error" : undefined}
            className="input"
            placeholder={t.product.otherSizeExample}
            maxLength={12}
            value={custom}
            onChange={(event) => setCustom(event.target.value)}
            onKeyDown={(event) => {
              if (event.key !== "Enter") return;
              event.preventDefault();
              addCustom();
            }}
          />
          <button type="button" className="btn btn-line min-h-[3.25rem]" onClick={addCustom}>
            {t.common.add}
          </button>
        </div>
        <FieldError id="custom-size-error" message={customError} />
      </details>
    </fieldset>
  );
}
