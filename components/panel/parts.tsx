"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useContext, useEffect, useRef, useTransition, type CSSProperties, type ReactNode } from "react";
import { ONE_SIZE, type ProductStatus } from "@/lib/shared/constants";
import { errorText, type Dict } from "@/lib/shared/i18n";
import type { AppError } from "@/lib/shared/result";
import type { Variant } from "@/lib/shared/types";
import { useT } from "@/components/ui/i18n";
import { GalleryIcon } from "@/components/ui/icons";
import { ImageSourceContext } from "@/components/ui/product-image";
import { WIDTH } from "./panel-frame";

/** Small real photo next to the name of its garment, so it needs no text of its own. */
export function Thumb({ imageId, className = "h-[3.875rem] w-13" }: { imageId: string | null; className?: string }) {
  const source = useContext(ImageSourceContext);
  if (!imageId) {
    return (
      <span aria-hidden="true" className={`grid shrink-0 place-items-center bg-ground text-soft ${className}`}>
        <GalleryIcon width={24} height={24} />
      </span>
    );
  }
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={source(imageId, 480)}
      alt=""
      width={52}
      height={62}
      loading="lazy"
      decoding="async"
      className={`shrink-0 bg-ground object-cover ${className}`}
    />
  );
}

export function StatusTag({ status }: { status: ProductStatus }) {
  const t = useT();
  const look = {
    draft: "bg-ink text-paper",
    published: "bg-green text-coal",
    hidden: "bg-ground text-ink",
  }[status];
  return <span className={`tag ${look}`}>{t.inventory.statusTag[status]}</span>;
}

/** "Striped shirt, M" */
export const sizeOf = (t: Dict, name: string, size: string) => `${name}, ${size === ONE_SIZE ? t.common.oneSize : size}`;

/** Every size with its stock, only to read. */
export function SizeChips({ variants }: { variants: Pick<Variant, "id" | "size" | "quantity">[] }) {
  const t = useT();
  if (variants.length === 0) return <>{t.inventory.missing}</>;
  return (
    <ul className="flex flex-wrap gap-1">
      {variants.map(({ id, size, quantity }) => (
        <li
          key={id}
          className={`border-2 px-2 text-[0.9375rem] font-bold tabular-nums ${
            quantity === 0
              ? "border-dashed border-soft text-soft line-through"
              : quantity === 1
                ? "border-ink bg-orange text-coal"
                : "border-ink"
          }`}
        >
          {size === ONE_SIZE ? t.common.oneSize : size} {quantity}
        </li>
      ))}
    </ul>
  );
}

/** One big number. The whole card opens the page behind it. */
export function Figure({
  label,
  value,
  note,
  card = "",
  href,
}: {
  label: string;
  value: string;
  note: string;
  card?: string;
  href?: string;
}) {
  const inside = (
    <>
      <span className="block">{label}</span>
      <span className="figure-box my-0.5 block lg:my-1">
        <span className="figure-text sign block truncate py-0.5" style={{ "--n": Math.max(value.length, 4) } as CSSProperties}>
          {value}
        </span>
      </span>
      <span className="block leading-tight">{note}</span>
    </>
  );
  const look = `cut block h-full px-3.5 py-3.5 text-base lg:px-5 lg:py-5 ${card}`;
  return href ? (
    <Link href={href} className={`${look} hover:underline hover:underline-offset-4`}>
      {inside}
    </Link>
  ) : (
    <p className={look}>{inside}</p>
  );
}

/** Title of a page. On phones it can be left to screen readers when the page speaks for itself. */
export function PanelTitle({ children, quiet = false }: { children: ReactNode; quiet?: boolean }) {
  return (
    <h1 tabIndex={-1} data-page-title="" className={`sign outline-none text-3xl lg:text-[2.625rem] ${quiet ? "max-lg:sr-only" : ""}`}>
      {children}
    </h1>
  );
}

const FOCUS_MS = 10_000;

/**
 * For changes that remove the button that had the focus, for example deleting its row. Call the result before
 * the change: when new data arrives and the focus was lost, it goes to the title instead of the top of the page.
 */
export function useFocusAfter(source: unknown) {
  const since = useRef<number | null>(null);
  useEffect(() => {
    if (since.current === null || document.activeElement !== document.body) return;
    if (performance.now() - since.current < FOCUS_MS) document.querySelector<HTMLElement>("[data-page-title]")?.focus();
    since.current = null;
  }, [source]);
  return () => {
    since.current = performance.now();
  };
}

export function PanelLoading({ label }: { label?: string }) {
  const t = useT();
  return (
    <main className={`${WIDTH} flex-1 py-5 lg:py-8`}>
      <p role="status" className="mb-5">
        {label ?? t.inventory.refreshing}
      </p>
      <div aria-hidden="true" className="grid grid-cols-2 gap-3 xl:grid-cols-4 xl:gap-5">
        {Array.from({ length: 4 }, (_, index) => (
          <div key={index} className="h-28 bg-ground lg:h-32" />
        ))}
      </div>
      <div aria-hidden="true" className="mt-8 flex flex-col gap-3">
        {Array.from({ length: 4 }, (_, index) => (
          <div key={index} className="h-16 bg-ground" />
        ))}
      </div>
    </main>
  );
}

export function PanelError({ title, text, error }: { title: string; text: string; error: AppError }) {
  const t = useT();
  const router = useRouter();
  const [pending, start] = useTransition();
  return (
    <main className={`${WIDTH} flex-1 pt-10 text-lg`}>
      <div className="flex max-w-md flex-col gap-4">
        <h1 className="sign text-3xl">{title}</h1>
        <p role="alert">{errorText(t, error)}</p>
        <p>{text}</p>
        <button type="button" className="btn" aria-disabled={pending} onClick={() => start(() => router.refresh())}>
          {pending ? t.inventory.refreshing : t.common.tryAgain}
        </button>
      </div>
    </main>
  );
}

/** A sale paid online. The others are the ones the seller marks. */
export function OnlineTag({ className = "" }: { className?: string }) {
  return <span className={`tag cut cut-green ${className}`}>{useT().pay.online}</span>;
}
