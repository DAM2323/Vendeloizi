"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, useTransition } from "react";
import { ONE_SIZE } from "@/lib/shared/constants";
import { formatPrice } from "@/lib/shared/format";
import { errorText } from "@/lib/shared/i18n";
import { limaDay, saleTime } from "@/lib/shared/i18n/dates";
import type { AppError, Result } from "@/lib/shared/result";
import type { UndoSaleInput } from "@/lib/shared/schemas";
import type { Sale, SalesPage, SalesPeriod, Store } from "@/lib/shared/types";
import { DemoNotice } from "@/components/store/demo-notice";
import { needsLogin, run } from "@/components/ui/client";
import { Dialog } from "@/components/ui/dialog";
import { useT } from "@/components/ui/i18n";
import { WIDTH } from "./panel-frame";
import { Figure, OnlineTag, PanelTitle, sizeOf, Thumb, useFocusAfter } from "./parts";

const PERIODS: SalesPeriod[] = ["today", "7d", "30d"];
// The server allows 10 minutes. A little less, so that the button never leads to a refusal.
const DEMO_UNDO_MS = 9.5 * 60_000;

/** The time of the server, kept running here: the clock of the visitor may be wrong. */
function useNow(serverNow: number, running: boolean): number {
  const [state, setState] = useState({ serverNow, passed: 0 });
  useEffect(() => {
    if (!running) return;
    const start = performance.now();
    const timer = setInterval(() => setState({ serverNow, passed: performance.now() - start }), 10_000);
    return () => clearInterval(timer);
  }, [serverNow, running]);
  return serverNow + (state.serverNow === serverNow ? state.passed : 0);
}

/** The garment sold most, once one of them was sold more than once. */
export function bestSeller(sales: Sale[]): { name: string; units: number } | null {
  const count = new Map<string, { name: string; units: number }>();
  for (const { productId, name } of sales) {
    const key = productId ?? name;
    const entry = count.get(key) ?? { name, units: 0 };
    count.set(key, { ...entry, units: entry.units + 1 });
  }
  const best = [...count.values()].reduce((a, b) => (b.units > a.units ? b : a), { name: "", units: 1 });
  return best.units > 1 ? best : null;
}

export function SalesScreen({
  store,
  isDemo = false,
  page,
  now: serverNow,
  undoSale,
  logOut,
  initialUndo = null,
}: {
  store: Store;
  isDemo?: boolean;
  page: SalesPage;
  /** Milliseconds on the server when the page was read. */
  now: number;
  undoSale: (input: UndoSaleInput) => Promise<Result<{ quantity: number | null }>>;
  logOut: () => Promise<Result<null>>;
  initialUndo?: Sale | null;
}) {
  const t = useT();
  const router = useRouter();
  const keepFocus = useFocusAfter(page);
  const now = useNow(serverNow, isDemo);
  const today = limaDay(new Date(serverNow));
  const [asking, setAsking] = useState<Sale | null>(initialUndo);
  const [pending, setPending] = useState(false);
  const [refreshing, startRefresh] = useTransition();
  const [error, setError] = useState<AppError | null>(null);
  const [note, setNote] = useState("");
  const { period, total, sales, truncated } = page;
  const money = (amount: number) => formatPrice(amount, store.currency);
  // From the list, so only when it holds every sale of the period.
  const best = truncated ? null : bestSeller(sales);
  // A sale paid online is undone with a refund, never from this list.
  const canUndo = (sale: Sale) =>
    sale.channel !== "online" && (!isDemo || now - Date.parse(sale.soldAt) < DEMO_UNDO_MS);

  async function undo(sale: Sale) {
    if (pending) return;
    setPending(true);
    setError(null);
    setNote("");
    keepFocus();
    const result = await run(() => undoSale({ saleId: sale.id }));
    setPending(false);
    if (!result.ok && needsLogin(result.error)) return router.replace("/login");
    setAsking(null);
    if (result.ok) setNote(result.data.quantity === null ? t.sales.undoneGone : t.sales.undone(result.data.quantity));
    else {
      setError(result.error);
      // Only "already gone" means that the list on screen is old.
      if (result.error.code !== "NOT_FOUND") return;
    }
    startRefresh(() => router.refresh());
  }

  return (
    <main className={`${WIDTH} flex-1 pt-4 pb-10 lg:pt-7`}>
      <PanelTitle>{t.titles.sales}</PanelTitle>
      {isDemo ? (
        <div className="mt-4 max-w-xl">
          <DemoNotice logOut={logOut}>{t.demo.sales}</DemoNotice>
        </div>
      ) : null}

      <nav aria-label={t.sales.period} className="mt-4">
        <ul className="flex max-w-xl border-2 border-ink">
          {PERIODS.map((item) => (
            <li key={item} className="flex-1 border-ink not-first:border-l-2">
              <Link
                href={`/app/sales?period=${item}`}
                replace
                scroll={false}
                aria-current={item === period ? "true" : undefined}
                className="flex min-h-12 items-center justify-center px-1.5 text-center text-base leading-tight font-bold underline-offset-4 hover:underline aria-[current]:bg-ink aria-[current]:text-paper"
              >
                {t.sales.periods[item]}
              </Link>
            </li>
          ))}
        </ul>
      </nav>

      <div className="mt-5 grid gap-2.5 md:grid-cols-2 lg:gap-4.5">
        <Figure label={t.sales.sold[period]} value={money(total.amount)} note={t.overview.units(total.units)} />
        {best ? <Figure label={t.sales.best} value={best.name} note={t.overview.units(best.units)} card="cut-green" /> : null}
      </div>

      <div className="mt-3 font-bold">
        <p role="status">{note}</p>
        <p role="alert" className="text-danger">
          {error ? errorText(t, error) : ""}
        </p>
      </div>

      {sales.length === 0 ? (
        <section className="mt-7 flex max-w-xl flex-col items-start gap-2 border-t-[3px] border-ink pt-5 text-lg">
          <h2 className="sign text-[1.6875rem]">{t.sales.empty[period]}</h2>
          <p>{t.sales.emptyText}</p>
          <Link href="/app/garments" className="btn mt-2">
            {t.sales.goSell}
          </Link>
        </section>
      ) : (
        <>
          <table aria-busy={refreshing} className={`mt-6 w-full border-collapse text-left ${refreshing ? "opacity-60" : ""}`}>
            <thead className="text-[0.9375rem] text-soft max-md:sr-only">
              <tr className="border-b-[3px] border-ink *:pr-3 *:pb-2">
                <th scope="col">
                  <span className="sr-only">{t.inventory.photo}</span>
                </th>
                <th scope="col">{t.inventory.garment}</th>
                <th scope="col" className="max-md:hidden">
                  {t.sell.size}
                </th>
                <th scope="col" className="max-md:hidden">
                  {t.sales.date}
                </th>
                <th scope="col" className="text-right max-md:hidden">
                  {t.inventory.price}
                </th>
                <th scope="col">
                  <span className="sr-only">{t.inventory.actions}</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {sales.map((sale) => {
                const size = sale.size === ONE_SIZE ? t.common.oneSize : sale.size;
                const time = saleTime(t, sale.soldAt, today);
                return (
                  <tr key={sale.id} className="border-b border-soft/45 *:py-2.5 *:pr-3">
                    <td className="w-16">
                      <Thumb imageId={sale.imageId} />
                    </td>
                    <th scope="row" className="font-normal [overflow-wrap:anywhere]">
                      {sale.productId ? (
                        <Link
                          href={`/app/products/${sale.productId}`}
                          className="flex min-h-12 items-center font-bold underline-offset-4 hover:underline"
                        >
                          {sale.name}
                        </Link>
                      ) : (
                        <strong className="flex min-h-12 items-center">{sale.name}</strong>
                      )}
                      {sale.channel === "online" ? <OnlineTag /> : null}
                      <span className="block text-base leading-snug text-soft md:hidden">
                        {size}. {time}
                      </span>
                    </th>
                    <td className="max-md:hidden">{size}</td>
                    <td className="max-md:hidden">{time}</td>
                    <td className="text-right font-bold whitespace-nowrap max-md:hidden">{money(sale.price)}</td>
                    <td className="w-px pr-0! text-right">
                      <strong className="block whitespace-nowrap md:hidden">{money(sale.price)}</strong>
                      {canUndo(sale) ? (
                        <button
                          type="button"
                          className="btn-text"
                          aria-disabled={refreshing}
                          onClick={() => !refreshing && setAsking(sale)}
                        >
                          {t.stock.undo}
                          <span className="sr-only">
                            {" "}
                            {sizeOf(t, sale.name, sale.size)}, {time}
                          </span>
                        </button>
                      ) : null}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          <p className="mt-4 text-soft">
            {truncated
              ? t.sales.truncated
              : sales.some((sale) => sale.channel === "online")
                ? t.sales.noteOnline
                : t.sales.note}
          </p>
        </>
      )}

      {asking ? (
        <Dialog title={t.sales.undoTitle} onClose={() => !pending && setAsking(null)}>
          <p className="[overflow-wrap:anywhere]">
            <strong>
              {sizeOf(t, asking.name, asking.size)}, {money(asking.price)}.
            </strong>{" "}
            {asking.productId ? t.sales.undoText : t.sales.undoGone}
          </p>
          <div className="mt-5 grid grid-cols-2 gap-2">
            <button type="button" className="btn btn-line" aria-disabled={pending} onClick={() => !pending && setAsking(null)}>
              {t.remove.keep}
            </button>
            <button type="button" className="btn btn-danger" aria-disabled={pending} onClick={() => undo(asking)}>
              {pending ? t.sales.undoing : t.sales.undoConfirm}
            </button>
          </div>
        </Dialog>
      ) : null}
    </main>
  );
}
