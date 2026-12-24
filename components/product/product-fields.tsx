"use client";

import { CATEGORY_CODES, CURRENCIES, type Category, type Currency } from "@/lib/shared/constants";
import { Field, FieldError } from "@/components/ui/field";
import { useT } from "@/components/ui/i18n";
import { swatchFor } from "./parse";
import { SizeEditor } from "./size-editor";
import type { ProductDraft } from "./use-product-draft";

export function ProductFields({
  draft,
  currency,
  savedStock,
}: {
  draft: ProductDraft;
  currency: Currency;
  savedStock?: ReadonlyMap<string, number>;
}) {
  const t = useT();
  const { values, set } = draft;
  const errors = draft.error?.fields;
  const swatch = swatchFor(values.color);
  return (
    <div className="flex flex-col gap-4">
      <Field id="product-name" label={t.product.name} error={errors?.name}>
        {(control) => (
          <input
            {...control}
            className="input"
            maxLength={80}
            autoComplete="off"
            value={values.name}
            onChange={(event) => set("name", event.target.value)}
          />
        )}
      </Field>
      <div className="grid grid-cols-2 gap-2.5">
        <Field id="product-category" label={t.product.category} error={errors?.category}>
          {(control) => (
            <select
              {...control}
              className="input px-2"
              value={values.category}
              onChange={(event) => set("category", event.target.value as Category | "")}
            >
              <option value="">{t.product.pickOne}</option>
              {CATEGORY_CODES.map((code) => (
                <option key={code} value={code}>
                  {t.categories[code]}
                </option>
              ))}
            </select>
          )}
        </Field>
        <Field id="product-color" label={t.product.color} error={errors?.color}>
          {(control) => (
            <div className="relative">
              {swatch ? (
                <span
                  aria-hidden="true"
                  className="absolute top-1/2 left-3 size-6 -translate-y-1/2 border-2 border-ink"
                  style={{ background: swatch }}
                />
              ) : null}
              <input
                {...control}
                className={`input ${swatch ? "pl-11" : ""}`}
                list="color-names"
                maxLength={30}
                autoComplete="off"
                value={values.color}
                onChange={(event) => set("color", event.target.value)}
              />
              <datalist id="color-names">
                {Object.values(t.colors).map((name) => (
                  <option key={name} value={name} />
                ))}
              </datalist>
            </div>
          )}
        </Field>
      </div>
      <div>
        <div className="cut flex items-center justify-between gap-3 px-4 py-3">
          <label htmlFor="product-price" className="sign text-[1.4375rem]">
            {t.product.price}
          </label>
          <span className="sign flex items-center gap-2 text-[1.4375rem]">
            <span aria-hidden="true">{CURRENCIES[currency].symbol}</span>
            <input
              id="product-price"
              aria-invalid={errors?.price ? true : undefined}
              aria-describedby={errors?.price ? "product-price-error" : undefined}
              className="input sign h-16 w-40 px-2.5 text-right text-[2.375rem]"
              inputMode="decimal"
              autoComplete="off"
              maxLength={13}
              value={values.price}
              onChange={(event) => set("price", event.target.value)}
            />
          </span>
        </div>
        <FieldError id="product-price-error" message={errors?.price} />
      </div>
      <SizeEditor
        rows={values.sizes}
        category={values.category}
        onChange={draft.setSizes}
        errors={errors}
        savedStock={savedStock}
      />
    </div>
  );
}
