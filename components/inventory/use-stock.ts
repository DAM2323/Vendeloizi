"use client";

import { useCallback, useEffect, useRef, useState, useTransition } from "react";
import type { Result } from "@/lib/shared/result";
import type { AdjustStockInput } from "@/lib/shared/schemas";
import { run } from "@/components/ui/client";

export type AdjustStock = (input: AdjustStockInput) => Promise<Result<{ quantity: number }>>;
export type StockTarget = { variantId: string; size: string; name: string };

type Change = { delta: number; undo?: true };
type Entry = { base: number; queue: Change[]; busy: boolean };
type LastSale = StockTarget & { count: number };

const TOAST_MS = 8000;
const total = (entry: Entry) => entry.base + entry.queue.reduce((sum, change) => sum + change.delta, 0);

/**
 * Optimistic stock. Taps show at once and are sent one by one for each size, so fast taps are never lost
 * and the server quantity always wins. `source` is the server data the quantities came from: when a new
 * version arrives, the local numbers are dropped. Not while a change or the refresh after it is under way:
 * that version may have been read before the change.
 */
export function useStock({
  source,
  adjust,
  onIdle,
  onLoggedOut,
}: {
  source: unknown;
  adjust: AdjustStock;
  onIdle: () => void;
  onLoggedOut: () => void;
}) {
  const [shown, setShown] = useState<{ source: unknown; values: Record<string, number> }>({ source, values: {} });
  const [busy, setBusy] = useState(false);
  const [refreshing, startRefresh] = useTransition();
  const held = busy || refreshing;
  const [last, setLast] = useState<LastSale | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const entries = useRef(new Map<string, Entry>());
  const latest = useRef({ source, held, adjust, onIdle, onLoggedOut });
  useEffect(() => {
    latest.current = { source, held, adjust, onIdle, onLoggedOut };
  });

  useEffect(() => {
    if (!last && !problem) return;
    const timer = setTimeout(() => {
      setLast(null);
      setProblem(null);
    }, TOAST_MS);
    return () => clearTimeout(timer);
  }, [last, problem]);

  const paint = useCallback((variantId: string, value: number) => {
    const { source: current, held: keep } = latest.current;
    setShown((state) => ({
      source: current,
      values: { ...(keep || state.source === current ? state.values : {}), [variantId]: value },
    }));
  }, []);

  const pump = useCallback(
    async (target: StockTarget, entry: Entry) => {
      if (entry.busy) return;
      entry.busy = true;
      while (entry.queue.length > 0) {
        const { delta } = entry.queue[0];
        const result = await run(() => latest.current.adjust({ variantId: target.variantId, delta }));
        entry.queue.shift();
        if (result.ok) {
          entry.base = result.data.quantity;
        } else if (result.error.code === "UNAUTHENTICATED") {
          entry.queue = [];
          latest.current.onLoggedOut();
        } else {
          if (result.error.code === "OUT_OF_STOCK") {
            entry.base = 0;
            // The undo of a sale that never happened must not add stock.
            entry.queue = entry.queue.filter((change) => change.delta > 0 && !change.undo);
            setProblem(`No units left in size ${target.size} of ${target.name}.`);
          } else {
            entry.queue = [];
            setProblem(`${result.error.message} The stock of size ${target.size} did not change.`);
          }
          setLast(null);
        }
        paint(target.variantId, total(entry));
      }
      entries.current.delete(target.variantId);
      if (entries.current.size > 0) return;
      setBusy(false);
      startRefresh(() => latest.current.onIdle());
    },
    [paint],
  );

  const change = useCallback(
    (target: StockTarget, displayed: number, next: Change) => {
      const entry = entries.current.get(target.variantId) ?? { base: displayed, queue: [], busy: false };
      if (total(entry) + next.delta < 0) return false;
      entries.current.set(target.variantId, entry);
      const tail = entry.queue.at(-1);
      // Undoing a tap that was not sent yet simply removes it.
      if (next.undo && entry.queue.length > 1 && tail?.delta === -1) entry.queue.pop();
      else entry.queue.push(next);
      setBusy(true);
      paint(target.variantId, total(entry));
      void pump(target, entry);
      return true;
    },
    [paint, pump],
  );

  const quantityOf = (variantId: string, serverQuantity: number) =>
    held || shown.source === source ? (shown.values[variantId] ?? serverQuantity) : serverQuantity;

  return {
    last,
    problem,
    quantityOf,
    sell(target: StockTarget, displayed: number) {
      setProblem(null);
      if (!change(target, displayed, { delta: -1 })) return;
      setLast((previous) => ({
        ...target,
        count: previous?.variantId === target.variantId ? previous.count + 1 : 1,
      }));
    },
    restock(target: StockTarget, displayed: number, units: number) {
      setProblem(null);
      setLast(null);
      change(target, displayed, { delta: units });
    },
    undo(displayed: number) {
      if (!last) return;
      change(last, displayed, { delta: 1, undo: true });
      setLast(last.count > 1 ? { ...last, count: last.count - 1 } : null);
    },
  };
}
