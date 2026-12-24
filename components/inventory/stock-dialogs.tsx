"use client";

import { useState } from "react";
import { MAX_QUANTITY, ONE_SIZE } from "@/lib/shared/constants";
import { MESSAGES } from "@/lib/shared/messages";
import type { Variant } from "@/lib/shared/types";
import { Dialog } from "@/components/ui/dialog";
import { Field } from "@/components/ui/field";
import { useT } from "@/components/ui/i18n";

type Size = Pick<Variant, "id" | "size" | "quantity">;

/** One button per size. Opening it first makes a sale by accident unlikely. */
export function SellDialog({
  name,
  sizes,
  onClose,
  onSell,
}: {
  name: string;
  sizes: Size[];
  onClose: () => void;
  onSell: (size: Size) => void;
}) {
  const t = useT();
  return (
    <Dialog title={t.sell.title} onClose={onClose}>
      <p className="[overflow-wrap:anywhere]">
        <strong>{name}</strong>. {t.sell.text}
      </p>
      <ul className="mt-4 grid grid-cols-[repeat(auto-fill,minmax(6.5rem,1fr))] gap-2">
        {sizes.map((size) => {
          const empty = size.quantity === 0;
          return (
            <li key={size.id}>
              <button
                type="button"
                aria-disabled={empty}
                onClick={() => !empty && onSell(size)}
                className={`flex min-h-16 w-full flex-col items-center justify-center border-2 px-2 py-1.5 leading-tight ${
                  empty ? "border-dashed border-soft text-soft" : "border-ink hover:bg-lemon hover:text-coal"
                }`}
              >
                <span className={`sign text-xl [overflow-wrap:anywhere] ${empty ? "line-through" : ""}`}>
                  {size.size === ONE_SIZE ? t.common.oneSize : size.size}{" "}
                </span>
                <span>{empty ? t.common.soldOut : t.common.left(size.quantity)}</span>
              </button>
            </li>
          );
        })}
      </ul>
      <button type="button" className="btn btn-line mt-4 w-full" onClick={onClose}>
        {t.common.cancel}
      </button>
    </Dialog>
  );
}

/** With several sizes, it starts on the one with fewest units. */
export function RestockDialog({
  name,
  sizes,
  onClose,
  onAdd,
}: {
  name: string;
  sizes: Size[];
  onClose: () => void;
  onAdd: (size: Size, units: number) => void;
}) {
  const t = useT();
  const open = sizes.filter((size) => size.quantity < MAX_QUANTITY);
  const [chosen, setChosen] = useState(() => [...open].sort((a, b) => a.quantity - b.quantity)[0]?.id);
  const [text, setText] = useState("1");
  const [error, setError] = useState<string>();
  const only = sizes.length === 1 ? sizes[0] : null;
  return (
    <Dialog title={only ? t.detail.restockTitle(only.size) : t.sell.addTitle} onClose={onClose}>
      <form
        noValidate
        className="flex flex-col gap-4"
        onSubmit={(event) => {
          event.preventDefault();
          const units = Number(text);
          const size = open.find((item) => item.id === chosen);
          if (!size || !Number.isInteger(units) || units < 1 || units > 999) return setError(MESSAGES.units);
          onAdd(size, units);
        }}
      >
        <p className="font-bold [overflow-wrap:anywhere]">{name}</p>
        {only ? null : (
          <fieldset>
            <legend className="label">{t.sell.size}</legend>
            <div className="flex flex-wrap gap-2">
              {open.map((size) => (
                <label
                  key={size.id}
                  className="flex min-h-12 min-w-12 cursor-pointer items-center justify-center border-2 border-ink px-3 font-bold has-checked:bg-ink has-checked:text-paper has-focus-visible:outline-3 has-focus-visible:outline-offset-2 has-focus-visible:outline-ink"
                >
                  <input
                    type="radio"
                    name="restock-size"
                    className="sr-only"
                    checked={chosen === size.id}
                    onChange={() => setChosen(size.id)}
                  />
                  {size.size === ONE_SIZE ? t.common.oneSize : size.size}
                </label>
              ))}
            </div>
          </fieldset>
        )}
        <Field id="restock-units" label={t.detail.restockUnits} error={error}>
          {(control) => (
            <input
              {...control}
              autoFocus
              className="input text-2xl font-bold"
              inputMode="numeric"
              maxLength={3}
              value={text}
              onFocus={(event) => event.target.select()}
              onChange={(event) => setText(event.target.value.replace(/\D/g, ""))}
            />
          )}
        </Field>
        <div className="grid grid-cols-2 gap-2">
          <button type="button" className="btn btn-line" onClick={onClose}>
            {t.common.cancel}
          </button>
          <button type="submit" className="btn">
            {t.common.add}
          </button>
        </div>
      </form>
    </Dialog>
  );
}
