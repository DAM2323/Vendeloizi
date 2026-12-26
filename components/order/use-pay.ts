"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import type { AppError, Result } from "@/lib/shared/result";
import type { CreateOrderInput } from "@/lib/shared/schemas";
import type { CreatedOrder } from "@/lib/shared/types";
import { run } from "@/components/ui/client";
import { attemptFor, forgetAttempt } from "./attempt";

export type CreateOrder = (input: CreateOrderInput) => Promise<Result<CreatedOrder>>;

/** Holds the unit and goes to pay it. */
export function usePay(slug: string, productId: string, createOrder: CreateOrder | null) {
  const router = useRouter();
  const [paying, setPaying] = useState(false);
  const [error, setError] = useState<AppError | null>(null);
  const busy = useRef(false);

  // Coming back from the payment service, the browser can show this page exactly as it was left.
  useEffect(() => {
    const shown = (event: PageTransitionEvent) => {
      if (!event.persisted) return;
      busy.current = false;
      setPaying(false);
    };
    window.addEventListener("pageshow", shown);
    return () => window.removeEventListener("pageshow", shown);
  }, []);

  async function pay(size: string) {
    if (!createOrder || busy.current) return;
    busy.current = true;
    setPaying(true);
    setError(null);
    const ask = () => run(() => createOrder({ orderId: attemptFor(slug, productId, size), slug, productId, size }));
    let result = await ask();
    if (!result.ok && result.error.code === "ORDER_CLOSED") {
      // What this tab remembered is over: this is a new purchase.
      forgetAttempt(slug);
      result = await ask();
    }
    if (result.ok) {
      const { checkoutUrl } = result.data;
      if (checkoutUrl.startsWith("/")) router.push(checkoutUrl);
      else window.location.assign(checkoutUrl);
      return;
    }
    // INTERNAL may be a lost answer, so the same id is used again. Any other answer closes this attempt.
    if (result.error.code !== "INTERNAL") {
      forgetAttempt(slug);
      router.refresh(); // The sizes left may have changed.
    }
    setError(result.error);
    busy.current = false;
    setPaying(false);
  }

  return { pay, paying, error, clearError: () => setError(null) };
}
