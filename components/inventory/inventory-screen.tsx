"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState, useSyncExternalStore, useTransition } from "react";
import { CATEGORY_CODES, PRODUCT_STATUSES, type ProductStatus } from "@/lib/shared/constants";
import type { AppError, Result } from "@/lib/shared/result";
import type { InventoryFilter, SetStatusInput } from "@/lib/shared/schemas";
import type { Product, Store } from "@/lib/shared/types";
import { WIDTH } from "@/components/panel/panel-frame";
import { PanelTitle, useFocusAfter } from "@/components/panel/parts";
import { DemoNotice } from "@/components/store/demo-notice";
import { needsLogin, run } from "@/components/ui/client";
import { FormError } from "@/components/ui/field";
import { useT } from "@/components/ui/i18n";
import { CameraIcon } from "@/components/ui/icons";
import { GarmentTable } from "./garment-table";
import { ProductTile } from "./product-tile";
import { StockToast } from "./stock-toast";
import { useStock, type StockActions } from "./use-stock";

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
      className="band"
      onSubmit={(event) => {
        event.preventDefault();
        apply({});
      }}
    >
      <div className={`${WIDTH} grid grid-cols-2 gap-2 pb-3 md:grid-cols-[2fr_1fr_1fr] lg:gap-3 lg:pt-5 lg:pb-0`}>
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

const WIDE = "(min-width: 80rem)"; // the same as xl
function watchWidth(listener: () => void) {
  const query = window.matchMedia(WIDE);
  query.addEventListener("change", listener);
  return () => query.removeEventListener("change", listener);
}
/** null in the first HTML, which carries both layouts and lets the stylesheet choose. Then only one stays. */
const useWide = () =>
  useSyncExternalStore<boolean | null>(watchWidth, () => window.matchMedia(WIDE).matches, () => null);

export function InventoryScreen({
  store,
  isDemo = false,
  products,
  truncated,
  filter,
  stockActions,
  setProductStatus,
  deleteProduct,
  logOut,
}: {
  store: Store;
  /** The server refuses to hide, edit or delete shared garments of the demo, so it is not offered. */
  isDemo?: boolean;
  products: Product[];
  truncated: boolean;
  filter: InventoryFilter;
  stockActions: StockActions;
  setProductStatus: (input: SetStatusInput) => Promise<Result<{ status: ProductStatus }>>;
  deleteProduct: (productId: string) => Promise<Result<null>>;
  logOut: () => Promise<Result<null>>;
}) {
  const t = useT();
  const router = useRouter();
  const wide = useWide();
  const keepFocus = useFocusAfter(products);
  const [searching, setSearching] = useState(false);
  const [pending, setPending] = useState<string | null>(null);
  const [error, setError] = useState<AppError | null>(null);
  const stock = useStock({
    source: products,
    actions: stockActions,
    onIdle: () => router.refresh(),
    onLoggedOut: () => router.replace("/login"),
  });
  const filtered = Boolean(filter.q || filter.category || filter.status);
  const sellable = products.some((product) => product.status !== "draft" && product.variants.length > 0);

  async function change(product: Product, action: () => Promise<Result<unknown>>, done: (name: string) => string) {
    if (pending) return;
    setPending(product.id);
    setError(null);
    const result = await run(action);
    setPending(null);
    if (result.ok) {
      stock.say(done(product.name ?? t.common.untitled));
      return router.refresh();
    }
    if (needsLogin(result.error)) router.replace("/login");
    else setError(result.error);
  }

  function toggle(product: Product) {
    const status = product.status === "hidden" ? "published" : "hidden";
    void change(
      product,
      () => setProductStatus({ productId: product.id, status }),
      status === "hidden" ? t.inventory.nowHidden : t.inventory.nowShown,
    );
  }

  async function remove(product: Product) {
    keepFocus();
    await change(product, () => deleteProduct(product.id), t.inventory.deleted);
  }

  return (
    <div className="flex flex-1 flex-col">
      <main className="flex-1">
        <div className="band">
          <div className={`${WIDTH} lg:pt-7`}>
            <PanelTitle quiet>{t.titles.inventory}</PanelTitle>
          </div>
        </div>
        {products.length > 0 || filtered ? <Filters filter={filter} onPending={setSearching} /> : null}
        <div aria-busy={searching} className={`${WIDTH} pt-4 pb-8 lg:pt-5 ${searching ? "opacity-60" : ""}`}>
          {isDemo ? (
            <div className="mb-5 max-w-xl">
              <DemoNotice logOut={logOut}>{t.demo.inventory}</DemoNotice>
            </div>
          ) : null}
          <FormError error={error} />
          {products.length === 0 && !filtered ? (
            <div className="flex max-w-md flex-col items-start gap-4 pt-6 text-lg">
              <h2>
                <span className="sign cut inline-block -rotate-1 px-5 pt-3 pb-4 text-4xl">{t.inventory.emptyTitle}</span>
              </h2>
              <p>{t.inventory.emptyText}</p>
              <Link href="/app/new" className="btn">
                <CameraIcon />
                {t.steps.oneAction}
              </Link>
            </div>
          ) : products.length === 0 ? (
            <div className="flex flex-col items-start gap-2 pt-8 text-lg">
              <h2 className="sign text-3xl">{t.inventory.noneTitle}</h2>
              <p>{t.inventory.noneText}</p>
              <Link href="/app/garments" className="btn-text">
                {t.inventory.clear}
              </Link>
            </div>
          ) : (
            <>
              {wide === true ? null : (
                <div className="xl:hidden">
                  {sellable ? <p className="mb-3">{t.inventory.sellHint}</p> : null}
                  <ul className="grid grid-cols-2 gap-x-3 gap-y-6 sm:grid-cols-3 lg:gap-x-6">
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
                </div>
              )}
              {wide === false ? null : (
                <div className="max-xl:hidden">
                  <GarmentTable
                    products={products}
                    currency={store.currency}
                    isDemo={isDemo}
                    stock={stock}
                    pending={pending}
                    onToggle={toggle}
                    onDelete={remove}
                  />
                </div>
              )}
              {truncated ? <p className="mt-6">{t.inventory.truncated}</p> : null}
            </>
          )}
        </div>
      </main>
      <div className="sticky bottom-(--bar) z-10">
        <StockToast stock={stock} variants={products.flatMap((product) => product.variants)} />
      </div>
    </div>
  );
}
