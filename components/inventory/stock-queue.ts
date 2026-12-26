import type { AppError, Result } from "@/lib/shared/result";

export type StockTarget = { variantId: string; size: string; name: string };
export type StockChange =
  | { kind: "sell"; saleId: string }
  | { kind: "undo"; saleId: string }
  | { kind: "add"; units: number };
type Entry = { base: number; queue: StockChange[]; busy: boolean };

/** quantity is null when the size is gone: the refresh after the last change brings the truth. */
export type SendChange = (variantId: string, change: StockChange) => Promise<Result<{ quantity: number | null }>>;
export type QueueHandlers = {
  send: SendChange;
  onQuantity: (variantId: string, quantity: number) => void;
  onProblem: (target: StockTarget, error: AppError) => void;
  onLoggedOut: () => void;
  onIdle: () => void;
};

const RETRY_MS = 800;
const deltaOf = (change: StockChange) => (change.kind === "add" ? change.units : change.kind === "undo" ? 1 : -1);
const total = (entry: Entry) => entry.base + entry.queue.reduce((sum, change) => sum + deltaOf(change), 0);

/** Sends the changes of each size one by one, so fast taps are never lost and the server quantity always wins. */
export class StockQueue {
  private entries = new Map<string, Entry>();
  constructor(
    private handlers: () => QueueHandlers,
    private retryMs = RETRY_MS,
  ) {}

  /** `displayed` is the quantity on screen, used when nothing is waiting for that size. False: refused. */
  push(target: StockTarget, displayed: number, change: StockChange): boolean {
    const entry = this.entries.get(target.variantId) ?? { base: displayed, queue: [], busy: false };
    if (total(entry) + deltaOf(change) < 0) return false;
    this.entries.set(target.variantId, entry);
    // The first one is already on its way. Undoing a tap that was not sent yet simply removes it.
    const waiting =
      change.kind === "undo"
        ? entry.queue.findIndex((item, index) => index > 0 && item.kind === "sell" && item.saleId === change.saleId)
        : -1;
    if (waiting > 0) entry.queue.splice(waiting, 1);
    else entry.queue.push(change);
    this.handlers().onQuantity(target.variantId, total(entry));
    void this.pump(target, entry);
    return true;
  }

  /** The id of a sale makes it safe to send it again when the answer was lost. Adding has no id. */
  private async send(variantId: string, change: StockChange) {
    const first = await this.handlers().send(variantId, change);
    if (first.ok || first.error.code !== "INTERNAL" || change.kind === "add") return first;
    await new Promise((resolve) => setTimeout(resolve, this.retryMs));
    const second = await this.handlers().send(variantId, change);
    const undoneBefore = !second.ok && second.error.code === "NOT_FOUND" && change.kind === "undo";
    return undoneBefore ? { ok: true as const, data: { quantity: null } } : second;
  }

  private async pump(target: StockTarget, entry: Entry) {
    if (entry.busy) return;
    entry.busy = true;
    while (entry.queue.length > 0) {
      const change = entry.queue[0];
      const result = await this.send(target.variantId, change);
      entry.queue.shift();
      if (result.ok) {
        entry.base = result.data.quantity ?? entry.base + deltaOf(change);
      } else if (result.error.code === "UNAUTHENTICATED") {
        entry.queue = [];
        this.handlers().onLoggedOut();
      } else {
        const reserved = result.error.code === "UNIT_RESERVED"; // held by a customer who is paying online
        if (reserved || result.error.code === "OUT_OF_STOCK") {
          if (!reserved) entry.base = 0;
          // The undo of a sale that never happened must not be sent. Earlier sales can still be undone.
          const never = new Set([change, ...entry.queue].flatMap((c) => (c.kind === "sell" ? [c.saleId] : [])));
          entry.queue = entry.queue.filter((c) => c.kind === "add" || (c.kind === "undo" && !never.has(c.saleId)));
        } else {
          entry.queue = [];
        }
        this.handlers().onProblem(target, result.error);
      }
      this.handlers().onQuantity(target.variantId, total(entry));
    }
    this.entries.delete(target.variantId);
    if (this.entries.size === 0) this.handlers().onIdle();
  }
}
