"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import type { AppError, Result } from "@/lib/shared/result";
import type { AdjustStockInput, SellUnitInput, UndoSaleInput } from "@/lib/shared/schemas";
import { run } from "@/components/ui/client";
import { newId } from "@/components/ui/new-id";
import { StockQueue, type QueueHandlers, type StockChange, type StockTarget } from "./stock-queue";

export type { StockTarget };
export type StockActions = {
  sellUnit: (input: SellUnitInput) => Promise<Result<{ quantity: number }>>;
  undoSale: (input: UndoSaleInput) => Promise<Result<{ quantity: number | null }>>;
  adjustStock: (input: AdjustStockInput) => Promise<Result<{ quantity: number }>>;
};
/** What the notice at the bottom says. */
type Notice =
  | (StockTarget & { kind: "sold"; saleIds: string[] })
  | (StockTarget & { kind: "added"; units: number })
  | (StockTarget & { kind: "problem"; error: AppError })
  | { kind: "text"; text: string };

const NOTICE_MS = 8000;

/**
 * Optimistic stock. Taps show at once and a queue sends them. `source` is the server data the quantities
 * came from: when a new version arrives, the local numbers are dropped. Not while a change or the refresh
 * after it is under way: that version may have been read before the change.
 */
export function useStock({
  source,
  actions,
  onIdle,
  onLoggedOut,
}: {
  source: unknown;
  actions: StockActions;
  onIdle: () => void;
  onLoggedOut: () => void;
}) {
  const [shown, setShown] = useState<{ source: unknown; values: Record<string, number> }>({ source, values: {} });
  const [busy, setBusy] = useState(false);
  const [refreshing, startRefresh] = useTransition();
  const held = busy || refreshing;
  const [notice, setNotice] = useState<Notice | null>(null);

  const handlers: QueueHandlers = {
    send: (variantId, change: StockChange) =>
      run<{ quantity: number | null }>(() =>
        change.kind === "sell"
          ? actions.sellUnit({ saleId: change.saleId, variantId })
          : change.kind === "undo"
            ? actions.undoSale({ saleId: change.saleId })
            : actions.adjustStock({ variantId, delta: change.units }),
      ),
    onQuantity: (variantId, value) =>
      setShown((state) => ({
        source,
        values: { ...(held || state.source === source ? state.values : {}), [variantId]: value },
      })),
    onProblem: (target, error) => setNotice({ kind: "problem", ...target, error }),
    onLoggedOut,
    onIdle: () => {
      setBusy(false);
      startRefresh(onIdle);
    },
  };
  const latest = useRef(handlers);
  useEffect(() => {
    latest.current = handlers;
  });
  const queue = useRef<StockQueue>(undefined);

  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(null), NOTICE_MS);
    return () => clearTimeout(timer);
  }, [notice]);

  function change(target: StockTarget, displayed: number, next: StockChange) {
    queue.current ??= new StockQueue(() => latest.current);
    const accepted = queue.current.push(target, displayed, next);
    if (accepted) setBusy(true);
    return accepted;
  }

  return {
    notice,
    /** Announces something that is not a change of stock, for example a garment that was hidden. */
    say: (text: string) => setNotice({ kind: "text", text }),
    quantityOf: (variantId: string, serverQuantity: number) =>
      held || shown.source === source ? (shown.values[variantId] ?? serverQuantity) : serverQuantity,
    sell(target: StockTarget, displayed: number) {
      const saleId = newId();
      if (!change(target, displayed, { kind: "sell", saleId })) return;
      setNotice((previous) => ({
        ...target,
        kind: "sold",
        saleIds:
          previous?.kind === "sold" && previous.variantId === target.variantId ? [...previous.saleIds, saleId] : [saleId],
      }));
    },
    restock(target: StockTarget, displayed: number, units: number) {
      if (change(target, displayed, { kind: "add", units })) setNotice({ ...target, kind: "added", units });
    },
    /** Takes back the last sale of the notice. `displayed` is the quantity of its size on screen. */
    undo(displayed: number) {
      if (notice?.kind !== "sold") return;
      const saleId = notice.saleIds.at(-1);
      if (!saleId) return;
      change(notice, displayed, { kind: "undo", saleId });
      setNotice(notice.saleIds.length > 1 ? { ...notice, saleIds: notice.saleIds.slice(0, -1) } : null);
    },
  };
}
export type Stock = ReturnType<typeof useStock>;
