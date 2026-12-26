import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { requestModelView, retryAiJob } from "@/lib/server/actions/ai";
import { enterDemo } from "@/lib/server/actions/auth";
import { deleteProduct, saveProduct } from "@/lib/server/actions/products";
import { getAiProgress, getDashboard, getModelViews, getProduct, getPublicCatalog } from "@/lib/server/queries";
import type { ModelId } from "@/lib/shared/constants";
import * as app from "./helpers/app";
import { fakeImage, fakeProviders } from "./helpers/fakes";
import { withJar, type Jar } from "./helpers/next";

vi.mock("next/headers", async () => (await import("./helpers/next")).headersMock);
vi.mock("next/cache", async () => (await import("./helpers/next")).cacheMock);

let alice: app.Seller;
let bob: app.Seller;
const saved = { ...process.env };

beforeAll(async () => {
  [alice, bob] = [await app.createSeller(), await app.createSeller()];
});
beforeEach(async () => {
  await app.admin.from("ai_usage").delete().neq("scope", "");
  for (const key of Object.keys(process.env)) if (key.startsWith("AI_") || key === "DEMO_STORE_SLUG") delete process.env[key];
  for (const [key, value] of Object.entries(saved)) {
    if (key.startsWith("AI_") || key === "DEMO_STORE_SLUG") process.env[key] = value;
  }
});
afterAll(async () => {
  await app.admin.from("ai_usage").delete().neq("scope", "");
  await app.cleanup();
});

/** A fresh draft whose cutout is out of the way, so previews can run. Main model: womenswear. */
async function draft(seller = alice, modelId: ModelId | "none" = "womenswear") {
  const { productId } = await app.upload(seller.jar, { modelId });
  await app.admin
    .from("ai_jobs")
    .update({ status: "failed", error_code: "AI_PROVIDER_FAILED" })
    .eq("product_id", productId)
    .eq("step", "cutout");
  return productId;
}
const request = (productId: string, modelId: ModelId = "menswear", seller = alice) =>
  seller.run(() => requestModelView({ productId, modelId }));
const views = async (productId: string, seller = alice) =>
  app.unwrap(await seller.run(() => getModelViews(productId)));
const viewOf = async (productId: string, modelId: ModelId) =>
  (await views(productId)).views.find((v) => v.modelId === modelId)!;
const viewJobs = async (productId: string) => (await app.jobsOf(productId)).filter((j) => j.step === "model_view");
const used = () => app.usage(alice.store.id, "on_model");
const imagesOf = async (productId: string) =>
  (await app.admin.from("product_images").select("*").eq("product_id", productId)).data!;

/** Runs a job to success with a fake provider. */
async function finish(jobId: string, seller = alice) {
  const fake = fakeProviders();
  app.unwrap(await app.advance(seller, jobId, fake.providers));
  await app.makeDue(jobId);
  fake.behaviour.poll = async () => ({ status: "succeeded", image: await fakeImage("jpeg") });
  const result = app.unwrap(await app.advance(seller, jobId, fake.providers));
  return { ...fake, result };
}

describe("asking for another model", () => {
  it("queues one job, paid from the on_model counter", async () => {
    const productId = await draft();
    const before = await used();
    const { jobId } = app.unwrap(await request(productId));
    expect(await viewJobs(productId)).toMatchObject([
      { id: jobId, status: "queued", attempt: 1, input: { modelId: "menswear" } },
    ]);
    expect(await used()).toBe(before + 1);
    expect(await app.usage("global", "on_model")).toBe(before + 1);
    expect(await app.usage(alice.store.id, "model_view" as never)).toBe(0);
  });

  it("refuses the main model, a model without a photo and a made-up one, without charging", async () => {
    const productId = await draft();
    const before = await used();
    for (const modelId of ["womenswear", "woman_curvy", "man_broad", "nobody", "none"]) {
      expect(app.codeOf(await request(productId, modelId as ModelId))).toBe("VALIDATION");
    }
    expect(app.codeOf(await request(randomUUID()))).toBe("NOT_FOUND");
    expect(await viewJobs(productId)).toHaveLength(0);
    expect(await used()).toBe(before);
  });

  it("returns the same job in every state and never charges again", async () => {
    const productId = await draft();
    const { jobId } = app.unwrap(await request(productId));
    const charged = await used();
    const again = async () => expect(app.unwrap(await request(productId)).jobId).toBe(jobId);

    await again(); // queued
    const fake = fakeProviders();
    app.unwrap(await app.advance(alice, jobId, fake.providers));
    await again(); // waiting
    await app.makeDue(jobId);
    fake.behaviour.poll = async () => ({ status: "failed", code: "AI_PROVIDER_FAILED" });
    app.unwrap(await app.advance(alice, jobId, fake.providers));
    await again(); // failed: only retryAiJob may start over
    app.unwrap(await alice.run(() => retryAiJob(jobId)));
    const next = (await viewJobs(productId))[1];
    expect(app.unwrap(await request(productId)).jobId).toBe(next.id);
    await finish(next.id);
    expect(app.unwrap(await request(productId)).jobId).toBe(next.id); // succeeded
    expect(await used()).toBe(charged + 1); // the retry, under the usual rules
  });

  it("charges once when many requests arrive together", async () => {
    const productId = await draft();
    const before = await used();
    const release = await app.lockRow("products", productId);
    // All of them are in the database, waiting on the same garment, before any can go on.
    const pending = alice.run(() =>
      Promise.all(Array.from({ length: 8 }, () => requestModelView({ productId, modelId: "menswear" }))),
    );
    await vi.waitFor(() => {
      const waiting = app.sql(
        "select count(*) from pg_stat_activity where wait_event_type = 'Lock' and query ilike '%request_model_view%'",
      );
      expect(Number(waiting)).toBeGreaterThan(1);
    }, 10_000);
    await release();
    const results = await pending;
    expect(new Set(results.map((r) => app.unwrap(r).jobId)).size).toBe(1);
    expect(await viewJobs(productId)).toHaveLength(1);
    expect(await used()).toBe(before + 1);
  });

  it("never passes the daily limit across garments and stores", async () => {
    const mine = [await draft(), await draft(), await draft()];
    const theirs = [await draft(bob), await draft(bob), await draft(bob)];
    process.env.AI_GLOBAL_DAILY_LIMIT_ON_MODEL = String((await app.usage("global", "on_model")) + 2);
    const ask = (seller: app.Seller, ids: string[]) =>
      seller.run(() => Promise.all(ids.map((productId) => requestModelView({ productId, modelId: "menswear" }))));
    const results = [...(await ask(alice, mine)), ...(await ask(bob, theirs))];
    expect(results.map(app.codeOf).sort()).toEqual([...Array(4).fill("AI_LIMIT_REACHED"), "OK", "OK"]);
    const jobs = await Promise.all([...mine, ...theirs].map(viewJobs));
    expect(jobs.flat()).toHaveLength(2);
    expect((await views(mine[0])).leftToday).toBe(0);
  });

  it("stops at the store limit without leaving a job, and says how many are left", async () => {
    const productId = await draft();
    process.env.AI_STORE_DAILY_LIMIT_ON_MODEL = String((await used()) + 1);
    expect((await views(productId)).leftToday).toBe(1);
    process.env.AI_STORE_DAILY_LIMIT_ON_MODEL = String(await used());
    expect(app.codeOf(await request(productId))).toBe("AI_LIMIT_REACHED");
    expect(await viewJobs(productId)).toHaveLength(0);
    expect((await views(productId)).leftToday).toBe(0);
  });

  it("charges once when a retry is tapped twice", async () => {
    const productId = await draft();
    const { jobId } = app.unwrap(await request(productId));
    await app.admin.from("ai_jobs").update({ status: "failed", error_code: "AI_PROVIDER_FAILED" }).eq("id", jobId);
    const before = await used();
    const results = await alice.run(() => Promise.all(Array.from({ length: 6 }, () => retryAiJob(jobId))));
    expect(results.filter((r) => r.ok)).toHaveLength(1);
    expect(await viewJobs(productId)).toHaveLength(2);
    expect(await used()).toBe(before + 1);
  });

  it("resumes an unknown outcome on the same job, with the same key and no new charge", async () => {
    const productId = await draft();
    const { jobId } = app.unwrap(await request(productId));
    await app.admin.from("ai_jobs").update({ status: "failed", error_code: "AI_TIMEOUT" }).eq("id", jobId);
    const before = await used();
    expect(app.unwrap(await alice.run(() => retryAiJob(jobId))).jobId).toBe(jobId);
    const { calls } = await finish(jobId);
    expect(calls.start.map((c) => c.idempotencyKey)).toEqual([`vlz-${jobId}`]);
    expect(await used()).toBe(before);
  });

  it("can still retry one model after another was asked for", async () => {
    const productId = await draft(alice, "none");
    const first = app.unwrap(await request(productId, "womenswear")).jobId;
    await app.admin.from("ai_jobs").update({ status: "failed", error_code: "AI_PROVIDER_FAILED" }).eq("id", first);
    const other = app.unwrap(await request(productId, "menswear")).jobId;
    await app.admin.from("ai_jobs").update({ status: "failed", error_code: "AI_PROVIDER_FAILED" }).eq("id", other);
    app.unwrap(await alice.run(() => retryAiJob(other)));
    app.unwrap(await alice.run(() => retryAiJob(first)));
    expect(await viewJobs(productId)).toHaveLength(4);
  });
});

describe("a main preview that failed and left no image", () => {
  const fail = async (productId: string, error_code: string, resumes = 0) =>
    app.admin.from("ai_jobs").update({ status: "failed", error_code, resumes, finished_at: new Date().toISOString() })
      .eq("product_id", productId).eq("step", "on_model");

  it("can be asked for as an extra view, charged once, and then is not retried", async () => {
    const productId = await draft();
    await fail(productId, "AI_PROVIDER_FAILED");
    const main = await app.jobOf(productId, "on_model");
    expect(await viewOf(productId, "womenswear")).toMatchObject({ isMain: true, status: "failed", canRequest: true });
    const before = await used();
    const [first, second] = await Promise.all([request(productId, "womenswear"), request(productId, "womenswear")]);
    expect(app.unwrap(second).jobId).toBe(app.unwrap(first).jobId);
    expect(await used()).toBe(before + 1);
    expect(app.codeOf(await alice.run(() => retryAiJob(main.id)))).toBe("JOB_NOT_RETRYABLE");
    await finish(app.unwrap(first).jobId);

    expect(await viewOf(productId, "womenswear")).toMatchObject({
      isMain: false, status: "succeeded", jobId: app.unwrap(first).jobId, canRequest: false,
    });
    const images = await imagesOf(productId);
    expect(images.filter((i) => i.model_id === "womenswear").map((i) => i.kind)).toEqual(["model_view"]);
    const progress = app.unwrap(await alice.run(() => getAiProgress(productId)));
    expect(progress.jobs.find((j) => j.step === "on_model")?.canRetry).toBe(false);
  });

  it("resumes an unknown outcome on the main job instead of paying again", async () => {
    const productId = await draft();
    await fail(productId, "AI_TIMEOUT");
    const main = await app.jobOf(productId, "on_model");
    const before = await used();
    expect(app.unwrap(await request(productId, "womenswear")).jobId).toBe(main.id);
    expect(await used()).toBe(before);
    expect(await viewJobs(productId)).toHaveLength(0);
    expect((await app.jobOf(productId, "on_model")).status).toBe("queued");
  });

  it("never pays twice when a retry and a request arrive together", async () => {
    for (let round = 0; round < 4; round++) {
      const productId = await draft();
      await fail(productId, "AI_PROVIDER_FAILED");
      const main = await app.jobOf(productId, "on_model");
      const before = await used();
      const results = await Promise.all([
        alice.run(() => retryAiJob(main.id)),
        request(productId, "womenswear"),
      ]);
      for (const code of results.map(app.codeOf)) expect(["OK", "JOB_NOT_RETRYABLE", "VALIDATION"]).toContain(code);
      expect(results.filter((r) => r.ok)).toHaveLength(1);
      expect(await used()).toBe(before + 1);
    }
  });
});

describe("running an extra view", () => {
  it("sends one request for the chosen model and keeps the main preview", async () => {
    const productId = await draft();
    const main = await app.jobOf(productId, "on_model");
    await finish(main.id);
    const { jobId } = app.unwrap(await request(productId));
    const fake = fakeProviders();
    await Promise.all([app.advance(alice, jobId, fake.providers), app.advance(alice, jobId, fake.providers)]);
    expect(fake.calls.start).toMatchObject([{ modelId: "menswear", idempotencyKey: `vlz-${jobId}` }]);
    await app.makeDue(jobId);
    fake.behaviour.poll = async () => ({ status: "succeeded", image: await fakeImage("jpeg") });
    const result = app.unwrap(await app.advance(alice, jobId, fake.providers));

    expect(result.retryAfterMs).toBeNull();
    expect(result.jobs.map((j) => j.step)).toEqual(["cutout", "suggest", "on_model"]);
    expect(result.images.map((i) => [i.kind, i.modelId])).toEqual([
      ["original", null],
      ["on_model", "womenswear"],
      ["model_view", "menswear"],
    ]);
    const stored = (await imagesOf(productId)).find((i) => i.kind === "model_view")!;
    expect(stored.storage_path).toBe(`${alice.store.id}/${productId}/${jobId}.jpg`);
  });

  it("waits for the cutout like the main preview does", async () => {
    const { productId } = await app.upload(alice.jar);
    const { jobId } = app.unwrap(await request(productId));
    const fake = fakeProviders();
    expect(app.unwrap(await app.advance(alice, jobId, fake.providers)).retryAfterMs).not.toBeNull();
    expect(fake.calls.start).toHaveLength(0);
  });

  it("sends an opted-out garment only for the views asked for, and allows every model", async () => {
    const productId = await draft(alice, "none");
    const fake = fakeProviders();
    for (const job of await app.jobsOf(productId)) app.unwrap(await app.advance(alice, job.id, fake.providers));
    expect(fake.calls.start).toHaveLength(0);
    for (const modelId of ["womenswear", "menswear"] as const) {
      const { calls } = await finish(app.unwrap(await request(productId, modelId)).jobId);
      expect(calls.start).toMatchObject([{ modelId }]);
    }
    const all = (await views(productId)).views;
    expect(all.map((v) => [v.modelId, v.status, v.isMain])).toEqual([
      ["womenswear", "succeeded", false],
      ["menswear", "succeeded", false],
    ]);
  });

  it("does not hold back the garment while it runs", async () => {
    const productId = await draft(bob);
    await app.admin
      .from("ai_jobs")
      .update({ status: "failed", error_code: "AI_PROVIDER_FAILED" })
      .eq("product_id", productId);
    app.unwrap(await request(productId, "menswear", bob));
    expect(app.unwrap(await bob.run(() => getProduct(productId))).aiPending).toBe(false);
    const dashboard = app.unwrap(await bob.run(() => getDashboard()));
    expect(dashboard.recentProducts.find((p) => p.id === productId)).toMatchObject({ aiPending: false });
    expect(dashboard.recentProducts.find((p) => p.id === productId)!.images[0]).toMatchObject({ modelId: null });
  });
});

describe("reading the views", () => {
  it("lists the available models with their state", async () => {
    const productId = await draft();
    const main = await app.jobOf(productId, "on_model");
    expect(await views(productId)).toEqual({
      views: [
        {
          modelId: "womenswear", status: "queued", jobId: main.id, imageId: null,
          isMock: false, errorCode: null, canRetry: false, isMain: true, canRequest: false,
        },
        {
          modelId: "menswear", status: "none", jobId: null, imageId: null,
          isMock: false, errorCode: null, canRetry: false, isMain: false, canRequest: true,
        },
      ],
      leftToday: expect.any(Number),
    });

    await finish(main.id);
    const { jobId } = app.unwrap(await request(productId));
    await app.admin.from("ai_jobs").update({ status: "failed", error_code: "AI_PROVIDER_FAILED" }).eq("id", jobId);
    expect(await viewOf(productId, "menswear")).toMatchObject({
      status: "failed", jobId, errorCode: "AI_PROVIDER_FAILED", canRetry: true, imageId: null,
    });
    const image = (await imagesOf(productId)).find((i) => i.kind === "on_model")!;
    expect(await viewOf(productId, "womenswear")).toMatchObject({ status: "succeeded", imageId: image.id });
  });
});

describe("another seller and visitors", () => {
  it("cannot ask for, read, run or retry a view", async () => {
    const productId = await draft();
    const { jobId } = app.unwrap(await request(productId));
    await finish(jobId);
    const imageId = (await viewOf(productId, "menswear")).imageId!;
    const before = await app.usage(bob.store.id, "on_model");

    expect(app.codeOf(await request(productId, "menswear", bob))).toBe("NOT_FOUND");
    expect(app.codeOf(await bob.run(() => getModelViews(productId)))).toBe("NOT_FOUND");
    expect(app.codeOf(await app.advance(bob, jobId, fakeProviders().providers))).toBe("NOT_FOUND");
    expect(app.codeOf(await bob.run(() => retryAiJob(jobId)))).toBe("NOT_FOUND");
    expect((await app.image(bob.jar, imageId)).status).toBe(404);
    expect((await app.image(new Map(), imageId)).status).toBe(404);
    expect((await app.image(alice.jar, imageId)).status).toBe(200);
    expect((await bob.rest.from("ai_jobs").select("id").eq("product_id", productId)).data).toEqual([]);
    expect((await bob.rest.from("product_images").select("id").eq("product_id", productId)).data).toEqual([]);
    expect(await app.usage(bob.store.id, "on_model")).toBe(before);

    const visitor: Jar = new Map();
    await withJar(visitor, async () => {
      expect(app.codeOf(await requestModelView({ productId, modelId: "menswear" }))).toBe("UNAUTHENTICATED");
      expect(app.codeOf(await getModelViews(productId))).toBe("UNAUTHENTICATED");
    });
  });

  it("cannot call the database functions directly, not even the owner", async () => {
    const productId = await draft();
    const limits = { store: { on_model: 99 }, global: { on_model: 99 } };
    for (const client of [alice.rest, bob.rest, app.restClient()]) {
      const asked = await client.rpc("request_model_view", {
        p_product_id: productId, p_model_id: "menswear", p_limits: limits,
      });
      expect(asked.error?.code).toBe("42501");
      const left = await client.rpc("ai_quota_left", {
        p_store_id: alice.store.id, p_step: "on_model", p_limits: limits,
      });
      expect(left.error?.code).toBe("42501");
    }
    expect(await viewJobs(productId)).toHaveLength(0);
  });
});

describe("public catalogue", () => {
  it("shows extra views with their model only when the seller turned previews on", async () => {
    const productId = await draft(bob);
    await finish((await app.jobOf(productId, "on_model")).id, bob);
    const { jobId } = app.unwrap(await request(productId, "menswear", bob));
    await finish(jobId, bob);
    const { variants } = await app.publish(bob, productId);
    const images = async () =>
      app.unwrap(await getPublicCatalog(bob.store.slug)).products.find((p) => p.id === productId)!.images;
    const view = (await imagesOf(productId)).find((i) => i.kind === "model_view")!;

    expect((await images()).map((i) => i.kind)).toEqual(["original"]);
    expect((await app.image(new Map(), view.id)).status).toBe(404);

    app.unwrap(
      await bob.run(() =>
        saveProduct(
          {
            productId, name: "Linen shirt", category: "shirt", color: "White", price: 59.9,
            showCutout: false, showOnModel: true, variants: variants.map(({ size, quantity }) => ({ size, quantity })),
          },
          "save",
        ),
      ),
    );
    expect((await images()).map((i) => [i.kind, i.modelId])).toEqual([
      ["original", null],
      ["on_model", "womenswear"],
      ["model_view", "menswear"],
    ]);
    const full = await app.image(new Map(), view.id);
    const resized = await app.image(new Map(), view.id, "?w=480");
    expect(full.status).toBe(200);
    expect(resized.bytes.equals(full.bytes)).toBe(true);
  });
});

describe("demo", () => {
  async function visitor() {
    const jar: Jar = new Map();
    process.env.DEMO_STORE_SLUG = alice.store.slug;
    app.unwrap(await withJar(jar, () => enterDemo()));
    return <T>(work: () => Promise<T>) => withJar(jar, work);
  }

  it("asks for views on drafts only, within the demo limit", async () => {
    const [published, open] = [await draft(), await draft()];
    const { jobId } = app.unwrap(await request(published));
    await app.admin.from("ai_jobs").update({ status: "failed", error_code: "AI_PROVIDER_FAILED" }).eq("id", jobId);
    await app.publish(alice, published);
    process.env.AI_DEMO_DAILY_LIMIT_ON_MODEL = String((await used()) + 1);
    const run = await visitor();

    expect(app.codeOf(await run(() => requestModelView({ productId: published, modelId: "menswear" })))).toBe(
      "DEMO_LOCKED",
    );
    expect(app.codeOf(await run(() => retryAiJob(jobId)))).toBe("DEMO_LOCKED");
    const locked = app.unwrap(await run(() => getModelViews(published)));
    expect(locked.views[1]).toMatchObject({ status: "failed", canRetry: false });
    expect(locked.leftToday).toBe(1);

    app.unwrap(await run(() => requestModelView({ productId: open, modelId: "menswear" })));
    const third = await draft();
    expect(app.codeOf(await run(() => requestModelView({ productId: third, modelId: "menswear" })))).toBe(
      "AI_LIMIT_REACHED",
    );
    app.unwrap(await request(third)); // the owner is not held to the demo limit
  });
});

describe("storage and rows", () => {
  it("removes the files of extra views with the garment, even one without a row", async () => {
    const productId = await draft();
    await finish(app.unwrap(await request(productId)).jobId);
    const folder = `${alice.store.id}/${productId}`;
    await app.admin.storage.from(app.BUCKET).upload(`${folder}/late.jpg`, await app.photo(), { contentType: "image/jpeg" });
    expect((await app.admin.storage.from(app.BUCKET).list(folder)).data).toHaveLength(3);
    app.unwrap(await alice.run(() => deleteProduct(productId)));
    expect((await app.admin.storage.from(app.BUCKET).list(folder)).data).toEqual([]);
  });

  it("keeps one image per kind, and one per model for extra views", async () => {
    const productId = await draft();
    const add = async (kind: string, model_id: string | null) =>
      (
        await app.admin.from("product_images").insert({
          product_id: productId, kind, model_id, storage_path: `test/${randomUUID()}`,
          mime_type: "image/jpeg", width: 1, height: 1,
        })
      ).error?.code ?? "ok";
    expect(await add("original", null)).toBe("23505");
    expect(await add("on_model", "womenswear")).toBe("ok");
    expect(await add("on_model", "menswear")).toBe("23505");
    expect(await add("model_view", "menswear")).toBe("ok");
    expect(await add("model_view", "menswear")).toBe("23505");
    expect(await add("model_view", "woman_deep")).toBe("ok");
    expect(await add("model_view", null)).toBe("23514");
    expect(await add("cutout", "menswear")).toBe("23514");
  });
});
