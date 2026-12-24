"use client";

import { useState } from "react";
import { CATEGORIES, CATEGORY_CODES, type Category } from "@/lib/shared/constants";
import type { PublicCatalog } from "@/lib/shared/types";
import { CatalogCard } from "./catalog-card";

export function CatalogScreen({
  catalog,
  initialCategory = null,
}: {
  catalog: PublicCatalog;
  initialCategory?: Category | null;
}) {
  const { store, products } = catalog;
  const [category, setCategory] = useState<Category | null>(initialCategory);
  const categories = CATEGORY_CODES.filter((code) => products.some((product) => product.category === code));
  const shown = category ? products.filter((product) => product.category === category) : products;
  const showFilters = categories.length > 1 || category !== null;

  return (
    <div className="flex min-h-dvh flex-col">
      <header className="on-blue">
        <div className="mx-auto max-w-6xl px-4 py-5 md:py-9">
          <h1 className="sign text-4xl [overflow-wrap:anywhere] md:text-6xl">{store.name}</h1>
          {products.length > 0 ? <p className="mt-1.5">Pick a size and order by WhatsApp.</p> : null}
        </div>
      </header>
      {showFilters ? (
        <div className="sticky top-0 z-10 border-b-2 border-ink bg-paper">
          <div
            role="group"
            aria-label="Filter by category"
            className="mx-auto flex max-w-6xl gap-5 overflow-x-auto px-4 [scrollbar-width:none]"
          >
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
                {code ? CATEGORIES[code] : "All"}
              </button>
            ))}
          </div>
        </div>
      ) : null}
      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-6">
        <p role="status" className="sr-only">
          {shown.length === 1 ? "1 garment" : `${shown.length} garments`}
        </p>
        {products.length === 0 ? (
          <div className="max-w-md pt-6 text-lg">
            <h2>
              <span className="sign cut inline-block -rotate-1 px-5 pt-3 pb-4 text-3xl">Nothing on the rack yet</span>
            </h2>
            <p className="mt-4">{store.name} has not published any garments. Come back soon.</p>
          </div>
        ) : shown.length === 0 ? (
          <div className="pt-6 text-lg">
            <h2 className="sign text-3xl">Nothing in this category</h2>
            <button type="button" className="btn-text mt-2" onClick={() => setCategory(null)}>
              See all garments
            </button>
          </div>
        ) : (
          <ul className="grid gap-x-8 gap-y-12 sm:grid-cols-2 lg:grid-cols-3">
            {shown.map((product, index) => (
              <li key={product.id} className="min-w-0">
                <CatalogCard product={product} store={store} eager={index < 2} />
              </li>
            ))}
          </ul>
        )}
      </main>
      <footer className="mx-auto w-full max-w-6xl px-4 pb-6 text-soft">
        <p className="border-t-2 border-ink pt-3">Store made with Vendeloizi</p>
      </footer>
    </div>
  );
}
