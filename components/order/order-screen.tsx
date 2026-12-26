"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { ONE_SIZE } from "@/lib/shared/constants";
import { formatPrice } from "@/lib/shared/format";
import { errorText, type Dict } from "@/lib/shared/i18n";
import type { OrderView } from "@/lib/shared/types";
import { useT } from "@/components/ui/i18n";
import { ChatIcon, GalleryIcon } from "@/components/ui/icons";
import { Logo } from "@/components/ui/logo";
import { Prefs } from "@/components/ui/prefs";
import { Price } from "@/components/ui/price";
import { ImageSourceContext } from "@/components/ui/product-image";
import { storeHref } from "./attempt";
import { useOrder, useTimeLeft, type OrderActions } from "./use-order";

const MINUTE = 60_000;

/** Short enough to say aloud or type. The full id stays in the address of the page. */
const orderNumber = (id: string) => id.slice(0, 8).toUpperCase();

function look(t: Dict, order: OrderView) {
  const o = t.order;
  if (order.refundPending) return { title: o.refunding, text: o.refundingText, card: "cut-pale" };
  return {
    pending: { title: o.pending, text: o.pendingText, card: "" },
    paid: { title: o.paid, text: o.paidText, card: "cut-green" },
    rejected: { title: o.rejected, text: o.rejectedText, card: "cut-orange" },
    expired: { title: o.expired, text: o.expiredText, card: "cut-pale" },
    refunded: { title: o.refunded, text: o.refundedText, card: "cut-pale" },
  }[order.status];
}

/** The tag that hangs from the garment, with its hole and its string. */
function Ticket({ order }: { order: OrderView }) {
  const t = useT();
  const source = useContext(ImageSourceContext);
  return (
    <section aria-label={t.order.title} className={`cut px-4 pt-3 pb-5 md:px-6 md:pt-4 md:pb-7 ${order.status === "paid" ? "cut-green" : "cut-pale"}`}>
      <span aria-hidden="true" className="mx-auto mb-3 block size-5 rounded-full border-3 border-coal bg-paper" />
      <div className="flex gap-4">
        {order.imageId ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={source(order.imageId, 480)}
            alt={t.images.originalAlt(order.productName)}
            width={480}
            height={600}
            className="aspect-[4/5] w-24 shrink-0 self-start bg-cutout object-cover md:w-40"
          />
        ) : (
          <span className="grid aspect-[4/5] w-24 shrink-0 place-items-center self-start border-2 border-dashed border-coal md:w-40">
            <GalleryIcon width={32} height={32} />
          </span>
        )}
        <div className="min-w-0 flex-1">
          <h2 className="sign text-2xl [overflow-wrap:anywhere] md:text-3xl">{order.productName}</h2>
          <p className="mt-1">
            {t.order.size}: <strong>{order.size === ONE_SIZE ? t.common.oneSize : order.size}</strong>
          </p>
          <p className="[overflow-wrap:anywhere]">{order.store.name}</p>
          <Price
            amount={order.price}
            currency={order.currency}
            className={`mt-2 ${order.price >= 1000 ? "text-[1.875rem]" : "text-[2.5rem]"}`}
          />
        </div>
      </div>
      <p className="mt-4 flex flex-wrap items-baseline justify-between gap-x-3 border-t-3 border-dashed border-coal pt-3">
        {t.order.number}
        <strong className="text-xl tracking-wider tabular-nums">{orderNumber(order.id)}</strong>
      </p>
    </section>
  );
}

/** The seconds are only for the eyes. A screen reader can read the minutes, and hears when 5 and 1 are left. */
function Countdown({ left }: { left: number }) {
  const t = useT();
  const minutes = Math.ceil(left / MINUTE);
  const seconds = Math.ceil(left / 1000);
  const last = minutes <= 1 ? 1 : minutes <= 5 ? 5 : null;
  return (
    <div>
      <p role="status" className="sr-only">
        {left > 0 && last ? t.order.minutesLeft(last) : ""}
      </p>
      {left > 0 ? (
        <>
          <p className="sr-only">{t.order.minutesLeft(minutes)}</p>
          <p aria-hidden="true" className="flex items-baseline gap-2.5">
            {t.order.timeLeft}
            <span className={`sign text-4xl tabular-nums ${minutes <= 1 ? "text-danger" : ""}`}>
              {Math.floor(seconds / 60)}:{String(seconds % 60).padStart(2, "0")}
            </span>
          </p>
        </>
      ) : (
        <p>{t.order.timeUp}</p>
      )}
    </div>
  );
}

export function OrderScreen({
  initial,
  now,
  paymentId,
  ...actions
}: {
  initial: OrderView;
  /** When the server made this page. */
  now: number;
  /** From the address the payment service came back to. The server checks it. */
  paymentId?: string;
} & OrderActions) {
  const t = useT();
  const router = useRouter();
  const { order, paying, error, simulate } = useOrder(initial, actions, paymentId);
  const { status, store } = order;
  const pending = status === "pending";
  const [openedAt] = useState(now);
  const left = useTimeLeft(order.expiresAt, openedAt, pending);
  const { title, text, card } = look(t, order);

  // The buttons of the last state are gone, so the focus goes to the new one and it is read aloud.
  const heading = useRef<HTMLHeadingElement>(null);
  const state = `${status} ${order.refundPending}`;
  const shown = useRef(state);
  useEffect(() => {
    if (shown.current !== state) heading.current?.focus();
    shown.current = state;
  }, [state]);

  const back = (label: string, className: string) => (
    <Link
      href={`/s/${store.slug}`}
      className={className}
      onClick={(event) => {
        if (event.metaKey || event.ctrlKey || event.shiftKey) return;
        event.preventDefault();
        router.push(storeHref(store.slug, order.id));
      }}
    >
      {label}
    </Link>
  );

  let action: ReactNode = null;
  if (pending && left > 0) {
    action = order.isSimulation ? (
      <section aria-labelledby="simulation" className="border-3 border-dashed border-ink p-4">
        <h2 id="simulation" className="sign text-2xl">
          {t.order.simTitle}
        </h2>
        <p className="mt-1">{t.order.simText}</p>
        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          <button type="button" className="btn btn-green" aria-disabled={paying !== null} onClick={() => simulate("approve")}>
            {paying === "approve" ? t.order.working : t.order.approve}
          </button>
          <button type="button" className="btn btn-line" aria-disabled={paying !== null} onClick={() => simulate("reject")}>
            {paying === "reject" ? t.order.working : t.order.decline}
          </button>
        </div>
      </section>
    ) : order.checkoutUrl ? (
      <a href={order.checkoutUrl} className="btn w-full">
        {t.order.continue}
      </a>
    ) : null;
  } else if (status === "paid") {
    const message = t.order.message({
      store: store.name,
      order: orderNumber(order.id),
      product: order.productName,
      size: order.size,
      price: formatPrice(order.price, order.currency),
    });
    action = (
      <div>
        <a
          href={`https://wa.me/${store.whatsapp}?text=${encodeURIComponent(message)}`}
          target="_blank"
          rel="noopener noreferrer"
          className="btn btn-green w-full"
        >
          <ChatIcon />
          {t.order.write}
        </a>
        <p className="mt-3">{t.order.keep}</p>
      </div>
    );
  } else if (status === "rejected" || (status === "expired" && !order.refundPending)) {
    action = back(t.order.again, "btn w-full");
  }

  return (
    <div className="flex min-h-dvh flex-col">
      <header className="on-blue">
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-3 px-4 py-2 md:py-3">
          <p className="sign min-w-0 text-xl [overflow-wrap:anywhere] md:text-2xl">{store.name}</p>
          <Prefs className="-mr-3" />
        </div>
      </header>
      <main className="mx-auto grid w-full max-w-5xl flex-1 content-start gap-5 px-4 py-6 md:grid-cols-2 md:gap-x-12 md:py-12">
        <div className="md:col-start-2">
          <h1 ref={heading} tabIndex={-1} className="outline-none">
            <span className={`sign cut inline-block -rotate-1 px-5 pt-3 pb-4 text-3xl md:text-4xl ${card}`}>{title}</span>
          </h1>
          <p className="mt-3 text-lg">{text}</p>
          {pending ? (
            <div className="mt-3">
              <Countdown left={left} />
            </div>
          ) : null}
        </div>
        <div className="md:col-start-1 md:row-span-3 md:row-start-1">
          <Ticket order={order} />
        </div>
        <div className="flex flex-col gap-4 md:col-start-2">
          <div role="alert">{error ? <p className="font-bold text-danger">{errorText(t, error)}</p> : null}</div>
          {action}
          <p className="font-bold">{t.pay.test}</p>
          {back(t.order.toStore, "btn-text self-start")}
        </div>
      </main>
      <footer className="mx-auto w-full max-w-5xl px-4 pb-6 text-soft">
        <p className="flex flex-wrap items-center gap-x-3 gap-y-1 border-t-2 border-ink pt-3">
          {t.catalog.footer} <Logo className="h-8" />
        </p>
      </footer>
    </div>
  );
}
