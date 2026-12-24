"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition, type ReactNode } from "react";
import { CATEGORY_CODES, PRODUCT_STATUSES } from "@/lib/shared/constants";
import { errorText } from "@/lib/shared/i18n";
import type { AppError, Result } from "@/lib/shared/result";
import type { InventoryFilter } from "@/lib/shared/schemas";
import type { Product, Store } from "@/lib/shared/types";
import { DemoNotice } from "@/components/store/demo-notice";
import { useT } from "@/components/ui/i18n";
import { CameraIcon, SettingsIcon } from "@/components/ui/icons";
import { run } from "@/components/ui/client";
import { ProductTile } from "./product-tile";
import { StockToast } from "./stock-toast";
import { useStock, type AdjustStock } from "./use-stock";

export function InventoryFrame({ storeName, slug, children }: { storeName: string; slug?: string; children: ReactNode }) {
  const t = useT();
  return (
    <div className="flex min-h-dvh flex-col">
      <header className="on-blue">
        <div className="mx-auto flex min-h-14 max-w-6xl items-center justify-between gap-3 px-4 py-1">
          <h1 className="sign min-w-0 truncate py-1 text-[1.4375rem]">{storeName}</h1>
          {slug ? (
            <div className="flex shrink-0 items-center gap-1">
              <Link href={`/s/${slug}`} className="btn-text">
                {t.inventory.viewStore}
              </Link>
              <Link href="/app/settings" aria-label={t.titles.settings} className="-mr-2.5 grid size-12 place-items-center">
                <SettingsIcon />
              </Link>
            </div>
          ) : null}
        </div>
      </header>
      {children}
    </div>
  );
}

function SnapButton() {
  const t = useT();
  return (
    <Link href="/app/new" className="btn w-full min-h-[4.75rem] text-[1.625rem]">
      <CameraIcon width={40} height={40} />
      {t.inventory.snap}
    </Link>
  );
}

function Filters({ filter, onPending }: { filter: InventoryFilter; onPending: (pending: boolean) => void }) {
  const t = useT();
  const router = useRouter();
  const pathname = usePathname();
  const [pending, start] = useTransition();
  const [text, setText] = useState(filter.q ?? "");
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);

  useEffect(() => onPending(pending), [pending, onPending]);
  useEffect(() => () => clearTimeout(timer.current), []);

  function apply(change: Partial<Record<"q" | "category" | "status", string>>) {
    clearTimeout(timer.current);
    const next = { q: text.trim(), category: filter.category, status: filter.status, ...change };
    const params = new URLSearchParams();
    for (const [key, value] of Object.entries(next)) if (value) params.set(key, value);
    const query = params.toString();
    start(() => router.replace(query ? `${pathname}?${query}` : pathname, { scroll: false }));
  }

  return (
    <form
      role="search"
      className="on-blue"
      onSubmit={(event) => {
        event.preventDefault();
        apply({});
      }}
    >
      <div className="mx-auto grid max-w-6xl grid-cols-2 gap-2 px-4 pb-3 md:grid-cols-[2fr_1fr_1fr]">
        <input
          type="search"
          className="input col-span-2 md:col-span-1"
          aria-label={t.inventory.search}
          placeholder={t.inventory.search}
          maxLength={80}
          value={text}
          onChange={(event) => {
            const value = event.target.value;
            setText(value);
            clearTimeout(timer.current);
            timer.current = setTimeout(() => apply({ q: value.trim() }), 350);
          }}
        />
        <select
          className="input px-2"
          aria-label={t.inventory.category}
          value={filter.category ?? ""}
          onChange={(event) => apply({ category: event.target.value })}
        >
          <option value="">{t.inventory.allCategories}</option>
          {CATEGORY_CODES.map((code) => (
            <option key={code} value={code}>
              {t.categories[code]}
            </option>
          ))}
        </select>
        <select
          className="input px-2"
          aria-label={t.inventory.status}
          value={filter.status ?? ""}
          onChange={(event) => apply({ status: event.target.value })}
        >
          <option value="">{t.inventory.anyStatus}</option>
          {PRODUCT_STATUSES.map((status) => (
            <option key={status} value={status}>
              {t.inventory.statuses[status]}
            </option>
          ))}
        </select>
      </div>
    </form>
  );
}

function StoreTools({ store, logOut }: { store: Store; logOut: () => Promise<Result<null>> }) {
  const t = useT();
  const router = useRouter();
  const [note, setNote] = useState("");

  async function share() {
    const url = `${window.location.origin}/s/${store.slug}`;
    try {
      if (navigator.share) await navigator.share({ title: store.name, url });
      else {
        await navigator.clipboard.writeText(url);
        setNote(t.common.linkCopied);
      }
    } catch (error) {
      if (!(error instanceof DOMException && error.name === "AbortError")) setNote(url);
    }
  }

  return (
    <footer className="mt-10 flex flex-wrap items-center gap-x-6 border-t-2 border-ink pt-3">
      <button type="button" className="btn-text" onClick={share}>
        {t.inventory.share}
      </button>
      <button
        type="button"
        className="btn-text"
        onClick={async () => {
          const result = await run(logOut);
          if (result.ok) router.replace("/login");
          else setNote(errorText(t, result.error));
        }}
      >
        {t.common.logOut}
      </button>
      <Link href="/privacy" className="btn-text">
        {t.inventory.data}
      </Link>
      <p role="status" className="[overflow-wrap:anywhere]">
        {note}
      </p>
    </footer>
  );
}

export function InventoryScreen({
  store,
  isDemo = false,
  products,
  truncated,
  filter,
  adjustStock,
  logOut,
}: {
  store: Store;
  isDemo?: boolean;
  products: Product[];
  truncated: boolean;
  filter: InventoryFilter;
  adjustStock: AdjustStock;
  logOut: () => Promise<Result<null>>;
}) {
  const t = useT();
  const router = useRouter();
  const [searching, setSearching] = useState(false);
  const stock = useStock({
    source: products,
    adjust: adjustStock,
    onIdle: () => router.refresh(),
    onLoggedOut: () => router.replace("/login"),
  });
  const filtered = Boolean(filter.q || filter.category || filter.status);
  const lastVariant = products.flatMap((p) => p.variants).find((v) => v.id === stock.last?.variantId);
  const lastDisplayed = lastVariant ? stock.quantityOf(lastVariant.id, lastVariant.quantity) : 0;
  const sellable = products.some((product) => product.status !== "draft" && product.variants.length > 0);

  return (
    <InventoryFrame storeName={store.name} slug={store.slug}>
      {products.length > 0 || filtered ? <Filters filter={filter} onPending={setSearching} /> : null}
      <main
        aria-busy={searching}
        className={`mx-auto w-full max-w-6xl flex-1 px-4 pt-4 pb-8 ${searching ? "opacity-60" : ""}`}
      >
        {isDemo ? (
          <div className="mb-5 max-w-xl">
            <DemoNotice logOut={logOut}>{t.demo.inventory}</DemoNotice>
          </div>
        ) : null}
        {products.length === 0 && !filtered ? (
          <div className="mx-auto flex max-w-md flex-col gap-4 pt-10 text-lg">
            <h2>
              <span className="sign cut inline-block -rotate-1 px-5 pt-3 pb-4 text-4xl">{t.inventory.emptyTitle}</span>
            </h2>
            <p>{t.inventory.emptyText}</p>
          </div>
        ) : products.length === 0 ? (
          <div className="flex flex-col items-start gap-2 pt-8 text-lg">
            <h2 className="sign text-3xl">{t.inventory.noneTitle}</h2>
            <p>{t.inventory.noneText}</p>
            <Link href="/app" className="btn-text">
              {t.inventory.clear}
            </Link>
          </div>
        ) : (
          <>
            {sellable ? <p className="mb-3">{t.inventory.sellHint}</p> : null}
            <ul className="grid grid-cols-2 gap-x-3 gap-y-6 sm:grid-cols-3 lg:grid-cols-4 lg:gap-x-6">
              {products.map((product, index) => (
                <li key={product.id} className="min-w-0">
                  <ProductTile
                    product={product}
                    currency={store.currency}
                    eager={index < 4}
                    quantityOf={(variant) => stock.quantityOf(variant.id, variant.quantity)}
                    onSell={(variant) =>
                      stock.sell(
                        { variantId: variant.id, size: variant.size, name: product.name ?? t.common.untitled },
                        stock.quantityOf(variant.id, variant.quantity),
                      )
                    }
                  />
                </li>
              ))}
            </ul>
            {truncated ? <p className="mt-6">{t.inventory.truncated}</p> : null}
          </>
        )}
        <StoreTools store={store} logOut={logOut} />
      </main>
      <footer className="sticky bottom-0 z-10 border-t-[3px] border-ink bg-paper">
        <StockToast stock={stock} displayed={lastDisplayed} />
        <div className="mx-auto max-w-md px-4 pt-3 pb-[max(1rem,env(safe-area-inset-bottom))]">
          <SnapButton />
        </div>
      </footer>
    </InventoryFrame>
  );
}

export function InventoryLoading() {
  const t = useT();
  return (
    <InventoryFrame storeName={t.titles.inventory}>
      <main className="mx-auto w-full max-w-6xl flex-1 px-4 pt-4">
        <p role="status" className="mb-3">
          {t.inventory.loading}
        </p>
        <div aria-hidden="true" className="grid grid-cols-2 gap-x-3 gap-y-6 sm:grid-cols-3 lg:grid-cols-4 lg:gap-x-6">
          {Array.from({ length: 4 }, (_, index) => (
            <div key={index}>
              <div className="h-52 bg-ground md:h-64" />
              <div className="mt-3 h-5 w-3/4 bg-ground" />
            </div>
          ))}
        </div>
      </main>
    </InventoryFrame>
  );
}

export function InventoryError({ store, error }: { store: Store; error: AppError }) {
  const t = useT();
  const router = useRouter();
  const [pending, start] = useTransition();
  return (
    <InventoryFrame storeName={store.name} slug={store.slug}>
      <main className="mx-auto flex w-full max-w-md flex-1 flex-col gap-4 px-4 pt-10 text-lg">
        <h2 className="sign text-3xl">{t.inventory.errorTitle}</h2>
        <p role="alert">{errorText(t, error)}</p>
        <p>{t.inventory.errorText}</p>
        <button type="button" className="btn" aria-disabled={pending} onClick={() => start(() => router.refresh())}>
          {pending ? t.inventory.refreshing : t.common.tryAgain}
        </button>
      </main>
    </InventoryFrame>
  );
}
