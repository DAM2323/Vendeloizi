"use client";

import Link from "next/link";
import { useState } from "react";
import type { Currency } from "@/lib/shared/constants";
import { formatPrice } from "@/lib/shared/format";
import type { Product } from "@/lib/shared/types";
import { SizeChips, StatusTag, Thumb } from "@/components/panel/parts";
import { DeleteDialog } from "@/components/product/delete-dialog";
import { useT } from "@/components/ui/i18n";
import { findImage } from "@/components/ui/product-image";
import { RestockDialog, SellDialog } from "./stock-dialogs";
import type { Stock } from "./use-stock";

type Open = { kind: "sell" | "add" | "delete"; id: string };

/** Garments on computers. Selling asks for the size in a dialog, so a stray click never sells. */
export function GarmentTable({
  products,
  currency,
  isDemo,
  stock,
  pending,
  onToggle,
  onDelete,
}: {
  products: Product[];
  currency: Currency;
  isDemo: boolean;
  stock: Stock;
  /** The garment being changed. */
  pending: string | null;
  onToggle: (product: Product) => void;
  onDelete: (product: Product) => Promise<void>;
}) {
  const t = useT();
  const [open, setOpen] = useState<Open | null>(null);
  const live = products.map((product) => ({
    ...product,
    variants: product.variants.map((v) => ({ ...v, quantity: stock.quantityOf(v.id, v.quantity) })),
  }));
  const nameOf = (product: Product) => product.name ?? t.common.untitled;
  const chosen = live.find((product) => product.id === open?.id);
  const close = () => setOpen(null);
  const target = (product: Product, size: { id: string; size: string }) => ({
    variantId: size.id,
    size: size.size,
    name: nameOf(product),
  });

  return (
    <>
      <table className="w-full border-collapse text-left">
        <thead className="text-[0.9375rem] text-soft">
          <tr className="border-b-[3px] border-ink *:pr-3 *:pb-2 2xl:*:pr-4">
            <th scope="col">
              <span className="sr-only">{t.inventory.photo}</span>
            </th>
            <th scope="col">{t.inventory.garment}</th>
            <th scope="col">{t.inventory.price}</th>
            <th scope="col">{t.inventory.sizes}</th>
            <th scope="col">{t.inventory.status}</th>
            <th scope="col">{t.inventory.actions}</th>
          </tr>
        </thead>
        <tbody>
          {live.map((product) => {
            const name = nameOf(product);
            const draft = product.status === "draft";
            const href = `/app/products/${product.id}${draft ? "/review" : ""}`;
            const left = product.variants.reduce((sum, variant) => sum + variant.quantity, 0);
            const forName = <span className="sr-only"> {name}</span>;
            const locked = pending !== null;
            return (
              <tr key={product.id} className="border-b border-soft/45 *:py-2.5 *:pr-3 2xl:*:pr-4">
                <td className="w-17">
                  <Thumb imageId={findImage(product.images, "original")?.id ?? null} />
                </td>
                <th scope="row" className="min-w-32 font-normal">
                  <Link
                    href={href}
                    className="flex min-h-12 flex-col justify-center underline-offset-4 [overflow-wrap:anywhere] hover:underline"
                  >
                    <strong>{name}</strong>
                    <span className="text-base text-soft">
                      {product.category ? t.categories[product.category] : t.inventory.noCategory}
                    </span>
                  </Link>
                </th>
                <td className="whitespace-nowrap">
                  {product.price === null ? (
                    t.inventory.missing
                  ) : (
                    <span className="sign text-xl">{formatPrice(product.price, currency)}</span>
                  )}
                </td>
                <td className="min-w-44">
                  <SizeChips variants={product.variants} />
                </td>
                <td>
                  <span className="flex flex-col items-start gap-1">
                    <StatusTag status={product.status} />
                    {product.aiPending ? <span className="tag bg-pink text-coal">{t.inventory.aiWorking}</span> : null}
                  </span>
                </td>
                <td className="w-px pr-0!">
                  <div className="flex items-center gap-2 whitespace-nowrap 2xl:gap-3">
                    {draft ? (
                      <Link href={href} className="btn min-h-12 px-4 text-lg">
                        {t.inventory.finish}
                        {forName}
                      </Link>
                    ) : (
                      <>
                        <button
                          type="button"
                          className="btn min-h-12 px-4 text-lg"
                          aria-disabled={left === 0}
                          onClick={() => left > 0 && setOpen({ kind: "sell", id: product.id })}
                        >
                          {t.inventory.sell}
                          {forName}
                        </button>
                        <button type="button" className="btn-text" onClick={() => setOpen({ kind: "add", id: product.id })}>
                          {t.common.add}
                          {forName}
                        </button>
                        <Link href={href} className="btn-text">
                          {isDemo ? t.inventory.see : t.inventory.edit}
                          {forName}
                        </Link>
                      </>
                    )}
                    {isDemo || draft ? null : (
                      <button
                        type="button"
                        className="btn-text"
                        aria-disabled={locked}
                        onClick={() => !locked && onToggle(product)}
                      >
                        {product.status === "hidden" ? t.inventory.show : t.inventory.hide}
                        {forName}
                      </button>
                    )}
                    {isDemo && !draft ? null : (
                      <button
                        type="button"
                        className="btn-text text-danger"
                        aria-disabled={locked}
                        onClick={() => !locked && setOpen({ kind: "delete", id: product.id })}
                      >
                        {t.inventory.delete}
                        {forName}
                      </button>
                    )}
                  </div>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>

      {chosen && open?.kind === "sell" ? (
        <SellDialog
          name={nameOf(chosen)}
          sizes={chosen.variants}
          onClose={close}
          onSell={(size) => {
            stock.sell(target(chosen, size), size.quantity);
            close();
          }}
        />
      ) : chosen && open?.kind === "add" ? (
        <RestockDialog
          name={nameOf(chosen)}
          sizes={chosen.variants}
          onClose={close}
          onAdd={(size, units) => {
            stock.restock(target(chosen, size), size.quantity, units);
            close();
          }}
        />
      ) : chosen && open?.kind === "delete" ? (
        <DeleteDialog
          title={chosen.status === "draft" ? t.remove.draftTitle : t.remove.garmentTitle}
          pending={pending === chosen.id}
          onClose={close}
          onDelete={async () => {
            await onDelete(chosen);
            close();
          }}
        >
          {chosen.status === "draft" ? (
            t.remove.draftText
          ) : (
            <>
              <strong className="[overflow-wrap:anywhere]">{nameOf(chosen)}</strong>
              {t.remove.garmentText}
            </>
          )}
        </DeleteDialog>
      ) : null}
    </>
  );
}
