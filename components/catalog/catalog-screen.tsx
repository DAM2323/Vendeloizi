"use client";

import { useState } from "react";
import { CATEGORY_CODES, type Category, type ModelId } from "@/lib/shared/constants";
import type { PublicCatalog } from "@/lib/shared/types";
import { garmentAnchor } from "@/components/order/attempt";
import type { CreateOrder } from "@/components/order/use-pay";
import { useT } from "@/components/ui/i18n";
import { Logo } from "@/components/ui/logo";
import { Prefs, remember } from "@/components/ui/prefs";
import { CatalogCard } from "./catalog-card";
import { catalogModels, MODEL_COOKIE, viewFor } from "./models";
import { SeeItOn } from "./see-it-on";

export function CatalogScreen({
  catalog,
  initialCategory = null,
  initialModel = null,
  createOrder = null,
}: {
  catalog: PublicCatalog;
  initialCategory?: Category | null;
  /** What this device chose before. It may be a model that this store does not have. */
  initialModel?: ModelId | null;
  /** Only in the store that offers online payment. */
  createOrder?: CreateOrder | null;
}) {
  const t = useT();
  const { store, products } = catalog;
  const [category, setCategory] = useState<Category | null>(initialCategory);
  const [wanted, setWanted] = useState<ModelId | null>(initialModel);
  const models = catalogModels(products);
  const model = wanted && models.includes(wanted) ? wanted : null;
  const categories = CATEGORY_CODES.filter((code) => products.some((product) => product.category === code));
  const shown = category ? products.filter((product) => product.category === category) : products;
  const showFilters = categories.length > 1 || category !== null;

  function choose(next: ModelId | null) {
    setWanted(next);
    remember(MODEL_COOKIE, next);
  }

  return (
    <div className="flex min-h-dvh flex-col">
      <header className="on-blue">
        <div className="mx-auto max-w-6xl px-4 pt-5 pb-2 md:pt-9 md:pb-6">
          <h1 className="sign text-4xl [overflow-wrap:anywhere] md:text-6xl">{store.name}</h1>
          <div className="mt-1.5 flex min-h-12 items-center justify-between gap-3">
            <p>{products.length === 0 ? "" : createOrder ? t.catalog.introPay : t.catalog.intro}</p>
            <Prefs className="-mr-3" />
          </div>
        </div>
      </header>
      {models.length > 0 ? (
        <SeeItOn
          models={models}
          chosen={model}
          onChoose={choose}
          count={shown.filter((product) => viewFor(product, model)).length}
          total={shown.length}
        />
      ) : null}
      {showFilters ? (
        <section aria-label={t.catalog.filter} className="sticky top-0 z-10 border-b-2 border-ink bg-paper">
          <div className="mx-auto flex max-w-6xl gap-5 overflow-x-auto px-4 [scrollbar-width:none]">
            {[null, ...categories].map((code) => (
              <button
                key={code ?? "all"}
                type="button"
                aria-pressed={category === code}
                className={`min-h-13 min-w-12 shrink-0 border-b-4 font-bold whitespace-nowrap focus-visible:outline-offset-[-3px] ${
                  category === code ? "border-tarp" : "border-transparent text-soft"
                }`}
                onClick={() => setCategory(code)}
              >
                {code ? t.categories[code] : t.catalog.all}
              </button>
            ))}
          </div>
        </section>
      ) : null}
      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-6">
        <p role="status" className="sr-only">
          {t.catalog.count(shown.length)}
        </p>
        {products.length === 0 ? (
          <div className="max-w-md pt-6 text-lg">
            <h2>
              <span className="sign cut inline-block -rotate-1 px-5 pt-3 pb-4 text-3xl">{t.catalog.emptyTitle}</span>
            </h2>
            <p className="mt-4">{t.catalog.emptyText(store.name)}</p>
          </div>
        ) : shown.length === 0 ? (
          <div className="pt-6 text-lg">
            <h2 className="sign text-3xl">{t.catalog.noneTitle}</h2>
            <button type="button" className="btn-text mt-2" onClick={() => setCategory(null)}>
              {t.catalog.seeAll}
            </button>
          </div>
        ) : (
          <ul className="grid gap-x-8 gap-y-12 sm:grid-cols-2 lg:grid-cols-3">
            {shown.map((product, index) => (
              <li key={product.id} id={garmentAnchor(product.id)} className="min-w-0">
                <CatalogCard product={product} store={store} model={model} createOrder={createOrder} eager={index < 2} />
              </li>
            ))}
          </ul>
        )}
      </main>
      <footer className="mx-auto w-full max-w-6xl px-4 pb-6 text-soft">
        <p className="flex flex-wrap items-center gap-x-3 gap-y-1 border-t-2 border-ink pt-3">
          {t.catalog.footer} <Logo className="h-8" />
        </p>
      </footer>
    </div>
  );
}
