import { createHmac, randomUUID } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { POST as webhookRoute } from "@/app/api/payments/webhook/route";
import { confirmMockOrder, createOrder, refreshOrder } from "@/lib/server/actions/orders";
import { sellUnit, undoSale } from "@/lib/server/actions/sales";
import { deleteProduct } from "@/lib/server/actions/products";
import { getDashboard, getOrder, getPaymentOffer, getPublicCatalog, listSales } from "@/lib/server/queries";
import { forgetVerifiedAccounts } from "@/lib/payments/mercadopago";
import * as app from "./helpers/app";
import { withJar } from "./helpers/next";

vi.mock("next/headers", async () => (await import("./helpers/next")).headersMock);
vi.mock("next/cache", async () => (await import("./helpers/next")).cacheMock);

const TOKEN = "APP_USR-fake-token-for-tests";
const SECRET = "fake-webhook-secret";
const saved = { ...process.env };

let shop: app.Seller; // plays the demo store
let other: app.Seller;

// A stand-in for api.mercadopago.com. Everything else reaches the local Supabase.
type Payment = {
  id: string; status: string; transaction_amount: number; currency_id: string;
  external_reference: string; date_created: string;
};
const mp = {
  tags: ["normal", "test_user"],
  payments: new Map<string, Payment>(),
  refunds: [] as { paymentId: string; key: string | null }[],
  preferences: [] as { body: Record<string, unknown>; key: string | null }[],
  refundFails: false,
  preferenceFails: false,
  calls: 0,
};
const realFetch = globalThis.fetch;
const json = (body: unknown, status = 200) => Response.json(body, { status });

async function fakeFetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  const url = new URL(input instanceof Request ? input.url : input);
  if (url.hostname !== "api.mercadopago.com") return realFetch(input, init);
  mp.calls++;
  expect(new Headers(init?.headers).get("authorization")).toBe(`Bearer ${TOKEN}`);
  expect(init?.signal).toBeDefined();
  const key = new Headers(init?.headers).get("x-idempotency-key");
  if (url.pathname === "/users/me") return json({ tags: mp.tags });
  if (url.pathname === "/checkout/preferences") {
    if (mp.preferenceFails) return json({}, 500);
    mp.preferences.push({ body: JSON.parse(String(init?.body)), key });
    return json({ init_point: `https://www.mercadopago.com.pe/checkout/v1/redirect?pref_id=${key}` }, 201);
  }
  if (url.pathname === "/v1/payments/search") {
    const reference = url.searchParams.get("external_reference");
    return json({ results: [...mp.payments.values()].filter((p) => p.external_reference === reference) });
  }
  const [, id, refunds] = url.pathname.match(/^\/v1\/payments\/(\d+)(\/refunds)?$/) ?? [];
  const payment = mp.payments.get(id);
  if (!payment) return json({}, 404);
  if (!refunds) return json(payment);
  if (mp.refundFails) return json({}, 500);
  mp.refunds.push({ paymentId: id, key });
  payment.status = "refunded";
  return json({ id: 1 }, 201);
}

beforeAll(async () => {
  [shop, other] = [await app.createSeller(), await app.createSeller()];
  vi.stubGlobal("fetch", fakeFetch);
});
beforeEach(async () => {
  const stores = [shop.store.id, other.store.id];
  await app.admin.from("orders").delete().in("store_id", stores);
  await app.admin.from("sales").delete().in("store_id", stores);
  await app.admin.from("products").delete().in("store_id", stores);
  process.env.DEMO_STORE_SLUG = shop.store.slug;
  process.env.APP_URL = "https://shop.example.test";
  provider("mock");
  Object.assign(mp, { tags: ["normal", "test_user"], refundFails: false, preferenceFails: false, calls: 0 });
  mp.payments.clear();
  mp.refunds.length = 0;
  mp.preferences.length = 0;
});
afterAll(async () => {
  vi.unstubAllGlobals();
  process.env = saved;
  await app.cleanup();
});

function provider(name: "mock" | "mercadopago" | "off" | undefined) {
  if (name === undefined) delete process.env.PAYMENTS_PROVIDER;
  else process.env.PAYMENTS_PROVIDER = name;
  process.env.MERCADOPAGO_ACCESS_TOKEN = TOKEN;
  process.env.MERCADOPAGO_WEBHOOK_SECRET = SECRET;
  forgetVerifiedAccounts();
}

async function garment(quantity = 1, seller = shop) {
  const { productId } = await app.upload(seller.jar);
  const product = await app.publish(seller, productId, quantity);
  return { productId, variantId: product.variants[0].id, slug: seller.store.slug };
}
type Garment = Awaited<ReturnType<typeof garment>>;

/** An anonymous buyer. */
const anon = <T>(work: () => Promise<T>) => withJar(new Map(), work);
const order = (item: Garment, orderId: string = randomUUID()) =>
  anon(() => createOrder({ orderId, slug: item.slug, productId: item.productId, size: "M" }));
const placed = async (item: Garment) => app.unwrap(await order(item)).orderId;
const approve = (orderId: string, slug = shop.store.slug) =>
  anon(() => confirmMockOrder({ slug, orderId, outcome: "approve" }));
const read = async (orderId: string, paymentId?: string) =>
  app.unwrap(await anon(() => getOrder(shop.store.slug, orderId, paymentId)));
const stockOf = async (variantId: string) =>
  (await app.admin.from("product_variants").select("quantity").eq("id", variantId).single()).data!.quantity;
const rowOf = async (orderId: string) =>
  (await app.admin.from("orders").select("*").eq("id", orderId).single()).data!;
const salesOf = async () =>
  (await app.admin.from("sales").select("*").eq("store_id", shop.store.id)).data!;
const expire = async (orderId: string) => {
  const past = new Date(Date.now() - 60_000).toISOString();
  expect((await app.admin.from("orders").update({ expires_at: past }).eq("id", orderId)).error).toBeNull();
};
const available = async (slug = shop.store.slug) =>
  app.unwrap(await anon(() => getPublicCatalog(slug))).products[0].sizes[0].available;
const sellByHand = (variantId: string) => shop.run(() => sellUnit({ saleId: randomUUID(), variantId }));

function pay(orderId: string, change: Partial<Payment> = {}) {
  const payment: Payment = {
    id: String(Math.floor(Math.random() * 1e12)), status: "approved", transaction_amount: 59.9,
    currency_id: "PEN", external_reference: orderId, date_created: new Date().toISOString(), ...change,
  };
  mp.payments.set(payment.id, payment);
  return payment.id;
}

async function notify(paymentId: string, options: { secret?: string; body?: unknown; type?: string } = {}) {
  const requestId = randomUUID();
  const ts = String(Date.now());
  const hash = createHmac("sha256", options.secret ?? SECRET)
    .update(`id:${paymentId};request-id:${requestId};ts:${ts};`)
    .digest("hex");
  const url = `https://shop.example.test/api/payments/webhook?data.id=${paymentId}&type=${options.type ?? "payment"}`;
  const request = new Request(url, {
    method: "POST",
    headers: { "x-signature": `ts=${ts},v1=${hash}`, "x-request-id": requestId },
    body: JSON.stringify(options.body ?? {}),
  });
  return (await webhookRoute(request)).status;
}

/** Holds the size locked until `count` database sessions of `call` are waiting on a lock. */
async function contend<T>(variantId: string, call: string, count: number, start: () => Promise<T>): Promise<T> {
  const release = await app.lockVariant(variantId);
  const work = start();
  let waiting = 0;
  for (let i = 0; i < 100 && waiting < count; i++) {
    await new Promise((resolve) => setTimeout(resolve, 100));
    waiting = Number(
      app.sql(`select count(*) from pg_stat_activity where wait_event_type = 'Lock' and query ~* '${call}'`),
    );
  }
  await release();
  const result = await work;
  expect(waiting).toBeGreaterThanOrEqual(count);
  return result;
}

describe("who is offered online payment", () => {
  it("offers it in the demo store only, and only with a provider", async () => {
    const offer = async (slug: string) => app.unwrap(await anon(() => getPaymentOffer(slug)));
    await garment();
    await garment(1, other);
    expect(await offer(shop.store.slug)).toEqual({ offered: true, isSimulation: true });
    expect(await offer(other.store.slug)).toEqual({ offered: false, isSimulation: false });
    provider("off"); // wins over a configured token
    expect((await offer(shop.store.slug)).offered).toBe(false);
    provider(undefined);
    delete process.env.MERCADOPAGO_ACCESS_TOKEN;
    expect((await offer(shop.store.slug)).offered).toBe(false);
    for (const name of ["mercadopago", undefined] as const) {
      provider(name); // a token alone is enough
      expect(await offer(shop.store.slug)).toEqual({ offered: true, isSimulation: false });
      mp.tags = ["normal"]; // but never for a real account
      forgetVerifiedAccounts();
      expect((await offer(shop.store.slug)).offered).toBe(false);
      mp.tags = ["normal", "test_user"];
    }
    provider("mercadopago");
    process.env.DEMO_STORE_SLUG = "off";
    expect((await offer(shop.store.slug)).offered).toBe(false);
  });

  it("refuses every step outside the demo store or with payments off", async () => {
    const theirs = await garment(1, other);
    const mine = await garment();
    expect(app.codeOf(await order(theirs))).toBe("PAYMENTS_UNAVAILABLE");
    const id = await placed(mine);
    expect(app.codeOf(await approve(id, other.store.slug))).toBe("PAYMENTS_UNAVAILABLE");
    expect(app.codeOf(await anon(() => getOrder(other.store.slug, id)))).toBe("NOT_FOUND");

    provider("off");
    expect(app.codeOf(await order(mine))).toBe("PAYMENTS_UNAVAILABLE");
    expect(app.codeOf(await approve(id))).toBe("PAYMENTS_UNAVAILABLE");

    provider("mock");
    process.env.DEMO_STORE_SLUG = other.store.slug; // the order's store stops being the demo
    expect(app.codeOf(await anon(() => getOrder(shop.store.slug, id)))).toBe("NOT_FOUND");
    expect(app.codeOf(await approve(id))).toBe("PAYMENTS_UNAVAILABLE");
    expect(app.codeOf(await approve(id, other.store.slug))).toBe("NOT_FOUND");
    expect(await stockOf(mine.variantId)).toBe(1);
  });

  it("stays off for a token whose account is not a test user, without logging the token", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    provider("mercadopago");
    mp.tags = ["normal"];
    const item = await garment();
    expect((await anon(() => getPaymentOffer(item.slug)))).toMatchObject({ data: { offered: false } });
    expect(app.codeOf(await order(item))).toBe("PAYMENTS_UNAVAILABLE");
    expect(await notify("123")).toBe(503);
    expect(mp.preferences).toHaveLength(0);
    expect(warn).toHaveBeenCalled();
    expect(JSON.stringify(warn.mock.calls)).not.toContain(TOKEN);
    warn.mockRestore();
  });
});

describe("reserving", () => {
  it("copies price and name from the database and frees the unit when it expires", async () => {
    const item = await garment();
    const orderId = randomUUID();
    const created = app.unwrap(await order(item, orderId));
    expect(created.checkoutUrl).toBe(`/s/${item.slug}/order/${orderId}`);
    expect(Date.parse(created.expiresAt) - Date.now()).toBeGreaterThan(14 * 60_000);
    expect(await read(orderId)).toMatchObject({
      status: "pending", isSimulation: true, productName: "Linen shirt", size: "M", price: 59.9,
      currency: "PEN", imageId: expect.any(String), checkoutUrl: created.checkoutUrl,
    });
    // The same id again is the same order: a double tap reserves once.
    expect(app.unwrap(await order(item, orderId))).toEqual(created);
    expect(await available()).toBe(false);
    expect(app.codeOf(await order(item))).toBe("UNIT_RESERVED");
    expect(app.codeOf(await sellByHand(item.variantId))).toBe("UNIT_RESERVED");
    expect(await stockOf(item.variantId)).toBe(1);

    await expire(orderId);
    expect(await available()).toBe(true);
    expect(await read(orderId)).toMatchObject({ status: "expired", checkoutUrl: null });
    expect(app.codeOf(await order(item, orderId))).toBe("ORDER_CLOSED");
    app.unwrap(await order(item));
    await app.admin.from("orders").delete().eq("store_id", shop.store.id);
    const again = await placed(item);
    await expire(again);
    app.unwrap(await sellByHand(item.variantId));
    expect(app.codeOf(await order(item))).toBe("OUT_OF_STOCK");
  });

  it("limits open orders per size and per store", async () => {
    const many = await garment(9);
    for (let i = 0; i < 3; i++) await placed(many);
    expect(app.codeOf(await order(many))).toBe("ORDERS_BUSY");
    const rest = [await garment(9), await garment(9), await garment(9)];
    for (const item of rest.slice(0, 2)) for (let i = 0; i < 3; i++) await placed(item);
    await placed(rest[2]);
    expect(app.codeOf(await order(rest[2]))).toBe("ORDERS_BUSY");
  });

  it("gives the last unit to one of two buyers", async () => {
    const item = await garment(1);
    const results = await Promise.all([order(item), order(item)]);
    expect(results.map(app.codeOf).sort()).toEqual(["OK", "UNIT_RESERVED"]);
  });

  it("gives the last unit to the buyer or to the seller, never to both", async () => {
    for (let round = 0; round < 3; round++) {
      const item = await garment(1);
      const [bought, sold] = await contend(item.variantId, "create_order|sell_unit", 2, () =>
        Promise.all([order(item), sellByHand(item.variantId)]),
      );
      expect([app.codeOf(bought), app.codeOf(sold)].filter((c) => c === "OK")).toHaveLength(1);
      expect(["OK", "OUT_OF_STOCK", "UNIT_RESERVED"]).toContain(app.codeOf(bought));
      expect(["OK", "UNIT_RESERVED"]).toContain(app.codeOf(sold));
    }
  });
});

describe("the mock", () => {
  it("sells once however often it is approved, and the sale cannot be undone", async () => {
    const item = await garment(3);
    const orderId = await placed(item);
    const results = await Promise.all([approve(orderId), approve(orderId), approve(orderId)]);
    for (const result of results) expect(app.unwrap(result)).toMatchObject({ status: "paid", refundPending: false });
    expect(await stockOf(item.variantId)).toBe(2);
    const sales = await salesOf();
    expect(sales).toMatchObject([{ channel: "online", price: 59.9, size: "M", name: "Linen shirt" }]);
    expect(await rowOf(orderId)).toMatchObject({ sale_id: sales[0].id, paid_at: expect.any(String) });

    const page = app.unwrap(await shop.run(() => listSales("7d")));
    expect(page.sales[0].channel).toBe("online");
    expect(app.unwrap(await shop.run(() => getDashboard())).recentSales[0].channel).toBe("online");
    expect(app.codeOf(await shop.run(() => undoSale({ saleId: sales[0].id })))).toBe("ONLINE_SALE");
    expect(await stockOf(item.variantId)).toBe(2);

    app.unwrap(await sellByHand(item.variantId));
    expect(app.unwrap(await shop.run(() => listSales("7d"))).sales[0].channel).toBe("manual");
  });

  it("frees the unit on rejection", async () => {
    const item = await garment();
    const orderId = await placed(item);
    const view = app.unwrap(await anon(() => confirmMockOrder({ slug: item.slug, orderId, outcome: "reject" })));
    expect(view.status).toBe("rejected");
    expect(await available()).toBe(true);
    expect(await salesOf()).toHaveLength(0);
  });

  it("honours a late approval with stock and refunds it without", async () => {
    const item = await garment(1);
    const late = await placed(item);
    await expire(late);
    expect(app.unwrap(await approve(late)).status).toBe("paid");
    expect(await stockOf(item.variantId)).toBe(0);

    const second = await garment(1);
    const slow = await placed(second);
    await expire(slow);
    const holder = await placed(second); // another buyer now holds the only unit
    expect(app.unwrap(await approve(slow))).toMatchObject({ status: "refunded", refundPending: false });
    expect(await stockOf(second.variantId)).toBe(1);
    expect(app.unwrap(await approve(holder)).status).toBe("paid");
    expect(await stockOf(second.variantId)).toBe(0);
  });

  it("refunds when the garment was deleted meanwhile", async () => {
    const item = await garment();
    const orderId = await placed(item);
    app.unwrap(await shop.run(() => deleteProduct(item.productId)));
    expect(app.unwrap(await approve(orderId))).toMatchObject({ status: "refunded", imageId: null });
    expect(await salesOf()).toHaveLength(0);
  });

  it("cannot confirm an order of another provider", async () => {
    provider("mercadopago");
    const item = await garment();
    const orderId = await placed(item);
    provider("mock");
    expect(app.codeOf(await approve(orderId))).toBe("NOT_FOUND");
    expect((await rowOf(orderId)).status).toBe("pending");
  });
});

describe("Mercado Pago", () => {
  beforeEach(() => provider("mercadopago"));

  it("creates the preference from database values, idempotently", async () => {
    const item = await garment();
    const orderId = randomUUID();
    const created = app.unwrap(await order(item, orderId));
    expect(app.unwrap(await order(item, orderId))).toEqual(created);
    expect(created.checkoutUrl).toContain("https://www.mercadopago.com.pe/");
    const back = `https://shop.example.test/s/${item.slug}/order/${orderId}`;
    expect(mp.preferences).toHaveLength(1);
    expect(mp.preferences[0]).toMatchObject({
      key: orderId,
      body: {
        items: [{ quantity: 1, unit_price: 59.9, currency_id: "PEN" }],
        external_reference: orderId,
        binary_mode: true,
        auto_return: "approved",
        expires: true,
        back_urls: { success: back, pending: back, failure: back },
        notification_url: "https://shop.example.test/api/payments/webhook?source_news=webhooks",
        expiration_date_to: created.expiresAt.replace("Z", "+00:00"),
      },
    });
  });

  it("frees the unit at once when the checkout cannot be created", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
    mp.preferenceFails = true;
    const item = await garment();
    expect(app.codeOf(await order(item))).toBe("PAYMENT_PROVIDER_FAILED");
    expect(await available()).toBe(true);
    expect(JSON.stringify(log.mock.calls)).not.toContain(TOKEN);
    log.mockRestore();
  });

  it("sells once when the notification repeats and races the return page", async () => {
    const item = await garment(3);
    const orderId = await placed(item);
    const paymentId = pay(orderId);
    const [first, second, view] = await contend(item.variantId, "confirm_order", 3, () =>
      Promise.all([notify(paymentId), notify(paymentId), read(orderId, paymentId)]),
    );
    expect([first, second]).toEqual([200, 200]);
    expect(view.status).toBe("paid");
    expect(await notify(paymentId)).toBe(200);
    expect(await stockOf(item.variantId)).toBe(2);
    expect(await salesOf()).toHaveLength(1);
    expect(mp.refunds).toHaveLength(0);
  });

  it("confirms from the return page alone, with or without the hint", async () => {
    const item = await garment(2);
    const [one, two] = [await placed(item), await placed(item)];
    pay(one);
    expect((await read(one)).status).toBe("paid");
    const hinted = pay(two);
    expect(app.unwrap(await anon(() => refreshOrder({ slug: item.slug, orderId: two, paymentId: hinted }))).status)
      .toBe("paid");
  });

  it("trusts the API, never the body or the return parameters", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const item = await garment();
    const orderId = await placed(item);
    const claim = { data: { id: "999" }, status: "approved", external_reference: orderId };
    expect(await notify("999", { body: claim })).toBe(200); // no such payment
    for (const change of [{ transaction_amount: 1 }, { currency_id: "USD" }, { status: "pending" }]) {
      expect(await notify(pay(orderId, change), { body: claim })).toBe(200);
    }
    expect((await read(orderId, pay(randomUUID()))).status).toBe("pending");
    expect(await stockOf(item.variantId)).toBe(1);
    expect(await salesOf()).toHaveLength(0);
    log.mockRestore();
  });

  it("answers 401 without a valid signature and calls nothing", async () => {
    const item = await garment();
    const orderId = await placed(item);
    const paymentId = pay(orderId);
    mp.calls = 0;
    expect(await notify(paymentId, { secret: "wrong" })).toBe(401);
    const bare = new Request(`https://x.test/api/payments/webhook?data.id=${paymentId}&type=payment`, { method: "POST" });
    expect((await webhookRoute(bare)).status).toBe(401);
    delete process.env.MERCADOPAGO_WEBHOOK_SECRET;
    expect(await notify(paymentId)).toBe(401);
    expect(mp.calls).toBe(0);
    expect((await rowOf(orderId)).status).toBe("pending");
    // Without the secret the return page still confirms.
    expect((await read(orderId)).status).toBe("paid");
  });

  it("frees the unit on a rejected payment and still honours a later approval", async () => {
    const item = await garment();
    const orderId = await placed(item);
    expect(await notify(pay(orderId, { status: "rejected" }))).toBe(200);
    expect((await rowOf(orderId)).status).toBe("rejected");
    expect(await notify(pay(orderId))).toBe(200);
    expect((await rowOf(orderId)).status).toBe("paid");
  });

  it("gives back a second approved payment of the same order", async () => {
    const item = await garment(3);
    const orderId = await placed(item);
    await notify(pay(orderId));
    const extra = pay(orderId);
    expect(await notify(extra)).toBe(200);
    expect(mp.refunds).toEqual([{ paymentId: extra, key: `refund-${extra}` }]);
    expect((await rowOf(orderId)).status).toBe("paid");
    expect(await salesOf()).toHaveLength(1);
  });

  it("retries a failed refund without selling or refunding twice", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const item = await garment(1);
    const orderId = await placed(item);
    await expire(orderId);
    app.unwrap(await sellByHand(item.variantId));
    const paymentId = pay(orderId);
    mp.refundFails = true;
    expect(await notify(paymentId)).toBe(500);
    expect(await read(orderId)).toMatchObject({ status: "expired", refundPending: true, checkoutUrl: null });

    // Stock that comes back later must not turn a refund into a sale.
    await app.admin.from("product_variants").update({ quantity: 5 }).eq("id", item.variantId);
    mp.refundFails = false;
    expect(await notify(paymentId)).toBe(200);
    expect(await notify(paymentId)).toBe(200);
    expect(await read(orderId)).toMatchObject({ status: "refunded", refundPending: false });
    expect(mp.refunds).toHaveLength(1);
    expect(await stockOf(item.variantId)).toBe(5);
    expect((await salesOf()).filter((s) => s.channel === "online")).toHaveLength(0);
    log.mockRestore();
  });

  it("retries a failed refund from the order page too", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const item = await garment(1);
    const orderId = await placed(item);
    app.unwrap(await shop.run(() => deleteProduct(item.productId)));
    pay(orderId);
    mp.refundFails = true;
    expect((await read(orderId)).refundPending).toBe(true);
    mp.refundFails = false;
    expect(await read(orderId)).toMatchObject({ status: "refunded", refundPending: false });
    expect(mp.refunds).toHaveLength(1);
    log.mockRestore();
  });

  it("ignores payments for orders it did not create and other notification types", async () => {
    provider("mock");
    const item = await garment();
    const orderId = await placed(item);
    provider("mercadopago");
    expect(await notify(pay(orderId))).toBe(200);
    expect(await notify("123", { type: "merchant_order" })).toBe(200);
    expect((await rowOf(orderId)).status).toBe("pending");
    provider("mock");
    expect(await notify("123")).toBe(404);
  });
});

describe("orders in the database", () => {
  it("are read by their owner only and written by nobody else", async () => {
    const item = await garment();
    const orderId = await placed(item);
    expect((await shop.rest.from("orders").select("id")).data).toEqual([{ id: orderId }]);
    expect((await other.rest.from("orders").select("id")).data).toEqual([]);
    for (const client of [shop.rest, other.rest, app.restClient()]) {
      expect((await client.from("orders").update({ status: "paid" }).eq("id", orderId)).error?.code).toBe("42501");
      expect((await client.from("orders").delete().eq("id", orderId)).error?.code).toBe("42501");
      const calls = await Promise.all([
        client.rpc("confirm_order", { p_order_id: orderId, p_provider: "mock", p_payment_id: "1" }),
        client.rpc("create_order", {
          p_order_id: randomUUID(), p_slug: item.slug, p_product_id: item.productId, p_size: "M", p_provider: "mock",
        }),
        client.rpc("reject_order", { p_order_id: orderId, p_provider: "mock" }),
        client.rpc("mark_order_refunded", { p_order_id: orderId, p_payment_id: "1" }),
        client.rpc("reserved_units", { p_variant_id: item.variantId }),
      ]);
      for (const { error } of calls) expect(error?.code).toBe("42501");
    }
    expect((await app.restClient().from("orders").select("id")).error?.code).toBe("42501");
    expect((await rowOf(orderId)).status).toBe("pending");
  });
});
