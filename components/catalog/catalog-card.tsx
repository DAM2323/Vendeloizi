"use client";

import { useRef, useState } from "react";
import { ONE_SIZE, type ModelId } from "@/lib/shared/constants";
import { errorText } from "@/lib/shared/i18n";
import type { ProductImage, PublicCatalog, PublicProduct } from "@/lib/shared/types";
import { whatsappUrl } from "@/lib/shared/whatsapp";
import { Dialog } from "@/components/ui/dialog";
import { useT } from "@/components/ui/i18n";
import { ChatIcon } from "@/components/ui/icons";
import { Price } from "@/components/ui/price";
import { findImage, imageLabel, ProductImg } from "@/components/ui/product-image";
import { usePay, type CreateOrder } from "@/components/order/use-pay";
import { viewFor } from "./models";

function Picture({
  image,
  name,
  eager,
  onOpen,
  tagged,
  className,
}: {
  image: ProductImage;
  name: string;
  eager: boolean;
  onOpen: () => void;
  /** A lone photo needs no tag. Beside a generated image, every picture says what it is. */
  tagged: boolean;
  className: string;
}) {
  const t = useT();
  const plain = image.kind === "original";
  return (
    <figure className="relative min-w-0">
      <button type="button" className="block w-full cursor-zoom-in" onClick={onOpen}>
        <ProductImg
          image={image}
          name={name}
          eager={eager}
          className={`w-full ${plain ? "object-cover" : "object-contain"} ${className}`}
        />
        <span className="sr-only">. {t.catalog.larger}</span>
      </button>
      {tagged ? (
        <figcaption
          className={`sign cut pointer-events-none absolute bottom-3 -left-1 max-w-[calc(100%-0.25rem)] px-3 pt-1 pb-1.5 ${
            image.isMock ? "text-base" : "text-lg"
          } ${plain ? "cut-ink rotate-1" : "cut-pink -rotate-2"}`}
        >
          {imageLabel(t, image)}
        </figcaption>
      ) : null}
    </figure>
  );
}

/** One garment. The real photo is always visible; an AI image only appears right beside it. */
export function CatalogCard({
  product,
  store,
  model,
  createOrder,
  eager,
}: {
  product: PublicProduct;
  store: PublicCatalog["store"];
  /** Who the customer wants to see the clothes on. Without a preview on that model, the card shows the real photo. */
  model: ModelId | null;
  /** Only in the store that offers online payment. */
  createOrder: CreateOrder | null;
  eager: boolean;
}) {
  const t = useT();
  const available = product.sizes.filter((size) => size.available);
  const [picked, setSize] = useState<string | null>(available.length === 1 ? available[0].size : null);
  // A size can sell out while this page is open.
  const size = available.some((item) => item.size === picked) ? picked : null;
  const { pay, paying, error, clearError } = usePay(store.slug, product.id, createOrder);
  const [missing, setMissing] = useState(false);
  const [zoom, setZoom] = useState(false);
  const sizes = useRef<HTMLFieldSetElement>(null);
  const original = findImage(product.images, "original");
  const cutout = findImage(product.images, "cutout");
  const onModel = viewFor(product, model);
  // The clean background is the cover when the seller turned it on; the AI preview never is.
  const pair = (onModel ? [original, onModel] : [cutout, original]).filter((image) => image !== undefined);
  const open = () => setZoom(true);
  const orderHref = size
    ? whatsappUrl(
        {
          whatsapp: store.whatsapp,
          storeName: store.name,
          productName: product.name,
          size,
          price: product.price,
          currency: store.currency,
        },
        t,
      )
    : undefined;
  const askSize = () => {
    setMissing(true);
    sizes.current?.querySelector<HTMLInputElement>("input:enabled")?.focus();
  };
  const orderClass = `btn w-full ${createOrder ? "btn-line" : "btn-green"}`;
  const orderLabel = (
    <>
      <ChatIcon />
      {t.catalog.order}
    </>
  );

  return (
    <article className="flex h-full flex-col">
      <div className="relative">
        {onModel && cutout ? (
          <Picture image={cutout} name={product.name} eager={eager} onOpen={open} tagged className="mb-1.5 aspect-[4/3]" />
        ) : null}
        <div className={pair.length > 1 ? "grid grid-cols-2 gap-1.5" : ""}>
          {pair.map((image) => (
            <Picture
              // Not the id: the old preview stays on screen until the one on the new model has loaded.
              key={image === onModel ? "view" : image.kind}
              image={image}
              name={product.name}
              eager={eager}
              onOpen={open}
              tagged={pair.length > 1 || model !== null}
              className={pair.length > 1 ? "aspect-[3/4]" : "aspect-[4/5]"}
            />
          ))}
        </div>
      </div>
      <div className="mt-3 flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="sign text-[1.75rem] [overflow-wrap:anywhere]">{product.name}</h2>
          {product.color ? <p className="mt-0.5">{product.color}</p> : null}
        </div>
        <span className="cut shrink-0 rotate-2 px-4 pt-3 pb-2.5">
          <Price
            amount={product.price}
            currency={store.currency}
            className={product.price >= 1000 ? "text-[1.875rem]" : "text-[2.5rem]"}
          />
        </span>
      </div>
      {onModel ? <p className="mt-2 text-base text-soft">{t.common.fitNote}</p> : null}

      <fieldset ref={sizes} className="mt-3" aria-describedby={missing ? `${product.id}-size-error` : undefined}>
        <legend className="label">{available.length > 0 ? t.catalog.yourSize : t.catalog.sizes}</legend>
        <div className="flex flex-wrap gap-2">
          {product.sizes.map((item) => (
            <label key={item.size} className="relative">
              <input
                type="radio"
                name={`size-${product.id}`}
                value={item.size}
                className="peer absolute inset-0 size-full cursor-pointer opacity-0 disabled:cursor-default"
                disabled={!item.available}
                checked={size === item.size}
                onChange={() => {
                  setSize(item.size);
                  setMissing(false);
                  clearError();
                }}
              />
              <span
                className={`grid min-h-12 min-w-14 place-items-center rounded-control border-2 px-3 text-lg font-bold peer-checked:bg-ink peer-checked:text-paper peer-focus-visible:outline-3 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-ink ${
                  item.available ? "border-ink" : "border-dashed border-soft text-soft line-through"
                }`}
              >
                {item.size === ONE_SIZE ? t.common.oneSize : item.size}
              </span>
              {item.available ? null : <span className="sr-only">, {t.catalog.soldOut}</span>}
            </label>
          ))}
        </div>
        <div role="alert">
          {missing ? (
            <p id={`${product.id}-size-error`} className="mt-1 font-bold text-danger">
              {t.catalog.sizeMissing}
            </p>
          ) : null}
        </div>
      </fieldset>

      <div className="mt-auto pt-4">
        <div role="alert">{error ? <p className="mb-3 font-bold text-danger">{errorText(t, error)}</p> : null}</div>
        {createOrder && available.length > 0 ? (
          <div className="mb-3">
            <button
              type="button"
              className="btn w-full"
              aria-disabled={paying}
              aria-describedby={`${product.id}-test`}
              onClick={() => (size ? pay(size) : askSize())}
            >
              {paying ? t.pay.paying : t.pay.pay}
              <span className="sr-only">: {product.name}</span>
            </button>
            <p id={`${product.id}-test`} className="mt-1.5 text-base font-bold">
              {t.pay.test}
            </p>
          </div>
        ) : null}
        {available.length === 0 ? (
          <p className="sign cut cut-orange grid min-h-[3.75rem] place-items-center text-[1.375rem]">{t.common.soldOut}</p>
        ) : orderHref ? (
          <a href={orderHref} target="_blank" rel="noopener noreferrer" className={orderClass}>
            {orderLabel}
            <span className="sr-only">: {product.name}</span>
          </a>
        ) : (
          <button type="button" className={orderClass} onClick={askSize}>
            {orderLabel}
            <span className="sr-only">: {product.name}</span>
          </button>
        )}
      </div>

      {zoom ? (
        <Dialog title={product.name} onClose={() => setZoom(false)} className="w-[min(100%-1rem,40rem)]">
          <div className="flex flex-col gap-5">
            <button type="button" className="btn btn-line w-full" onClick={() => setZoom(false)}>
              {t.common.close}
            </button>
            {[original, onModel, cutout]
              .filter((image) => image !== undefined)
              .map((image) => (
                <figure key={image.id}>
                  <ProductImg image={image} name={product.name} className="h-auto w-full" />
                  <figcaption className="mt-1 font-bold">{imageLabel(t, image)}</figcaption>
                </figure>
              ))}
          </div>
        </Dialog>
      ) : null}
    </article>
  );
}
