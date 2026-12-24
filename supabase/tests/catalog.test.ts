import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { deleteProduct, saveProduct, setProductStatus } from "@/lib/server/actions/products";
import { getProduct, getPublicCatalog, listProducts } from "@/lib/server/queries";
import * as app from "./helpers/app";
import { fakeProviders } from "./helpers/fakes";

vi.mock("next/headers", async () => (await import("./helpers/next")).headersMock);
vi.mock("next/cache", async () => (await import("./helpers/next")).cacheMock);

let seller: app.Seller;
let published: string;
let draft: string;
let hidden: string;

const catalog = async () => app.unwrap(await getPublicCatalog(seller.store.slug));

const form = (productId: string, extra: Partial<Parameters<typeof saveProduct>[0]> = {}) => ({
  productId,
  name: "Linen shirt",
  category: "shirt" as const,
  color: "White",
  price: 59.9,
  showCutout: false,
  showOnModel: false,
  variants: [
    { size: "L", quantity: 0 },
    { size: "S", quantity: 7 },
  ],
  ...extra,
});

beforeAll(async () => {
  seller = await app.createSeller();
  [published, draft, hidden] = await Promise.all(
    [1, 2, 3].map(async () => (await app.upload(seller.jar)).productId),
  );
  // Give the published product a cutout and an AI preview.
  const { providers, behaviour } = fakeProviders();
  behaviour.poll = async () => ({ status: "succeeded", image: await (await import("./helpers/fakes")).fakeImage("jpeg") });
  for (const step of ["cutout", "on_model", "on_model"] as const) {
    const job = await app.jobOf(published, step);
    await app.makeDue(job.id);
    app.unwrap(await app.advance(seller, job.id, providers));
  }
  app.unwrap(await seller.run(() => saveProduct(form(published), "publish")));
  app.unwrap(await seller.run(() => saveProduct(form(draft, { name: "Secret draft" }), "save")));
  app.unwrap(await seller.run(() => saveProduct(form(hidden, { name: "Secret hidden" }), "publish")));
  app.unwrap(await seller.run(() => setProductStatus({ productId: hidden, status: "hidden" })));
});
afterAll(app.cleanup);

describe("anonymous visitor", () => {
  it("has no access to any table or private function", async () => {
    const anon = app.restClient();
    for (const table of ["stores", "products", "product_variants", "product_images", "ai_jobs", "ai_usage"] as const) {
      const { data, error } = await anon.from(table).select("*");
      expect({ table, data, code: error?.code }).toEqual({ table, data: null, code: "42501" });
    }
    const attempts = await Promise.all([
      anon.rpc("adjust_stock", { p_variant_id: randomUUID(), p_delta: -1 }),
      anon.rpc("set_product_status", { p_product_id: published, p_status: "hidden" }),
      anon.rpc("get_public_image", { p_image_id: randomUUID() }),
      anon.rpc("claim_ai_job", { p_job_id: randomUUID() }),
    ]);
    for (const { error } of attempts) expect(error?.code).toBe("42501");
  });

  it("gets only published products, without ids of the owner, quantities or AI data", async () => {
    const raw = await app.restClient().rpc("get_public_catalog", { p_slug: seller.store.slug });
    const text = JSON.stringify(raw.data);
    for (const secret of [seller.userId, seller.store.id, draft, hidden, "Secret", "owner_id", "quantity", "storage", "_path"]) {
      expect(text).not.toContain(secret);
    }
    const data = await catalog();
    expect(Object.keys(data.store).sort()).toEqual(["currency", "name", "slug", "whatsapp"]);
    expect(data.products).toHaveLength(1);
    expect(Object.keys(data.products[0]).sort()).toEqual(["category", "color", "id", "images", "name", "price", "sizes"]);
    expect(data.products[0].sizes).toEqual([
      { size: "S", available: true },
      { size: "L", available: false },
    ]);
    expect(data.products[0].images.map((i) => i.kind)).toEqual(["original"]);
  });

  it("answers NOT_FOUND for unknown or malformed store links", async () => {
    expect(app.codeOf(await getPublicCatalog("no-such-shop-here"))).toBe("NOT_FOUND");
    expect(app.codeOf(await getPublicCatalog("../etc"))).toBe("NOT_FOUND");
  });
});

describe("images", () => {
  it("shows generated images only once the seller turns them on", async () => {
    const product = app.unwrap(await seller.run(() => getProduct(published)));
    const [original, cutout, onModel] = product.images;
    expect([original.kind, cutout.kind, onModel.kind]).toEqual(["original", "cutout", "on_model"]);
    const anon = new Map<string, string>();
    expect((await app.image(anon, original.id)).status).toBe(200);
    expect((await app.image(anon, cutout.id)).status).toBe(404);
    expect((await app.image(anon, onModel.id)).status).toBe(404);

    app.unwrap(await seller.run(() => saveProduct(form(published, { showCutout: true, showOnModel: true }), "save")));
    expect((await catalog()).products[0].images.map((i) => i.kind)).toEqual(["original", "cutout", "on_model"]);
    expect((await app.image(anon, onModel.id)).status).toBe(200);
  });

  it("resizes photos but serves the AI preview byte for byte", async () => {
    const [original, , onModel] = (await catalog()).products[0].images;
    const stored = await app.admin.from("product_images").select("storage_path").eq("id", onModel.id).single();
    const file = await app.admin.storage.from(app.BUCKET).download(stored.data!.storage_path);
    const exact = Buffer.from(await file.data!.arrayBuffer());
    const anon = new Map<string, string>();
    expect((await app.image(anon, onModel.id, "?w=480")).bytes.equals(exact)).toBe(true);
    const small = await app.image(anon, original.id, "?w=480");
    const sharp = (await import("sharp")).default;
    expect((await sharp(small.bytes).metadata()).width).toBe(480);
    expect(small).toMatchObject({ type: "image/jpeg", nosniff: "nosniff", cache: "public, max-age=60, s-maxage=60" });
  });

  it("stops serving a hidden product's image to the public but not to its owner", async () => {
    const imageId = (await catalog()).products[0].images[0].id;
    const anon = new Map<string, string>();
    expect((await app.image(anon, imageId)).status).toBe(200);
    app.unwrap(await seller.run(() => setProductStatus({ productId: published, status: "hidden" })));
    expect(await app.image(anon, imageId)).toMatchObject({ status: 404, cache: "no-store" });
    expect(await app.image(seller.jar, imageId)).toMatchObject({ status: 200, cache: "private, max-age=300" });
    expect((await catalog()).products).toEqual([]);
    app.unwrap(await seller.run(() => setProductStatus({ productId: published, status: "published" })));
  });
});

describe("inventory", () => {
  it("filters by text, category and status, treating wildcards as text", async () => {
    const names = async (filter: Parameters<typeof listProducts>[0]) =>
      app.unwrap(await seller.run(() => listProducts(filter))).products.map((p) => p.name);
    expect(await names({ q: "secret" })).toEqual(expect.arrayContaining(["Secret draft", "Secret hidden"]));
    expect(await names({ q: "%" })).toEqual([]);
    expect(await names({ q: "_" })).toEqual([]);
    expect(await names({ status: "draft" })).toEqual(["Secret draft"]);
    expect(await names({ category: "dress" })).toEqual([]);
  });

  it("validates before publishing and keeps sold quantities when editing", async () => {
    const incomplete = await seller.run(() => saveProduct(form(draft, { name: null, price: null }), "publish"));
    expect(incomplete.ok ? null : incomplete.error).toMatchObject({ code: "VALIDATION" });
    expect(Object.keys(incomplete.ok ? {} : (incomplete.error.fields ?? {})).sort()).toEqual(["name", "price"]);
    expect(app.codeOf(await seller.run(() => setProductStatus({ productId: draft, status: "published" })))).toBe(
      "PRODUCT_INCOMPLETE",
    );
    const edited = app.unwrap(
      await seller.run(() =>
        saveProduct(
          form(published, {
            variants: [
              { size: "S", quantity: 999 },
              { size: "XL", quantity: 2 },
            ],
          }),
          "save",
        ),
      ),
    );
    expect(edited.variants.map((v) => [v.size, v.quantity])).toEqual([
      ["S", 7],
      ["XL", 2],
    ]);
  });

  it("deletes the product together with its files", async () => {
    app.unwrap(await seller.run(() => deleteProduct(published)));
    expect(app.codeOf(await seller.run(() => getProduct(published)))).toBe("NOT_FOUND");
    const left = await app.admin.storage.from(app.BUCKET).list(`${seller.store.id}/${published}`);
    expect(left.data).toEqual([]);
  });
});
