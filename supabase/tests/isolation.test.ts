import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { retryAiJob } from "@/lib/server/actions/ai";
import { logIn, logOut, signUp } from "@/lib/server/actions/auth";
import { adjustStock, deleteProduct, saveProduct, setProductStatus } from "@/lib/server/actions/products";
import { createStore, updateStore } from "@/lib/server/actions/store";
import { getAiProgress, getProduct, getSession, listProducts } from "@/lib/server/queries";
import * as app from "./helpers/app";
import { fakeProviders } from "./helpers/fakes";
import { withJar } from "./helpers/next";

vi.mock("next/headers", async () => (await import("./helpers/next")).headersMock);
vi.mock("next/cache", async () => (await import("./helpers/next")).cacheMock);

let alice: app.Seller;
let bob: app.Seller;
let productId: string;
let variantId: string;
let imageId: string;
let storagePath: string;
let jobId: string;

beforeAll(async () => {
  [alice, bob] = [await app.createSeller(), await app.createSeller()];
  productId = (await app.upload(alice.jar)).productId;
  // A draft with stock, so nothing about it is public.
  const saved = app.unwrap(
    await alice.run(() =>
      saveProduct(
        {
          productId,
          name: "Alice secret",
          category: "shirt",
          color: null,
          price: 10,
          showCutout: false,
          showOnModel: false,
          variants: [{ size: "M", quantity: 5 }],
        },
        "save",
      ),
    ),
  );
  variantId = saved.variants[0].id;
  imageId = saved.images[0].id;
  const row = await app.admin.from("product_images").select("storage_path").eq("id", imageId).single();
  storagePath = row.data!.storage_path;
  jobId = (await app.jobOf(productId, "on_model")).id;
  await app.admin.from("ai_jobs").update({ status: "failed", error_code: "AI_PROVIDER_FAILED" }).eq("id", jobId);
});
afterAll(app.cleanup);

const aliceIsUntouched = async () => {
  const product = app.unwrap(await alice.run(() => getProduct(productId)));
  expect(product).toMatchObject({ name: "Alice secret", status: "draft", price: 10 });
  expect(product.variants).toEqual([{ id: variantId, size: "M", quantity: 5 }]);
  expect((await app.jobsOf(productId)).filter((j) => j.step === "on_model")).toHaveLength(1);
};

describe("another seller through the app", () => {
  it("cannot read the product, its progress or its photo", async () => {
    expect(app.codeOf(await bob.run(() => getProduct(productId)))).toBe("NOT_FOUND");
    expect(app.codeOf(await bob.run(() => getAiProgress(productId)))).toBe("NOT_FOUND");
    expect(app.unwrap(await bob.run(() => listProducts({}))).products).toEqual([]);
    expect(app.unwrap(await bob.run(() => listProducts({ q: "Alice" }))).products).toEqual([]);
    expect((await app.image(bob.jar, imageId)).status).toBe(404);
    expect((await app.image(new Map(), imageId)).status).toBe(404);
  });

  it("cannot change, sell, hide, delete or retry it", async () => {
    const input = {
      productId,
      name: "Taken",
      category: "shirt" as const,
      color: null,
      price: 1,
      showCutout: true,
      showOnModel: true,
      variants: [{ size: "M", quantity: 0 }],
    };
    expect(app.codeOf(await bob.run(() => saveProduct(input, "publish")))).toBe("NOT_FOUND");
    expect(app.codeOf(await bob.run(() => adjustStock({ variantId, delta: -1 })))).toBe("NOT_FOUND");
    expect(app.codeOf(await bob.run(() => setProductStatus({ productId, status: "published" })))).toBe("NOT_FOUND");
    expect(app.codeOf(await bob.run(() => deleteProduct(productId)))).toBe("NOT_FOUND");
    expect(app.codeOf(await bob.run(() => retryAiJob(jobId)))).toBe("NOT_FOUND");
    const { providers, calls } = fakeProviders();
    expect(app.codeOf(await app.advance(bob, jobId, providers))).toBe("NOT_FOUND");
    expect(calls.start).toHaveLength(0);
    await aliceIsUntouched();
  });

  it("cannot take over the product id with an upload", async () => {
    const result = await app.upload(bob.jar, { productId });
    expect(result.status).toBe(404);
    const left = await app.admin.storage.from(app.BUCKET).list(`${bob.store.id}/${productId}`);
    expect(left.data).toEqual([]);
    await aliceIsUntouched();
  });
});

describe("another seller straight against Supabase", () => {
  it("sees no rows in any table", async () => {
    for (const table of ["products", "product_variants", "product_images", "ai_jobs"] as const) {
      const { data, error } = await bob.rest.from(table).select("*");
      expect({ table, data, error }).toEqual({ table, data: [], error: null });
    }
    const stores = await bob.rest.from("stores").select("id");
    expect(stores.data).toEqual([{ id: bob.store.id }]);
    expect((await bob.rest.from("ai_usage").select("*")).error?.code).toBe("42501");
  });

  it("cannot write rows", async () => {
    const update = await bob.rest.from("products").update({ name: "Taken" }).eq("id", productId).select();
    expect(update.data).toEqual([]);
    const stock = await bob.rest.from("product_variants").update({ quantity: 0 }).eq("id", variantId).select();
    expect(stock.data).toEqual([]);
    const remove = await bob.rest.from("products").delete().eq("id", productId).select();
    expect(remove.data).toEqual([]);
    const removeVariant = await bob.rest.from("product_variants").delete().eq("id", variantId).select();
    expect(removeVariant.data).toEqual([]);
    const addVariant = await bob.rest.from("product_variants").insert({ product_id: productId, size: "L", quantity: 1 });
    expect(addVariant.error?.code).toBe("42501");
    const store = await bob.rest
      .from("stores")
      .insert({ owner_id: alice.userId, name: "Spoof", slug: `spoof-${randomUUID().slice(0, 8)}`, whatsapp: "51987654321" });
    expect(store.error?.code).toBe("42501");
    // Columns that decide ownership are not writable even on one's own rows.
    expect((await alice.rest.from("products").update({ store_id: bob.store.id }).eq("id", productId)).error?.code).toBe(
      "42501",
    );
    expect((await alice.rest.from("ai_jobs").update({ status: "queued" }).eq("id", jobId)).error?.code).toBe("42501");
    await aliceIsUntouched();
  });

  it("cannot use the seller functions on it", async () => {
    const save = await bob.rest.rpc("save_product", {
      p_product_id: productId,
      p_name: "Taken",
      p_category: "shirt",
      p_color: "Red",
      p_price: 1,
      p_show_cutout: true,
      p_show_on_model: true,
      p_variants: [],
      p_publish: false,
    });
    expect(save.error?.message).toBe("NOT_FOUND");
    const status = await bob.rest.rpc("set_product_status", { p_product_id: productId, p_status: "published" });
    expect(status.error?.message).toBe("NOT_FOUND");
    const stock = await bob.rest.rpc("adjust_stock", { p_variant_id: variantId, p_delta: -1 });
    expect(stock.error?.message).toBe("NOT_FOUND");
    await aliceIsUntouched();
  });

  it("cannot call the server-only functions", async () => {
    const calls = [
      bob.rest.rpc("claim_ai_job", { p_job_id: jobId }),
      bob.rest.rpc("retry_ai_job", { p_job_id: jobId, p_limits: {} }),
      bob.rest.rpc("get_public_image", { p_image_id: imageId }),
      bob.rest.rpc("consume_ai_quota", { p_store_id: alice.store.id, p_step: "cutout", p_limits: {} }),
      bob.rest.rpc("create_product_draft", {
        p_product_id: randomUUID(),
        p_store_id: alice.store.id,
        p_storage_path: "x",
        p_mime_type: "image/jpeg",
        p_width: 1,
        p_height: 1,
        p_model_id: "womenswear",
        p_limits: {},
      }),
      bob.rest.rpc("complete_ai_job", {
        p_job_id: jobId,
        p_lock_token: randomUUID(),
        p_provider: "x",
        p_is_mock: false,
        p_result: {},
        p_image: null,
      }),
    ];
    for (const { error } of await Promise.all(calls)) expect(error?.code).toBe("42501");
  });

  it("cannot reach the stored files, and neither can the owner", async () => {
    for (const client of [bob.rest, alice.rest, app.restClient()]) {
      const bucket = client.storage.from(app.BUCKET);
      expect((await bucket.download(storagePath)).error).not.toBeNull();
      expect((await bucket.createSignedUrl(storagePath, 60)).error).not.toBeNull();
      expect((await bucket.list(alice.store.id)).data ?? []).toEqual([]);
      expect((await bucket.upload(storagePath, "x", { upsert: true, contentType: "image/jpeg" })).error).not.toBeNull();
      await bucket.remove([storagePath]);
      const { publicUrl } = bucket.getPublicUrl(storagePath).data;
      expect((await fetch(publicUrl)).ok).toBe(false);
    }
    expect((await app.admin.storage.from(app.BUCKET).download(storagePath)).error).toBeNull();
  });
});

describe("store editing", () => {
  const storeOf = async (seller: app.Seller) =>
    (await app.admin.from("stores").select("*").eq("id", seller.store.id).single()).data!;

  it("lets the owner fix the name and WhatsApp, and nothing else", async () => {
    const input = { name: "Alice renamed", whatsapp: "+51 912 345 678", slug: "hijacked", currency: "USD" };
    const updated = app.unwrap(await alice.run(() => updateStore(input)));
    expect(updated).toEqual({ ...alice.store, name: "Alice renamed", whatsapp: "51912345678" });
    expect(await storeOf(alice)).toMatchObject({ slug: alice.store.slug, currency: "PEN", owner_id: alice.userId });
  });

  it("reports an invalid number on its field", async () => {
    const before = await storeOf(alice);
    const result = await alice.run(() => updateStore({ name: "Alice", whatsapp: "123" }));
    expect(result.ok ? null : result.error).toMatchObject({
      code: "VALIDATION",
      fields: { whatsapp: expect.any(String) },
    });
    expect(await storeOf(alice)).toEqual(before);
  });

  it("refuses direct changes to fixed columns or to another store", async () => {
    const before = await storeOf(alice);
    for (const patch of [{ slug: "new-link" }, { owner_id: bob.userId }, { currency: "USD" }]) {
      const { error } = await alice.rest.from("stores").update(patch).eq("id", alice.store.id);
      expect(error?.code).toBe("42501");
    }
    const foreign = await bob.rest.from("stores").update({ whatsapp: "51999999999" }).eq("id", alice.store.id).select();
    expect(foreign.data).toEqual([]);
    const bad = await alice.rest.from("stores").update({ whatsapp: "abc" }).eq("id", alice.store.id);
    expect(bad.error?.code).toBe("23514");
    const anon = await app.restClient().from("stores").update({ name: "Anon" }).eq("id", alice.store.id);
    expect(anon.error?.code).toBe("42501");
    expect(await storeOf(alice)).toEqual(before);
  });

  it("changes only the caller's own store", async () => {
    const before = await storeOf(alice);
    app.unwrap(await bob.run(() => updateStore({ name: "Bob renamed", whatsapp: "987654321" })));
    expect(await storeOf(alice)).toEqual(before);
    const signedOut = await withJar(new Map(), () => updateStore({ name: "Nobody", whatsapp: "987654321" }));
    expect(app.codeOf(signedOut)).toBe("UNAUTHENTICATED");
  });
});

describe("signed out", () => {
  it("is rejected by every query and action", async () => {
    const jar = new Map<string, string>();
    const out = <T>(work: () => Promise<T>) => withJar(jar, work);
    expect(await out(getSession)).toBeNull();
    expect(app.codeOf(await out(() => listProducts({})))).toBe("UNAUTHENTICATED");
    expect(app.codeOf(await out(() => getProduct(productId)))).toBe("UNAUTHENTICATED");
    expect(app.codeOf(await out(() => adjustStock({ variantId, delta: -1 })))).toBe("UNAUTHENTICATED");
    expect(app.codeOf(await out(() => deleteProduct(productId)))).toBe("UNAUTHENTICATED");
    expect(app.codeOf(await out(() => retryAiJob(jobId)))).toBe("UNAUTHENTICATED");
    expect((await app.upload(jar)).status).toBe(401);
  });
});

describe("accounts and stores", () => {
  it("reports taken emails, bad passwords, taken links and second stores", async () => {
    const carol = await app.createSeller();
    const out = <T>(work: () => Promise<T>) => withJar(new Map(), work);
    expect(app.codeOf(await out(() => signUp({ email: carol.email, password: "another-password" })))).toBe("EMAIL_TAKEN");
    expect(app.codeOf(await out(() => logIn({ email: carol.email, password: "wrong" })))).toBe("INVALID_CREDENTIALS");
    expect(await out(() => logIn({ email: carol.email, password: carol.password }))).toEqual({
      ok: true,
      data: { hasStore: true },
    });
    const second = { name: "Second", slug: `second-${randomUUID().slice(0, 8)}`, whatsapp: "987654321" };
    expect(app.codeOf(await carol.run(() => createStore(second)))).toBe("STORE_EXISTS");

    const dave = { email: `dave-${randomUUID()}@example.test`, password: randomUUID() };
    const jar = new Map<string, string>();
    app.unwrap(await withJar(jar, () => signUp(dave)));
    const taken = await withJar(jar, () => createStore({ ...second, slug: carol.store.slug }));
    expect(taken.ok ? null : taken.error).toMatchObject({ code: "SLUG_TAKEN", fields: { slug: expect.any(String) } });
    expect((await app.upload(jar)).status).toBe(409);
    app.unwrap(await withJar(jar, logOut));
    expect(await withJar(jar, getSession)).toBeNull();
  });
});
