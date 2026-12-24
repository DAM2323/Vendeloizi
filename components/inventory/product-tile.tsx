"use client";

import Link from "next/link";
import type { Currency } from "@/lib/shared/constants";
import type { Product, Variant } from "@/lib/shared/types";
import { useT } from "@/components/ui/i18n";
import { Price } from "@/components/ui/price";
import { findImage, ProductImg } from "@/components/ui/product-image";
import { SizeTabs } from "./size-tabs";

function Note({ children, card = "" }: { children: string; card?: string }) {
  return <span className={`cut inline-block px-2.5 pt-0.5 pb-1 font-bold ${card}`}>{children}</span>;
}

export function ProductTile({
  product,
  currency,
  eager,
  quantityOf,
  onSell,
}: {
  product: Product;
  currency: Currency;
  eager: boolean;
  quantityOf: (variant: Variant) => number;
  onSell: (variant: Variant) => void;
}) {
  const t = useT();
  const name = product.name ?? t.common.untitled;
  const draft = product.status === "draft";
  const href = draft ? `/app/products/${product.id}/review` : `/app/products/${product.id}`;
  const photo = findImage(product.images, "original");
  const left = product.variants.reduce((sum, variant) => sum + quantityOf(variant), 0);

  return (
    <article className="flex min-w-0 flex-col">
      <div className="flex gap-1">
        <Link href={href} tabIndex={-1} aria-hidden="true" className="relative block min-w-0 flex-1">
          {photo ? (
            <ProductImg
              image={photo}
              name={name}
              size={480}
              eager={eager}
              className={`h-52 w-full object-cover md:h-64 ${product.status === "hidden" ? "opacity-55" : ""}`}
            />
          ) : (
            <span className="block h-52 bg-ground md:h-64" />
          )}
          {product.price !== null ? (
            <span className="cut absolute bottom-2 -left-1 max-w-[calc(100%+0.5rem)] -rotate-2 px-2.5 pt-2 pb-1.5">
              <Price
                amount={product.price}
                currency={currency}
                className={product.price >= 1000 ? "text-[1.25rem]" : "text-[1.625rem]"}
              />
            </span>
          ) : null}
        </Link>
        {!draft && product.variants.length > 0 ? (
          <SizeTabs product={product} name={name} quantityOf={quantityOf} onSell={onSell} />
        ) : null}
      </div>
      <h2 className="mt-1 leading-tight">
        <Link href={href} className="flex min-h-12 items-center font-bold underline-offset-4 [overflow-wrap:anywhere] hover:underline">
          {name}
        </Link>
      </h2>
      <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-base text-soft">
        {draft ? <Note card="cut-ink">{t.common.draft}</Note> : null}
        {product.status === "hidden" ? <Note card="cut-ink">{t.common.hidden}</Note> : null}
        {draft ? null : left === 0 ? (
          <Note card="cut-orange">{t.common.soldOut}</Note>
        ) : left <= 2 ? (
          <Note card="cut-orange">{t.common.left(left)}</Note>
        ) : (
          <span>{t.common.left(left)}</span>
        )}
        {product.aiPending ? <Note card="cut-pink">{t.inventory.aiWorking}</Note> : null}
      </p>
    </article>
  );
}
