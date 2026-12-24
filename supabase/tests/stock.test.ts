import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { adjustStock } from "@/lib/server/actions/products";
import { sellUnit } from "@/lib/server/actions/sales";
import * as app from "./helpers/app";

vi.mock("next/headers", async () => (await import("./helpers/next")).headersMock);
vi.mock("next/cache", async () => (await import("./helpers/next")).cacheMock);

let seller: app.Seller;
let variantId: string;

beforeAll(async () => {
  seller = await app.createSeller();
  const { productId } = await app.upload(seller.jar);
  variantId = (await app.publish(seller, productId, 10)).variants[0].id;
});
afterAll(app.cleanup);

const quantity = async () =>
  (await app.admin.from("product_variants").select("quantity").eq("id", variantId).single()).data!.quantity;

describe("25 simultaneous sales over 10 units", () => {
  it("sells exactly 10 through the app while every request waits on the same row", async () => {
    const release = await app.lockVariant(variantId);
    const sales = seller.run(() => Promise.all(Array.from({ length: 25 }, () => sellUnit({ saleId: randomUUID(), variantId }))));
    // Proof of real contention: several database sessions are blocked on the locked row at once.
    let waiting = 0;
    for (let i = 0; i < 100 && waiting < 5; i++) {
      await new Promise((resolve) => setTimeout(resolve, 100));
      waiting = Number(
        app.sql("select count(*) from pg_stat_activity where wait_event_type = 'Lock' and query ilike '%sell_unit%'"),
      );
    }
    await release();
    const results = await sales;

    expect(waiting).toBeGreaterThanOrEqual(5);
    const codes = results.map(app.codeOf);
    expect(codes.filter((c) => c === "OK")).toHaveLength(10);
    expect(codes.filter((c) => c === "OUT_OF_STOCK")).toHaveLength(15);
    expect(results.flatMap((r) => (r.ok ? [r.data.quantity] : [])).sort((a, b) => a - b)).toEqual([
      0, 1, 2, 3, 4, 5, 6, 7, 8, 9,
    ]);
    expect(await quantity()).toBe(0);
    const { count } = await app.admin.from("sales").select("*", { count: "exact", head: true }).eq("variant_id", variantId);
    expect(count).toBe(10);
  });

  it("gives the same outcome against the database API", async () => {
    app.unwrap(await seller.run(() => adjustStock({ variantId, delta: 10 })));
    const results = await Promise.all(
      Array.from({ length: 25 }, () => seller.rest.rpc("adjust_stock", { p_variant_id: variantId, p_delta: -1 })),
    );
    expect(results.filter((r) => !r.error)).toHaveLength(10);
    expect(results.filter((r) => r.error?.message === "OUT_OF_STOCK")).toHaveLength(15);
    expect(await quantity()).toBe(0);
  });

  it("rejects absurd adjustments and direct negative writes", async () => {
    expect(app.codeOf(await seller.run(() => adjustStock({ variantId, delta: 0 })))).toBe("VALIDATION");
    // The action only adds; units leave through a sale.
    expect(app.codeOf(await seller.run(() => adjustStock({ variantId, delta: -1 })))).toBe("VALIDATION");
    expect(app.codeOf(await seller.run(() => sellUnit({ saleId: randomUUID(), variantId })))).toBe("OUT_OF_STOCK");
    expect((await seller.rest.rpc("adjust_stock", { p_variant_id: variantId, p_delta: -1 })).error?.message).toBe(
      "OUT_OF_STOCK",
    );
    const negative = await seller.rest.from("product_variants").update({ quantity: -1 }).eq("id", variantId);
    expect(negative.error?.code).toBe("23514");
  });
});
