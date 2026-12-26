import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { adjustStock, deleteProduct, saveProduct, setProductStatus } from "@/lib/server/actions/products";
import { sellUnit, undoSale } from "@/lib/server/actions/sales";
import { getDashboard, getProduct, listSales } from "@/lib/server/queries";
import type { Result } from "@/lib/shared/result";
import type { SalesPeriod } from "@/lib/shared/types";
import * as app from "./helpers/app";
import { withJar } from "./helpers/next";

vi.mock("next/headers", async () => (await import("./helpers/next")).headersMock);
vi.mock("next/cache", async () => (await import("./helpers/next")).cacheMock);

let alice: app.Seller;
let bob: app.Seller;

beforeAll(async () => {
  [alice, bob] = [await app.createSeller(), await app.createSeller()];
});
beforeEach(async () => {
  await app.admin.from("sales").delete().in("store_id", [alice.store.id, bob.store.id]);
  await app.admin.from("products").delete().in("store_id", [alice.store.id, bob.store.id]);
});
afterAll(app.cleanup);

async function garment(seller: app.Seller, quantity = 3) {
  const { productId } = await app.upload(seller.jar);
  const product = await app.publish(seller, productId, quantity);
  return { productId, variantId: product.variants[0].id, imageId: product.images[0].id };
}

const sell = (seller: app.Seller, variantId: string, saleId: string = randomUUID()) =>
  seller.run(() => sellUnit({ saleId, variantId }));
const undo = (seller: app.Seller, saleId: string) => seller.run(() => undoSale({ saleId }));
const dashboard = async (seller: app.Seller) => app.unwrap(await seller.run(() => getDashboard()));
const sales = async (seller: app.Seller, period: SalesPeriod = "30d") =>
  app.unwrap(await seller.run(() => listSales(period)));
const stockOf = async (variantId: string) =>
  (await app.admin.from("product_variants").select("quantity").eq("id", variantId).maybeSingle()).data?.quantity;
const salesCount = async (seller: app.Seller) =>
  (await app.admin.from("sales").select("*", { count: "exact", head: true }).eq("store_id", seller.store.id)).count;

const edit = (productId: string, name: string, price: number, size = "M") => ({
  productId,
  name,
  category: "shirt" as const,
  color: null,
  price,
  showCutout: false,
  showOnModel: false,
  variants: [{ size, quantity: 1 }],
});

/** Holds the size locked until `count` database sessions of `call` are waiting. */
async function contend<T>(variantId: string, call: string, count: number, start: () => Promise<T>): Promise<T> {
  const release = await app.lockVariant(variantId);
  const work = start();
  let waiting = 0;
  for (let i = 0; i < 100 && waiting < count; i++) {
    await new Promise((resolve) => setTimeout(resolve, 100));
    waiting = Number(
      app.sql(`select count(*) from pg_stat_activity where wait_event_type = 'Lock' and query ilike '%${call}%'`),
    );
  }
  await release();
  const result = await work;
  expect(waiting).toBeGreaterThanOrEqual(count);
  return result;
}

describe("selling a unit", () => {
  it("lowers the stock and records name, size and price once, however often it is retried", async () => {
    const { productId, variantId, imageId } = await garment(alice, 3);
    const saleId = randomUUID();
    expect(await sell(alice, variantId, saleId)).toEqual({ ok: true, data: { quantity: 2 } });
    expect(await sell(alice, variantId, saleId)).toEqual({ ok: true, data: { quantity: 2 } });
    expect((await sales(alice)).sales).toEqual([
      { id: saleId, productId, name: "Linen shirt", size: "M", price: 59.9, soldAt: expect.any(String), imageId,
        channel: "manual" },
    ]);
    expect(await stockOf(variantId)).toBe(2);
  });

  it("answers a retry of the last unit instead of OUT_OF_STOCK", async () => {
    const { variantId } = await garment(alice, 1);
    const saleId = randomUUID();
    expect(app.unwrap(await sell(alice, variantId, saleId)).quantity).toBe(0);
    expect(app.unwrap(await sell(alice, variantId, saleId)).quantity).toBe(0);
    expect(app.codeOf(await sell(alice, variantId))).toBe("OUT_OF_STOCK");
  });

  it("refuses the same id for another size, a draft, and unknown sizes", async () => {
    const first = await garment(alice);
    const second = await garment(alice);
    const saleId = randomUUID();
    app.unwrap(await sell(alice, first.variantId, saleId));
    expect(app.codeOf(await sell(alice, second.variantId, saleId))).toBe("NOT_FOUND");
    expect(await stockOf(second.variantId)).toBe(3);

    const { productId } = await app.upload(alice.jar);
    const draft = app.unwrap(await alice.run(() => saveProduct(edit(productId, "Draft", 10), "save")));
    expect(app.codeOf(await sell(alice, draft.variants[0].id))).toBe("PRODUCT_INCOMPLETE");
    expect(app.codeOf(await sell(alice, randomUUID()))).toBe("NOT_FOUND");
    expect(app.codeOf(await sell(alice, "nope"))).toBe("VALIDATION");
    expect(await salesCount(alice)).toBe(1);
  });

  it("gives the last unit to only one of two simultaneous sales", async () => {
    const { variantId } = await garment(alice, 1);
    const results = await contend(variantId, "sell_unit", 2, () =>
      Promise.all([sell(alice, variantId), sell(alice, variantId)]),
    );
    expect(results.map(app.codeOf).sort()).toEqual(["OK", "OUT_OF_STOCK"]);
    expect(await stockOf(variantId)).toBe(0);
    expect(await salesCount(alice)).toBe(1);
  });

  it.each([1, 3])("sells once when the same id arrives twice at the same time (%i in stock)", async (quantity) => {
    const { variantId } = await garment(alice, quantity);
    const saleId = randomUUID();
    const results = await contend(variantId, "sell_unit", 2, () =>
      Promise.all([sell(alice, variantId, saleId), sell(alice, variantId, saleId)]),
    );
    expect(results).toEqual(Array(2).fill({ ok: true, data: { quantity: quantity - 1 } }));
    expect(await salesCount(alice)).toBe(1);
  });

  it("keeps the history when the garment is edited or deleted", async () => {
    const { productId, variantId, imageId } = await garment(alice);
    const saleId = randomUUID();
    app.unwrap(await sell(alice, variantId, saleId));
    app.unwrap(await alice.run(() => saveProduct(edit(productId, "Renamed", 1), "save")));
    expect((await sales(alice)).sales[0]).toMatchObject({ name: "Linen shirt", price: 59.9, imageId });

    app.unwrap(await alice.run(() => deleteProduct(productId)));
    expect((await sales(alice)).sales).toEqual([
      expect.objectContaining({ id: saleId, productId: null, imageId: null, name: "Linen shirt", price: 59.9 }),
    ]);
    expect((await dashboard(alice)).recentSales).toHaveLength(1);
  });
});

describe("undoing a sale", () => {
  it("gives the unit back once", async () => {
    const { variantId } = await garment(alice, 3);
    const saleId = randomUUID();
    app.unwrap(await sell(alice, variantId, saleId));
    expect(await undo(alice, saleId)).toEqual({ ok: true, data: { quantity: 3 } });
    expect(app.codeOf(await undo(alice, saleId))).toBe("NOT_FOUND");
    expect(await stockOf(variantId)).toBe(3);
    expect(await salesCount(alice)).toBe(0);
  });

  it("adds one unit when two undos arrive at the same time", async () => {
    const { variantId } = await garment(alice, 3);
    const saleId = randomUUID();
    app.unwrap(await sell(alice, variantId, saleId));
    const results = await contend(variantId, "undo_sale", 2, () =>
      Promise.all([undo(alice, saleId), undo(alice, saleId)]),
    );
    expect(results.map(app.codeOf).sort()).toEqual(["NOT_FOUND", "OK"]);
    expect(await stockOf(variantId)).toBe(3);
  });

  it("removes the sale and leaves a full size at 9999", async () => {
    const { variantId } = await garment(alice, 9999);
    const saleId = randomUUID();
    app.unwrap(await sell(alice, variantId, saleId));
    app.unwrap(await alice.run(() => adjustStock({ variantId, delta: 1 })));
    expect(app.unwrap(await undo(alice, saleId)).quantity).toBe(9999);
    expect(await salesCount(alice)).toBe(0);
  });

  it("removes the sale and answers null when the size or the garment is gone", async () => {
    const first = await garment(alice);
    const second = await garment(alice);
    const [removedSize, removedGarment] = [randomUUID(), randomUUID()];
    app.unwrap(await sell(alice, first.variantId, removedSize));
    app.unwrap(await sell(alice, second.variantId, removedGarment));
    app.unwrap(await alice.run(() => saveProduct(edit(first.productId, "Linen shirt", 10, "L"), "save")));
    app.unwrap(await alice.run(() => deleteProduct(second.productId)));

    expect(await undo(alice, removedSize)).toEqual({ ok: true, data: { quantity: null } });
    expect(await undo(alice, removedGarment)).toEqual({ ok: true, data: { quantity: null } });
    expect(await salesCount(alice)).toBe(0);
    const product = app.unwrap(await alice.run(() => getProduct(first.productId)));
    expect(product.variants.map((v) => [v.size, v.quantity])).toEqual([["L", 1]]);
  });
});

describe("sales next to editing and deleting", () => {
  it("never deadlocks", async () => {
    for (let round = 0; round < 8; round++) {
      const { productId, variantId } = await garment(alice, 5);
      const sold = randomUUID();
      app.unwrap(await sell(alice, variantId, sold));
      const results = await Promise.all([
        sell(alice, variantId),
        undo(alice, sold),
        alice.run(() => saveProduct(edit(productId, "Edited", 10, round % 2 ? "M" : "L"), "save")),
        alice.run<Result<unknown>>(() => (round % 4 < 2 ? deleteProduct(productId) : adjustStock({ variantId, delta: 1 }))),
      ]);
      // A deadlock would surface as INTERNAL; losing to a removal is NOT_FOUND.
      for (const code of results.map(app.codeOf)) expect(["OK", "NOT_FOUND"]).toContain(code);
    }
  }, 60_000);
});

describe("another seller", () => {
  it("cannot sell, undo, reuse or read a sale", async () => {
    const mine = await garment(alice, 3);
    const theirs = await garment(bob, 3);
    const saleId = randomUUID();
    app.unwrap(await sell(alice, mine.variantId, saleId));

    expect(app.codeOf(await sell(bob, mine.variantId))).toBe("NOT_FOUND");
    expect(app.codeOf(await sell(bob, mine.variantId, saleId))).toBe("NOT_FOUND");
    expect(app.codeOf(await sell(bob, theirs.variantId, saleId))).toBe("NOT_FOUND");
    expect(app.codeOf(await undo(bob, saleId))).toBe("NOT_FOUND");
    expect(await stockOf(mine.variantId)).toBe(2);
    expect(await stockOf(theirs.variantId)).toBe(3);
    expect(await salesCount(alice)).toBe(1);
    expect(await salesCount(bob)).toBe(0);

    expect((await bob.rest.from("sales").select("*")).data).toEqual([]);
    expect((await alice.rest.from("sales").select("id")).data).toEqual([{ id: saleId }]);
    expect((await sales(bob)).sales).toEqual([]);
    const seen = await dashboard(bob);
    expect(seen.recentSales).toEqual([]);
    expect(seen.week).toEqual({ units: 0, amount: 0 });
    expect(seen.recentProducts.map((p) => p.id)).toEqual([theirs.productId]);
  });

  it("cannot write sales directly, not even the owner", async () => {
    const { variantId } = await garment(alice);
    const saleId = randomUUID();
    app.unwrap(await sell(alice, variantId, saleId));
    for (const client of [alice.rest, bob.rest]) {
      const row = { id: randomUUID(), store_id: alice.store.id, name: "x", size: "M", price: 1 };
      expect((await client.from("sales").insert(row)).error?.code).toBe("42501");
      expect((await client.from("sales").update({ price: 1 }).eq("id", saleId)).error?.code).toBe("42501");
      expect((await client.from("sales").delete().eq("id", saleId)).error?.code).toBe("42501");
    }
    expect(await salesCount(alice)).toBe(1);
  });

  it("leaves nothing open to anonymous or signed out callers", async () => {
    const anon = app.restClient();
    const attempts = await Promise.all([
      anon.rpc("sell_unit", { p_sale_id: randomUUID(), p_variant_id: randomUUID() }),
      anon.rpc("undo_sale", { p_sale_id: randomUUID() }),
      anon.rpc("list_sales", { p_period: "7d" }),
      anon.rpc("get_dashboard"),
      anon.from("sales").select("*"),
    ]);
    for (const { error } of attempts) expect(error?.code).toBe("42501");

    const out = <T>(work: () => Promise<T>) => withJar(new Map(), work);
    const id = randomUUID();
    expect(app.codeOf(await out(() => sellUnit({ saleId: id, variantId: id })))).toBe("UNAUTHENTICATED");
    expect(app.codeOf(await out(() => undoSale({ saleId: id })))).toBe("UNAUTHENTICATED");
    expect(app.codeOf(await out(() => getDashboard()))).toBe("UNAUTHENTICATED");
    expect(app.codeOf(await out(() => listSales("7d")))).toBe("UNAUTHENTICATED");
  });
});

describe("dashboard and sales totals", () => {
  // Lima is UTC-5 all year, so its midnight is 05:00 UTC.
  const limaDay = (back: number) =>
    app.sql(`select ((now() at time zone 'America/Lima')::date - ${back})::text`);
  const midnight = (back: number) => Date.parse(`${limaDay(back)}T05:00:00Z`);
  const insert = async (times: number[], price = 10) => {
    const rows = times.map((time) => ({
      id: randomUUID(), store_id: alice.store.id, name: "Past", size: "M", price,
      sold_at: new Date(time).toISOString(),
    }));
    expect((await app.admin.from("sales").insert(rows)).error).toBeNull();
  };

  it("starts empty", async () => {
    const empty = await dashboard(alice);
    expect(empty).toMatchObject({
      today: { units: 0, amount: 0 },
      week: { units: 0, amount: 0 },
      stock: { units: 0, garments: 0 },
      low: { count: 0, items: [] },
      recentSales: [],
      recentProducts: [],
      steps: { hasGarment: false, hasPublished: false },
    });
    expect(empty.days.map((d) => d.date)).toEqual([6, 5, 4, 3, 2, 1, 0].map(limaDay));
    expect(await sales(alice, "today")).toEqual({
      period: "today", total: { units: 0, amount: 0 }, sales: [], truncated: false,
    });
  });

  it("splits days at midnight in Lima", async () => {
    await insert([midnight(0)], 1);
    await insert([midnight(0) - 1000], 2);
    await insert([midnight(6)], 4);
    await insert([midnight(6) - 1000], 8);
    await insert([midnight(29)], 16);
    await insert([midnight(29) - 1000], 32);

    const data = await dashboard(alice);
    expect(data.today).toEqual({ units: 1, amount: 1 });
    expect(data.week).toEqual({ units: 3, amount: 7 });
    expect(data.days.map((d) => d.amount)).toEqual([4, 0, 0, 0, 0, 2, 1]);
    expect(data.recentSales.map((s) => s.price)).toEqual([1, 2, 4, 8, 16]);
    expect((await sales(alice, "today")).total).toEqual({ units: 1, amount: 1 });
    expect((await sales(alice, "7d")).total).toEqual({ units: 3, amount: 7 });
    expect((await sales(alice, "30d")).total).toEqual({ units: 5, amount: 31 });
    expect((await sales(alice, "30d")).sales.map((s) => s.price)).toEqual([1, 2, 4, 8, 16]);
  });

  it("totals the whole period when the list is cut at 200", async () => {
    await insert(Array.from({ length: 201 }, () => Date.now() - 1000), 0.1);
    const page = await sales(alice, "7d");
    expect(page.total).toEqual({ units: 201, amount: 20.1 });
    expect(page.sales).toHaveLength(200);
    expect(page.truncated).toBe(true);
  });

  it("counts stock, sizes running out and recent garments", async () => {
    const low = await garment(alice, 1);
    const hidden = await garment(alice, 1);
    app.unwrap(await alice.run(() => setProductStatus({ productId: hidden.productId, status: "hidden" })));
    const plenty = await garment(alice, 7);
    const drafts: string[] = [];
    for (let i = 0; i < 4; i++) drafts.push((await app.upload(alice.jar)).productId);
    app.unwrap(await alice.run(() => saveProduct(edit(drafts[3], "Draft", 10), "save")));

    const data = await dashboard(alice);
    expect(data.stock).toEqual({ units: 9, garments: 3 });
    expect(data.low).toEqual({
      count: 1,
      items: [
        {
          productId: low.productId, variantId: low.variantId, name: "Linen shirt",
          size: "M", quantity: 1, imageId: low.imageId,
        },
      ],
    });
    expect(data.recentProducts.map((p) => p.id)).toEqual([
      ...[...drafts].reverse(), plenty.productId, hidden.productId,
    ]);
    // Same shape as everywhere else in the app.
    expect(data.recentProducts[4]).toEqual(app.unwrap(await alice.run(() => getProduct(plenty.productId))));
    expect(data.steps).toEqual({ hasGarment: true, hasPublished: true });
  });

  it("shows at most 5 sizes running out, in size order within a garment", async () => {
    const { productId } = await app.upload(alice.jar);
    const sizes = ["XS", "S", "M", "L", "XL", "XXL"];
    app.unwrap(
      await alice.run(() =>
        saveProduct(
          { ...edit(productId, "Many", 10), variants: sizes.map((size) => ({ size, quantity: 1 })) },
          "publish",
        ),
      ),
    );
    const { low } = await dashboard(alice);
    expect(low.count).toBe(6);
    expect(low.items).toHaveLength(5);
    const shown = low.items.map((i) => i.size);
    expect(shown).toEqual(sizes.filter((size) => shown.includes(size)));
  });

  it("tells an account without a store to create one", async () => {
    const jar = new Map<string, string>();
    const { signUp } = await import("@/lib/server/actions/auth");
    const email = `nostore-${randomUUID()}@example.test`;
    app.unwrap(await withJar(jar, () => signUp({ email, password: randomUUID() })));
    expect(app.codeOf(await withJar(jar, () => getDashboard()))).toBe("STORE_REQUIRED");
    expect(app.codeOf(await withJar(jar, () => listSales("7d")))).toBe("STORE_REQUIRED");
    const { data } = await app.admin.auth.admin.listUsers({ perPage: 1000 });
    const user = data.users.find((u) => u.email === email);
    if (user) await app.admin.auth.admin.deleteUser(user.id);
  });
});
