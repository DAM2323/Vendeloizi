import { describe, expect, it, vi } from "vitest";
import { StockQueue, type StockChange, type StockTarget } from "../../components/inventory/stock-queue";
import { err, ok, type ErrorCode } from "../../lib/shared/result";

const M: StockTarget = { variantId: "m", size: "M", name: "Polo" };
const sell = (saleId: string): StockChange => ({ kind: "sell", saleId });
const undo = (saleId: string): StockChange => ({ kind: "undo", saleId });

/** A server with a stock of `stock`. `fail` answers instead of it while it has something to say. */
function setup(stock: number, fail: (change: StockChange, call: number) => ErrorCode | "LOST" | null = () => null) {
  const sent: string[] = [];
  const seen: number[] = [];
  const problems: string[] = [];
  const sales = new Set<string>();
  let calls = 0;
  let finish = () => {};
  const idle = new Promise<void>((resolve) => (finish = resolve));
  const loggedOut = vi.fn();
  const queue = new StockQueue(
    () => ({
      send: async (_, change) => {
        await new Promise((resolve) => setTimeout(resolve, 1));
        sent.push(change.kind === "add" ? `add ${change.units}` : `${change.kind} ${change.saleId}`);
        const failure = fail(change, ++calls);
        if (failure && failure !== "LOST") return err(failure);
        if (change.kind === "sell" && !sales.has(change.saleId)) {
          if (stock === 0) return err("OUT_OF_STOCK");
          sales.add(change.saleId);
          stock--;
        }
        if (change.kind === "undo") {
          if (!sales.delete(change.saleId)) return err("NOT_FOUND");
          stock++;
        }
        if (change.kind === "add") stock += change.units;
        return failure === "LOST" ? err("INTERNAL") : ok({ quantity: stock });
      },
      onQuantity: (_, quantity) => seen.push(quantity),
      onProblem: (_, error) => problems.push(error.code),
      onLoggedOut: loggedOut,
      onIdle: finish,
    }),
    1,
  );
  return { queue, sent, seen, problems, sales, idle, loggedOut, stock: () => stock };
}

describe("StockQueue", () => {
  it("shows fast taps at once and sends every one, in order", async () => {
    const s = setup(3);
    for (const id of ["a", "b", "c"]) expect(s.queue.push(M, 3, sell(id))).toBe(true);
    expect(s.seen).toEqual([2, 1, 0]);
    expect(s.queue.push(M, 0, sell("d"))).toBe(false);
    await s.idle;
    expect(s.sent).toEqual(["sell a", "sell b", "sell c"]);
    expect(s.stock()).toBe(0);
    expect(s.seen.at(-1)).toBe(0);
  });

  it("removes a tap that was not sent yet instead of undoing it", async () => {
    const s = setup(3);
    s.queue.push(M, 3, sell("a"));
    s.queue.push(M, 2, sell("b"));
    s.queue.push(M, 1, undo("b"));
    await s.idle;
    expect(s.sent).toEqual(["sell a"]);
    expect(s.stock()).toBe(2);
  });

  it("undoes a sale that is already on its way with its own id", async () => {
    const s = setup(1);
    s.queue.push(M, 1, sell("a"));
    s.queue.push(M, 0, undo("a"));
    await s.idle;
    expect(s.sent).toEqual(["sell a", "undo a"]);
    expect([s.stock(), s.sales.size]).toEqual([1, 0]);
  });

  it("sends a sale again with the same id when the answer is lost, and sells once", async () => {
    const s = setup(5, (_, call) => (call === 1 ? "LOST" : null));
    s.queue.push(M, 5, sell("a"));
    await s.idle;
    expect(s.sent).toEqual(["sell a", "sell a"]);
    expect([s.stock(), s.sales.size, s.problems.length]).toEqual([4, 1, 0]);
  });

  it("takes an undo that had worked as done when it is sent again", async () => {
    const s = setup(5, (_, call) => (call === 2 ? "LOST" : null));
    s.queue.push(M, 5, sell("a"));
    s.queue.push(M, 4, undo("a"));
    await s.idle;
    expect(s.problems).toEqual([]);
    expect(s.seen.at(-1)).toBe(5);
    expect(s.stock()).toBe(5);
  });

  it("never repeats added stock, because it has no id", async () => {
    const s = setup(1, () => "LOST");
    s.queue.push(M, 1, { kind: "add", units: 4 });
    await s.idle;
    expect(s.sent).toEqual(["add 4"]);
    expect(s.problems).toEqual(["INTERNAL"]);
  });

  it("when stock ran out elsewhere, drops only the undo of the sale that failed", async () => {
    const s = setup(1, (_, call) => {
      if (call === 2) for (const id of ["b", "a"]) s.queue.push(M, 1, undo(id));
      return null;
    });
    s.queue.push(M, 3, sell("a"));
    s.queue.push(M, 2, sell("b"));
    await s.idle;
    expect(s.sent).toEqual(["sell a", "sell b", "undo a"]);
    expect([s.stock(), s.sales.size]).toEqual([1, 0]);
  });

  it("when the last unit is being paid online, puts the number back and sends nothing else", async () => {
    const s = setup(2, (_, call) => (call > 1 ? "UNIT_RESERVED" : null));
    s.queue.push(M, 2, sell("a"));
    s.queue.push(M, 1, sell("b"));
    await s.idle;
    expect(s.sent).toEqual(["sell a", "sell b"]);
    expect(s.seen).toEqual([1, 0, 0, 1]);
    expect(s.problems).toEqual(["UNIT_RESERVED"]);
  });

  it("stops and reports when the session is over", async () => {
    const s = setup(3, () => "UNAUTHENTICATED");
    s.queue.push(M, 3, sell("a"));
    s.queue.push(M, 2, sell("b"));
    await s.idle;
    expect(s.sent).toEqual(["sell a"]);
    expect(s.loggedOut).toHaveBeenCalledOnce();
  });
});
