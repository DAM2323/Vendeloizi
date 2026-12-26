"use client";

import { useEffect, useState } from "react";
import type { AppError, Result } from "@/lib/shared/result";
import type { MockPaymentInput, OrderRefInput } from "@/lib/shared/schemas";
import type { OrderView } from "@/lib/shared/types";
import { run } from "@/components/ui/client";

export type OrderActions = {
  refreshOrder: (input: OrderRefInput) => Promise<Result<OrderView>>;
  confirmMockOrder: (input: MockPaymentInput) => Promise<Result<OrderView>>;
};

const POLL_MS = 5000;

/** Something can still change without the customer doing anything here. */
const waits = (order: OrderView) => order.status === "pending" || order.refundPending;

export function useOrder(initial: OrderView, actions: OrderActions, paymentId?: string) {
  const [order, setOrder] = useState(initial);
  const [paying, setPaying] = useState<MockPaymentInput["outcome"] | null>(null);
  const [error, setError] = useState<AppError | null>(null);
  const { refreshOrder, confirmMockOrder } = actions;
  const { id } = order;
  const { slug } = order.store;
  const waiting = waits(order);

  useEffect(() => {
    if (!waiting) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let asking = false;
    let over = false;
    const plan = () => {
      clearTimeout(timer);
      if (!over && !document.hidden) timer = setTimeout(ask, POLL_MS);
    };
    async function ask() {
      if (asking) return;
      asking = true;
      const result = await run(() => refreshOrder({ slug, orderId: id, paymentId }));
      asking = false;
      if (over) return;
      if (result.ok) setOrder(result.data);
      plan();
    }
    const seen = () => {
      clearTimeout(timer);
      if (!document.hidden) void ask();
    };
    plan();
    document.addEventListener("visibilitychange", seen);
    return () => {
      over = true;
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", seen);
    };
  }, [waiting, id, slug, paymentId, refreshOrder]);

  async function simulate(outcome: MockPaymentInput["outcome"]) {
    if (paying) return;
    setPaying(outcome);
    setError(null);
    const result = await run(() => confirmMockOrder({ slug, orderId: id, outcome }));
    if (result.ok) setOrder(result.data);
    else setError(result.error);
    setPaying(null);
  }

  return { order, paying, error, simulate };
}

/** Milliseconds left by the clock of the server, because the one of the phone may be wrong. */
export function useTimeLeft(expiresAt: string, serverNow: number, running: boolean): number {
  const [passed, setPassed] = useState(0);
  useEffect(() => {
    if (!running) return;
    // performance.now stops on some phones while they sleep; Date.now does not.
    const start = Date.now();
    const timer = setInterval(() => setPassed(Date.now() - start), 1000);
    return () => clearInterval(timer);
  }, [running]);
  return Math.max(0, Date.parse(expiresAt) - serverNow - passed);
}
