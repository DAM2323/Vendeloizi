"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type ReactNode } from "react";
import { formatPrice } from "@/lib/shared/format";
import { saleTime } from "@/lib/shared/i18n/dates";
import type { Result } from "@/lib/shared/result";
import type { Dashboard, LowSize, Store } from "@/lib/shared/types";
import { RestockDialog } from "@/components/inventory/stock-dialogs";
import { StockToast } from "@/components/inventory/stock-toast";
import { useStock, type StockActions } from "@/components/inventory/use-stock";
import { DemoNotice } from "@/components/store/demo-notice";
import { useT } from "@/components/ui/i18n";
import { CameraIcon } from "@/components/ui/icons";
import { findImage } from "@/components/ui/product-image";
import { FirstSteps } from "./first-steps";
import { WIDTH } from "./panel-frame";
import { Figure, OnlineTag, PanelTitle, SizeChips, sizeOf, StatusTag, Thumb, useFocusAfter } from "./parts";
import { SalesChart } from "./sales-chart";
import { useShare } from "./use-share";

function Block({
  id,
  title,
  more,
  className,
  children,
}: {
  id: string;
  title: string;
  more?: { href: string; what: string };
  className: string;
  children: ReactNode;
}) {
  const t = useT();
  return (
    <section aria-labelledby={id} className={`min-w-0 ${className}`}>
      <div className="mb-1 flex min-h-12 items-center justify-between gap-3">
        <h2 id={id} className="sign text-[1.6875rem]">
          {title}
        </h2>
        {more ? (
          <Link href={more.href} className="btn-text shrink-0">
            {t.overview.seeAll}
            <span className="sr-only"> {more.what}</span>
          </Link>
        ) : null}
      </div>
      {children}
    </section>
  );
}

export function OverviewScreen({
  store,
  isDemo = false,
  dashboard,
  stockActions,
  logOut,
}: {
  store: Store;
  isDemo?: boolean;
  dashboard: Dashboard;
  stockActions: StockActions;
  logOut: () => Promise<Result<null>>;
}) {
  const t = useT();
  const router = useRouter();
  const sharing = useShare(store);
  const [adding, setAdding] = useState<LowSize | null>(null);
  const keepFocus = useFocusAfter(dashboard);
  const stock = useStock({
    source: dashboard,
    actions: stockActions,
    onIdle: () => router.refresh(),
    onLoggedOut: () => router.replace("/login"),
  });

  const { today, week, days, low, recentSales, recentProducts, steps } = dashboard;
  const money = (amount: number) => formatPrice(amount, store.currency);
  const lastDay = days.at(-1)?.date ?? "";
  // The guide stays until the link was shared. A first sale proves that customers found the store.
  const guide = !steps.hasPublished || (!isDemo && !sharing.shared && recentSales.length === 0);
  const blocks = steps.hasGarment || recentSales.length > 0;
  const lowItems = low.items.map((item) => ({ ...item, left: stock.quantityOf(item.variantId, item.quantity) }));

  const chart = (
    <Block id="chart" title={t.overview.chart} className="order-3 md:max-xl:col-span-2 xl:order-none">
      <SalesChart days={days} currency={store.currency} />
      {week.units === 0 ? <p className="mt-3">{t.overview.chartEmpty}</p> : null}
    </Block>
  );
  const latest = (
    <Block
      id="latest"
      title={t.overview.latest}
      more={recentSales.length > 0 ? { href: "/app/sales", what: t.overview.seeAllSales } : undefined}
      className="order-2 xl:order-none"
    >
      {recentSales.length > 0 ? (
        <ul>
          {recentSales.map((sale) => (
            <li key={sale.id} className="flex items-start justify-between gap-3 border-b border-soft/45 py-2.5">
              <p className="min-w-0 leading-snug [overflow-wrap:anywhere]">
                <strong className="block">{sizeOf(t, sale.name, sale.size)}</strong>
                <span className="text-base text-soft">{saleTime(t, sale.soldAt, lastDay)}</span>
                {sale.channel === "online" ? <OnlineTag className="ml-2" /> : null}
              </p>
              <strong className="shrink-0">{money(sale.price)}</strong>
            </li>
          ))}
        </ul>
      ) : (
        <div className="border-t-2 border-ink pt-3">
          <p>{t.sales.emptyText}</p>
          <Link href="/app/garments" className="btn-text">
            {t.sales.goSell}
          </Link>
        </div>
      )}
    </Block>
  );

  return (
    <div className="flex flex-1 flex-col">
      <main className={`${WIDTH} flex flex-1 flex-col gap-6 pt-4 pb-8 lg:gap-8 lg:pt-7 lg:pb-12`}>
        <PanelTitle quiet>{t.overview.title}</PanelTitle>
        {isDemo ? (
          <div className="max-w-xl">
            <DemoNotice logOut={logOut}>{t.demo.inventory}</DemoNotice>
          </div>
        ) : null}
        {guide ? <FirstSteps dashboard={dashboard} store={store} sharing={sharing} /> : null}

        <ul className="grid grid-cols-2 gap-2.5 lg:gap-4.5 xl:grid-cols-4">
          <li>
            <Figure
              label={t.overview.soldToday}
              value={money(today.amount)}
              note={t.overview.units(today.units)}
              href="/app/sales?period=today"
            />
          </li>
          <li>
            <Figure
              label={t.overview.week}
              value={money(week.amount)}
              note={t.overview.units(week.units)}
              card="cut-green"
              href="/app/sales?period=7d"
            />
          </li>
          <li>
            <Figure
              label={t.overview.inStock}
              value={String(dashboard.stock.units)}
              note={t.overview.inGarments(dashboard.stock.garments)}
              card="cut-pale"
              href="/app/garments"
            />
          </li>
          <li>
            <Figure
              label={t.overview.low}
              value={String(low.count)}
              note={t.overview.lowSizes(low.count)}
              card={low.count > 0 ? "cut-orange" : "cut-pale"}
              href={blocks ? "#low" : undefined}
            />
          </li>
        </ul>

        {/* On phones what needs attention comes first. On computers the order on screen is the order in the page. */}
        {blocks ? (
          <div className="grid gap-x-10 gap-y-7 md:max-xl:grid-cols-2 xl:grid-cols-[1.9fr_1fr]">
            <div className="contents xl:flex xl:min-w-0 xl:flex-col xl:gap-9">
              <Block
                id="recent"
                title={t.overview.garments}
                more={{ href: "/app/garments", what: t.overview.seeAllGarments }}
                className="order-4 md:max-xl:col-span-2 xl:order-none"
              >
                {recentProducts.length > 0 ? (
                  <table className="w-full border-collapse text-left">
                    <thead className="text-[0.9375rem] text-soft max-md:sr-only">
                      <tr className="border-b-[3px] border-ink *:pr-3 *:pb-2">
                        <th scope="col">
                          <span className="sr-only">{t.inventory.photo}</span>
                        </th>
                        <th scope="col">{t.inventory.garment}</th>
                        <th scope="col">{t.inventory.price}</th>
                        <th scope="col" className="max-md:hidden">
                          {t.inventory.sizes}
                        </th>
                        <th scope="col" className="max-md:hidden">
                          {t.inventory.status}
                        </th>
                        <th scope="col" className="max-md:hidden">
                          <span className="sr-only">{t.inventory.actions}</span>
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {recentProducts.map((product) => {
                        const draft = product.status === "draft";
                        const name = product.name ?? t.common.untitled;
                        const href = `/app/products/${product.id}${draft ? "/review" : ""}`;
                        return (
                          <tr key={product.id} className="border-b border-soft/45 *:py-2.5 *:pr-3">
                            <td className="w-16">
                              <Thumb imageId={findImage(product.images, "original")?.id ?? null} />
                            </td>
                            <th scope="row" className="font-normal">
                              <Link
                                href={href}
                                className="flex min-h-12 flex-col justify-center underline-offset-4 [overflow-wrap:anywhere] hover:underline"
                              >
                                <strong>{name}</strong>
                                <span className="text-base text-soft">
                                  {product.category ? t.categories[product.category] : t.inventory.noCategory}
                                </span>
                              </Link>
                              {product.status === "published" ? null : (
                                <span className="md:hidden">
                                  <StatusTag status={product.status} />
                                </span>
                              )}
                            </th>
                            <td className="whitespace-nowrap max-md:pr-0! max-md:text-right">
                              {product.price === null ? (
                                t.inventory.missing
                              ) : (
                                <span className="sign text-xl">{money(product.price)}</span>
                              )}
                            </td>
                            <td className="max-md:hidden">
                              <SizeChips variants={product.variants} />
                            </td>
                            <td className="max-md:hidden">
                              <StatusTag status={product.status} />
                            </td>
                            <td className="text-right max-md:hidden">
                              <Link href={href} className="btn-text">
                                {draft ? t.inventory.finish : isDemo ? t.inventory.see : t.inventory.edit}
                                <span className="sr-only"> {name}</span>
                              </Link>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                ) : null}
                {recentProducts.length < 6 ? (
                  <Link
                    href="/app/new"
                    className="mt-3 flex min-h-20 items-center justify-center gap-3 border-2 border-dashed border-soft px-4 font-bold underline underline-offset-4"
                  >
                    <CameraIcon />
                    {t.overview.moreGarments}
                  </Link>
                ) : null}
              </Block>

              <Block id="low" title={t.overview.low} className="order-1 xl:order-none">
                {lowItems.length > 0 ? (
                  <ul>
                    {lowItems.map((item) => (
                      <li key={item.variantId} className="flex items-center gap-3 border-b border-soft/45 py-2.5">
                        <Thumb imageId={item.imageId} />
                        <p className="min-w-0 flex-1 leading-snug [overflow-wrap:anywhere]">
                          <strong className="block">{sizeOf(t, item.name, item.size)}</strong>
                          <span className="text-soft">{t.common.left(item.left)}</span>
                        </p>
                        <button type="button" className="btn-text shrink-0" onClick={() => setAdding(item)}>
                          {t.common.add}
                          <span className="sr-only"> {sizeOf(t, item.name, item.size)}</span>
                        </button>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="border-t-2 border-ink pt-3">{t.overview.lowEmpty}</p>
                )}
                {low.count > low.items.length ? (
                  <p className="mt-2">{t.overview.lowMore(low.count - low.items.length)}</p>
                ) : null}
              </Block>
            </div>

            <div className="contents xl:flex xl:min-w-0 xl:flex-col xl:gap-9">
              {chart}
              {latest}
            </div>
          </div>
        ) : (
          <div className="grid gap-x-10 max-lg:hidden lg:grid-cols-2">
            {chart}
            {latest}
          </div>
        )}
      </main>
      <div className="sticky bottom-(--bar) z-10">
        <StockToast stock={stock} variants={[]} />
      </div>
      {adding ? (
        <RestockDialog
          name={adding.name}
          sizes={[{ id: adding.variantId, size: adding.size, quantity: adding.quantity }]}
          onClose={() => setAdding(null)}
          onAdd={(_, units) => {
            const { variantId, size, name, quantity } = adding;
            stock.restock({ variantId, size, name }, stock.quantityOf(variantId, quantity), units);
            keepFocus(); // a size that was refilled leaves the list
            setAdding(null);
          }}
        />
      ) : null}
    </div>
  );
}
