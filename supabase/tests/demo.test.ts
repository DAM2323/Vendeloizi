import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { retryAiJob } from "@/lib/server/actions/ai";
import { enterDemo, logOut } from "@/lib/server/actions/auth";
import { adjustStock, deleteProduct, saveProduct, setProductStatus } from "@/lib/server/actions/products";
import { sellUnit, undoSale } from "@/lib/server/actions/sales";
import { updateStore } from "@/lib/server/actions/store";
import { currentSeller } from "@/lib/server/auth";
import { demoStoreSlug } from "@/lib/server/env";
import { createUserClient } from "@/lib/server/supabase";
import * as app from "./helpers/app";
import { withJar, type Jar } from "./helpers/next";

vi.mock("next/headers", async () => (await import("./helpers/next")).headersMock);
vi.mock("next/cache", async () => (await import("./helpers/next")).cacheMock);

let owner: app.Seller;
let other: app.Seller;
const saved = { ...process.env };

beforeAll(async () => {
  [owner, other] = [await app.createSeller(), await app.createSeller()];
});
beforeEach(async () => {
  await app.admin.from("ai_usage").delete().neq("scope", "");
  for (const [key, value] of Object.entries(saved)) if (key.startsWith("AI_")) process.env[key] = value;
  process.env.DEMO_STORE_SLUG = owner.store.slug;
  process.env.AI_DEMO_DAILY_LIMIT_ON_MODEL = "100000";
});
afterAll(async () => {
  for (const key of ["DEMO_STORE_SLUG", "AI_DEMO_DAILY_LIMIT_ON_MODEL"]) {
    if (saved[key] === undefined) delete process.env[key];
    else process.env[key] = saved[key];
  }
  await app.admin.from("ai_usage").delete().neq("scope", "");
  await app.cleanup();
});

async function visitor() {
  const jar: Jar = new Map();
  const run = <T>(work: () => Promise<T>) => withJar(jar, work);
  app.unwrap(await run(() => enterDemo()));
  return { jar, run };
}

const userCount = async () => {
  const { data, error } = await app.admin.auth.admin.listUsers({ perPage: 1000 });
  if (error) throw error;
  return data.users.length;
};

const productRow = async (id: string) =>
  (await app.admin.from("products").select("status, name").eq("id", id).maybeSingle()).data;

const fields = (productId: string, name: string) => ({
  productId,
  name,
  category: "shirt" as const,
  color: "White",
  price: 20,
  showCutout: false,
  showOnModel: false,
  variants: [{ size: "M", quantity: 1 }],
});

describe("entering the demo", () => {
  it("signs the visitor in as the demo owner and stays a demo session after a refresh", async () => {
    const users = await userCount();
    const demo = await visitor();
    expect(await demo.run(() => currentSeller())).toMatchObject({ userId: owner.userId, isDemo: true });
    await demo.run(async () => {
      const { error } = await (await createUserClient()).auth.refreshSession();
      expect(error).toBeNull();
    });
    expect((await demo.run(() => currentSeller()))?.isDemo).toBe(true);
    expect(await userCount()).toBe(users);
  });

  it("lets several visitors in at the same time", async () => {
    const jar: Jar = new Map();
    const results = await withJar(jar, () => Promise.all(Array.from({ length: 5 }, () => enterDemo())));
    expect(results.map(app.codeOf)).toEqual(["OK", "OK", "OK", "OK", "OK"]);
  });

  it("is unavailable when the store does not exist or the demo is off", async () => {
    const users = await userCount();
    for (const slug of [`missing-${randomUUID().slice(0, 8)}`, "off"]) {
      process.env.DEMO_STORE_SLUG = slug;
      const jar: Jar = new Map();
      expect(app.codeOf(await withJar(jar, () => enterDemo()))).toBe("DEMO_UNAVAILABLE");
      expect(jar.size).toBe(0);
    }
    expect(demoStoreSlug()).toBeNull();
    process.env.DEMO_STORE_SLUG = "";
    expect(demoStoreSlug()).toBe("urban-rack-shop");
    expect(await userCount()).toBe(users);
  });

  it("keeps a signed-in visitor limited after the demo is switched off", async (context) => {
    // Needs the default demo slug, which a seeded database has already taken.
    const renamed = await app.admin.from("stores").update({ slug: "urban-rack-shop" }).eq("id", owner.store.id);
    if (renamed.error?.code === "23505") context.skip();
    try {
      process.env.DEMO_STORE_SLUG = "";
      const demo = await visitor();
      process.env.DEMO_STORE_SLUG = "off";
      expect((await demo.run(() => currentSeller()))?.isDemo).toBe(true);
    } finally {
      await app.admin.from("stores").update({ slug: owner.store.slug }).eq("id", owner.store.id);
    }
  });

  it("logging out of the demo leaves the owner signed in", async () => {
    const demo = await visitor();
    app.unwrap(await demo.run(() => logOut()));
    expect(await demo.run(() => currentSeller())).toBeNull();
    expect(await owner.run(() => currentSeller())).toMatchObject({ userId: owner.userId, isDemo: false });
  });
});

describe("what a demo session may do", () => {
  it("cannot change the store or the status of a garment", async () => {
    const demo = await visitor();
    const { productId } = await app.upload(owner.jar);
    await app.publish(owner, productId);

    const store = { name: "Taken over", whatsapp: "999888777" };
    expect(app.codeOf(await demo.run(() => updateStore(store)))).toBe("DEMO_LOCKED");
    expect(app.codeOf(await demo.run(() => setProductStatus({ productId, status: "hidden" })))).toBe("DEMO_LOCKED");
    for (const intent of ["save", "publish"] as const) {
      expect(app.codeOf(await demo.run(() => saveProduct(fields(productId, "Vandalised"), intent)))).toBe(
        "DEMO_LOCKED",
      );
    }
    expect(app.codeOf(await demo.run(() => deleteProduct(productId)))).toBe("DEMO_LOCKED");

    expect(await productRow(productId)).toEqual({ status: "published", name: "Linen shirt" });
    const { data } = await app.admin.from("stores").select("name").eq("id", owner.store.id).single();
    expect(data?.name).toBe("Test shop");
  });

  it("can upload, publish a draft, add stock and delete a draft", async () => {
    const demo = await visitor();
    const first = await app.upload(demo.jar);
    expect(first.status).toBe(201);
    const published = app.unwrap(await demo.run(() => saveProduct(fields(first.productId, "Visitor tee"), "publish")));
    expect(published.status).toBe("published");
    const stock = await demo.run(() => adjustStock({ variantId: published.variants[0].id, delta: 1 }));
    expect(app.unwrap(stock).quantity).toBe(2);

    const { productId } = await app.upload(demo.jar);
    app.unwrap(await demo.run(() => saveProduct(fields(productId, "Draft"), "save")));
    app.unwrap(await demo.run(() => deleteProduct(productId)));
    expect(await productRow(productId)).toBeNull();
    const files = await app.admin.storage.from(app.BUCKET).list(`${owner.store.id}/${productId}`);
    expect(files.data).toEqual([]);
  });

  it("can sell, and undo only sales of the last 10 minutes", async () => {
    const demo = await visitor();
    const { productId } = await app.upload(owner.jar);
    const variantId = (await app.publish(owner, productId, 5)).variants[0].id;
    const [fresh, old] = [randomUUID(), randomUUID()];
    for (const saleId of [fresh, old]) app.unwrap(await demo.run(() => sellUnit({ saleId, variantId })));
    const backdate = async (saleId: string, minutes: number) => {
      const sold_at = new Date(Date.now() - minutes * 60_000).toISOString();
      expect((await app.admin.from("sales").update({ sold_at }).eq("id", saleId)).error).toBeNull();
    };
    await backdate(fresh, 9);
    await backdate(old, 11);

    expect(app.codeOf(await demo.run(() => undoSale({ saleId: old })))).toBe("DEMO_LOCKED");
    expect(app.codeOf(await demo.run(() => undoSale({ saleId: randomUUID() })))).toBe("NOT_FOUND");
    expect(app.unwrap(await demo.run(() => undoSale({ saleId: fresh }))).quantity).toBe(4);
    // The owner signed in with a password has no window.
    expect(app.unwrap(await owner.run(() => undoSale({ saleId: old }))).quantity).toBe(5);
  });

  it("does not limit the owner who signed in with a password", async () => {
    const { productId } = await app.upload(owner.jar);
    await app.publish(owner, productId);
    app.unwrap(await owner.run(() => saveProduct(fields(productId, "Renamed"), "save")));
    app.unwrap(await owner.run(() => setProductStatus({ productId, status: "hidden" })));
    app.unwrap(
      await owner.run(() => updateStore({ name: "Test shop", whatsapp: "987654321" })),
    );
    app.unwrap(await owner.run(() => deleteProduct(productId)));
  });

  it("never treats another seller as a demo session", async () => {
    expect((await other.run(() => currentSeller()))?.isDemo).toBe(false);
    // Signed in by link, like a visitor, but not the owner of the demo store.
    const jar: Jar = new Map();
    const link = await app.admin.auth.admin.generateLink({ type: "magiclink", email: other.email });
    await withJar(jar, async () => {
      const db = await createUserClient();
      const { error } = await db.auth.verifyOtp({ token_hash: link.data.properties!.hashed_token, type: "magiclink" });
      expect(error).toBeNull();
    });
    expect(await withJar(jar, () => currentSeller())).toMatchObject({ userId: other.userId, isDemo: false });
  });
});

describe("demo limit on model previews", () => {
  const onModel = async (jar: Jar) => app.jobOf((await app.upload(jar)).productId, "on_model");

  it("caps demo uploads and retries but not the owner", async () => {
    process.env.AI_DEMO_DAILY_LIMIT_ON_MODEL = "2";
    const demo = await visitor();
    const first = await onModel(demo.jar);
    expect(first.status).toBe("queued");
    expect((await onModel(demo.jar)).status).toBe("queued");
    expect(await onModel(demo.jar)).toMatchObject({ status: "failed", error_code: "AI_LIMIT_REACHED" });

    await app.admin.from("ai_jobs").update({ status: "failed", error_code: "AI_PROVIDER_FAILED" }).eq("id", first.id);
    expect(app.codeOf(await demo.run(() => retryAiJob(first.id)))).toBe("AI_LIMIT_REACHED");

    app.unwrap(await owner.run(() => retryAiJob(first.id)));
    expect((await onModel(owner.jar)).status).toBe("queued");
  });

  it("keeps the store limit when it is the lower one", async () => {
    process.env.AI_STORE_DAILY_LIMIT_ON_MODEL = "1";
    const demo = await visitor();
    expect((await onModel(demo.jar)).status).toBe("queued");
    expect((await onModel(demo.jar)).status).toBe("failed");
  });
});
