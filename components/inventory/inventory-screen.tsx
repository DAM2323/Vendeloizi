"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition, type ReactNode } from "react";
import { CATEGORIES, CATEGORY_CODES, LIST_LIMIT, PRODUCT_STATUSES } from "@/lib/shared/constants";
import type { AppError, Result } from "@/lib/shared/result";
import type { InventoryFilter } from "@/lib/shared/schemas";
import type { Product, Store } from "@/lib/shared/types";
import { DemoNotice } from "@/components/store/demo-notice";
import { CameraIcon, SettingsIcon } from "@/components/ui/icons";
import { run } from "@/components/ui/client";
import { ProductTile } from "./product-tile";
import { StockToast } from "./stock-toast";
import { useStock, type AdjustStock } from "./use-stock";

const STATUS_LABELS = { draft: "Drafts", published: "In my store", hidden: "Hidden" } as const;

export function InventoryFrame({ storeName, slug, children }: { storeName: string; slug?: string; children: ReactNode }) {
  return (
    <div className="flex min-h-dvh flex-col">
      <header className="on-blue">
        <div className="mx-auto flex min-h-14 max-w-6xl items-center justify-between gap-3 px-4 py-1">
          <h1 className="sign min-w-0 truncate py-1 text-[1.4375rem]">{storeName}</h1>
          {slug ? (
            <div className="flex shrink-0 items-center gap-1">
              <Link href={`/s/${slug}`} className="btn-text">
                View store
              </Link>
              <Link href="/app/settings" aria-label="Store settings" className="-mr-2.5 grid size-12 place-items-center">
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
  return (
    <Link href="/app/new" className="btn w-full min-h-[4.75rem] text-[1.625rem]">
      <CameraIcon width={40} height={40} />
      Snap a garment
    </Link>
  );
}

function Filters({ filter, onPending }: { filter: InventoryFilter; onPending: (pending: boolean) => void }) {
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
          aria-label="Search my garments"
          placeholder="Search my garments"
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
          aria-label="Category"
          value={filter.category ?? ""}
          onChange={(event) => apply({ category: event.target.value })}
        >
          <option value="">All categories</option>
          {CATEGORY_CODES.map((code) => (
            <option key={code} value={code}>
              {CATEGORIES[code]}
            </option>
          ))}
        </select>
        <select
          className="input px-2"
          aria-label="Status"
          value={filter.status ?? ""}
          onChange={(event) => apply({ status: event.target.value })}
        >
          <option value="">Any status</option>
          {PRODUCT_STATUSES.map((status) => (
            <option key={status} value={status}>
              {STATUS_LABELS[status]}
            </option>
          ))}
        </select>
      </div>
    </form>
  );
}

function StoreTools({ store, logOut }: { store: Store; logOut: () => Promise<Result<null>> }) {
  const router = useRouter();
  const [note, setNote] = useState("");

  async function share() {
    const url = `${window.location.origin}/s/${store.slug}`;
    try {
      if (navigator.share) await navigator.share({ title: store.name, url });
      else {
        await navigator.clipboard.writeText(url);
        setNote("Link copied.");
      }
    } catch (error) {
      if (!(error instanceof DOMException && error.name === "AbortError")) setNote(url);
    }
  }

  return (
    <footer className="mt-10 flex flex-wrap items-center gap-x-6 border-t-2 border-ink pt-3">
      <button type="button" className="btn-text" onClick={share}>
        Share my store link
      </button>
      <button
        type="button"
        className="btn-text"
        onClick={async () => {
          const result = await run(logOut);
          if (result.ok) router.replace("/login");
          else setNote(result.error.message);
        }}
      >
        Log out
      </button>
      <Link href="/privacy" className="btn-text">
        Your data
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
            <DemoNotice logOut={logOut}>Other visitors see what you publish.</DemoNotice>
          </div>
        ) : null}
        {products.length === 0 && !filtered ? (
          <div className="mx-auto flex max-w-md flex-col gap-4 pt-10 text-lg">
            <h2>
              <span className="sign cut inline-block -rotate-1 px-5 pt-3 pb-4 text-4xl">Your rack is empty</span>
            </h2>
            <p>Take a photo of your first garment. Vendeloizi puts it in your stock and in your store.</p>
          </div>
        ) : products.length === 0 ? (
          <div className="flex flex-col items-start gap-2 pt-8 text-lg">
            <h2 className="sign text-3xl">Nothing matches</h2>
            <p>No garment fits that search. Try another word or clear the filters.</p>
            <Link href="/app" className="btn-text">
              Clear filters
            </Link>
          </div>
        ) : (
          <>
            {sellable ? <p className="mb-3">Sold one? Tap its size.</p> : null}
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
                        { variantId: variant.id, size: variant.size, name: product.name ?? "Untitled garment" },
                        stock.quantityOf(variant.id, variant.quantity),
                      )
                    }
                  />
                </li>
              ))}
            </ul>
            {truncated ? (
              <p className="mt-6">Showing your newest {LIST_LIMIT} garments. Use the search to find older ones.</p>
            ) : null}
          </>
        )}
        <StoreTools store={store} logOut={logOut} />
      </main>
      <div className="sticky bottom-0 z-10 border-t-[3px] border-ink bg-paper">
        <StockToast stock={stock} displayed={lastDisplayed} />
        <div className="mx-auto max-w-md px-4 pt-3 pb-[max(1rem,env(safe-area-inset-bottom))]">
          <SnapButton />
        </div>
      </div>
    </InventoryFrame>
  );
}

export function InventoryLoading() {
  return (
    <InventoryFrame storeName="My garments">
      <main className="mx-auto w-full max-w-6xl flex-1 px-4 pt-4">
        <p role="status" className="mb-3">
          Loading your garments...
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
  const router = useRouter();
  const [pending, start] = useTransition();
  return (
    <InventoryFrame storeName={store.name} slug={store.slug}>
      <main className="mx-auto flex w-full max-w-md flex-1 flex-col gap-4 px-4 pt-10 text-lg">
        <h2 className="sign text-3xl">Your garments did not load</h2>
        <p role="alert">{error.message}</p>
        <p>Your stock is safe. Nothing was changed.</p>
        <button type="button" className="btn" aria-disabled={pending} onClick={() => start(() => router.refresh())}>
          {pending ? "Loading..." : "Try again"}
        </button>
      </main>
    </InventoryFrame>
  );
}
