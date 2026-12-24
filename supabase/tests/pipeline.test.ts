import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import sharp from "sharp";
import { AiProviderError } from "@/lib/ai/types";
import { retryAiJob } from "@/lib/server/actions/ai";
import { deleteProduct } from "@/lib/server/actions/products";
import * as app from "./helpers/app";
import { fakeImage, fakeProviders, transient } from "./helpers/fakes";

vi.mock("next/headers", async () => (await import("./helpers/next")).headersMock);
vi.mock("next/cache", async () => (await import("./helpers/next")).cacheMock);

let seller: app.Seller;

beforeAll(async () => {
  seller = await app.createSeller();
});
afterAll(app.cleanup);
afterEach(() => vi.restoreAllMocks());

/** A fresh draft whose cutout is out of the way, so on_model can run. */
async function draft(options: { skipCutout?: boolean } = { skipCutout: true }) {
  const { productId } = await app.upload(seller.jar);
  if (options.skipCutout) {
    const cutout = await app.jobOf(productId, "cutout");
    await app.admin.from("ai_jobs").update({ status: "failed", error_code: "AI_NOT_CONFIGURED" }).eq("id", cutout.id);
  }
  return productId;
}

async function step(jobId: string, providers: ReturnType<typeof fakeProviders>["providers"], timeoutMs?: number) {
  await app.makeDue(jobId);
  return app.unwrap(await app.advance(seller, jobId, providers, timeoutMs));
}

const row = async (productId: string, name: app.Step = "on_model") => app.jobOf(productId, name);
const secondsFromNow = (iso: string) => (Date.parse(iso) - Date.now()) / 1000;

describe("lease", () => {
  it("lets only one of several simultaneous advances call the provider", async () => {
    const productId = await draft();
    const job = await row(productId);
    const { providers, calls, behaviour } = fakeProviders();
    behaviour.start = async (input) => {
      await new Promise((resolve) => setTimeout(resolve, 500));
      return { providerJobId: `provider-${input.idempotencyKey}` };
    };
    const results = await Promise.all(Array.from({ length: 6 }, () => app.advance(seller, job.id, providers)));
    expect(calls.start).toHaveLength(1);
    expect(results.map((r) => app.unwrap(r).retryAfterMs).sort()).toEqual([2500, 2500, 2500, 2500, 2500, 3000]);
    expect(await row(productId)).toMatchObject({ status: "waiting", lock_token: null, locked_until: null, tries: 1 });
  });

  it("can be taken over after it expires, reusing the idempotency key", async () => {
    const productId = await draft();
    const job = await row(productId);
    // A worker that died right after claiming.
    await app.admin.rpc("claim_ai_job", { p_job_id: job.id });
    const { providers, calls } = fakeProviders();
    await step(job.id, providers);
    expect(calls.start).toHaveLength(0);
    await app.admin.from("ai_jobs").update({ locked_until: new Date(Date.now() - 1000).toISOString() }).eq("id", job.id);
    await step(job.id, providers);
    expect(calls.start.map((c) => c.idempotencyKey)).toEqual([`vlz-${job.id}`]);
  });
});

describe("transient errors", () => {
  it("backs off on the same row and key, then fails after three tries", async () => {
    const productId = await draft();
    const job = await row(productId);
    const { providers, calls, behaviour } = fakeProviders();
    behaviour.start = async () => {
      throw transient();
    };

    expect((await step(job.id, providers)).retryAfterMs).toBe(2000);
    let current = await row(productId);
    expect(current).toMatchObject({ status: "queued", tries: 1, attempt: 1, lock_token: null });
    expect(secondsFromNow(current.next_run_at)).toBeGreaterThan(0.5);
    // Not due yet: the provider is left alone.
    app.unwrap(await app.advance(seller, job.id, providers));
    expect(calls.start).toHaveLength(1);

    expect((await step(job.id, providers)).retryAfterMs).toBe(4000);
    expect((await step(job.id, providers)).retryAfterMs).toBeNull();
    current = await row(productId);
    expect(current).toMatchObject({ status: "failed", error_code: "AI_UNAVAILABLE", tries: 3 });
    expect(new Set(calls.start.map((c) => c.idempotencyKey))).toEqual(new Set([`vlz-${job.id}`]));
  });

  it("honours Retry-After", async () => {
    const productId = await draft();
    const { providers, behaviour } = fakeProviders();
    behaviour.start = async () => {
      throw transient(9000);
    };
    expect((await step((await row(productId)).id, providers)).retryAfterMs).toBe(9000);
    expect(secondsFromNow((await row(productId)).next_run_at)).toBeGreaterThan(7);
  });

  it("resumes the same row without spending quota, at most twice", async () => {
    const productId = await draft();
    const job = await row(productId);
    const { providers, calls, behaviour } = fakeProviders();
    const before = await app.usage(seller.store.id, "on_model");
    for (let resume = 0; resume < 2; resume++) {
      behaviour.start = async () => {
        throw transient();
      };
      for (let i = 0; i < 3; i++) await step(job.id, providers);
      expect(await row(productId)).toMatchObject({ status: "failed", error_code: "AI_UNAVAILABLE" });
      expect(app.unwrap(await seller.run(() => retryAiJob(job.id))).jobId).toBe(job.id);
      expect(await row(productId)).toMatchObject({ status: "queued", tries: 0, resumes: resume + 1 });
    }
    expect(await app.usage(seller.store.id, "on_model")).toBe(before);
    expect(new Set(calls.start.map((c) => c.idempotencyKey)).size).toBe(1);

    // The third manual retry is a new, paid attempt with its own key.
    for (let i = 0; i < 3; i++) await step(job.id, providers);
    const next = app.unwrap(await seller.run(() => retryAiJob(job.id))).jobId;
    expect(next).not.toBe(job.id);
    expect(await app.usage(seller.store.id, "on_model")).toBe(before + 1);
    behaviour.start = async (input) => ({ providerJobId: `provider-${input.idempotencyKey}` });
    await step(next, providers);
    expect(calls.start.at(-1)?.idempotencyKey).toBe(`vlz-${next}`);
  });
});

describe("try-on polling", () => {
  async function waiting() {
    const productId = await draft();
    const fake = fakeProviders();
    const job = await row(productId);
    await step(job.id, fake.providers);
    return { productId, job, ...fake };
  }
  const long = () => ({ started_at: new Date(Date.now() - 200_000).toISOString() });

  it("times out after the deadline and resumes polling the same provider job", async () => {
    const { productId, job, providers, calls } = await waiting();
    expect((await step(job.id, providers)).retryAfterMs).toBe(3000);
    await app.makeDue(job.id, long());
    app.unwrap(await app.advance(seller, job.id, providers));
    expect(await row(productId)).toMatchObject({ status: "failed", error_code: "AI_TIMEOUT" });

    expect(app.unwrap(await seller.run(() => retryAiJob(job.id))).jobId).toBe(job.id);
    const resumed = await row(productId);
    expect(resumed).toMatchObject({ status: "waiting", provider_job_id: `provider-vlz-${job.id}`, started_at: null });
    await step(job.id, providers);
    expect(calls.start).toHaveLength(1);
    expect(calls.poll.at(-1)).toBe(`provider-vlz-${job.id}`);
  });

  it("keeps a result that is ready even after the deadline, storing its exact bytes", async () => {
    const { productId, job, providers, behaviour } = await waiting();
    const result = await fakeImage("jpeg", "#22aa55");
    behaviour.poll = async () => ({ status: "succeeded", image: result });
    await app.makeDue(job.id, long());
    const progress = app.unwrap(await app.advance(seller, job.id, providers));
    expect(progress.retryAfterMs).toBeNull();
    expect(progress.images.map((i) => i.kind)).toEqual(["original", "on_model"]);
    const served = await app.image(seller.jar, progress.images[1].id, "?w=480");
    expect(served.bytes.equals(Buffer.from(result.bytes))).toBe(true);
    expect(await row(productId)).toMatchObject({ status: "succeeded", provider: "fake-on-model", is_mock: false });
  });

  it("counts consecutive poll errors only", async () => {
    const { productId, job, providers, behaviour } = await waiting();
    const flaky = async () => {
      throw transient();
    };
    const pending = behaviour.poll;
    behaviour.poll = flaky;
    await step(job.id, providers);
    await step(job.id, providers);
    behaviour.poll = pending;
    await step(job.id, providers);
    expect(await row(productId)).toMatchObject({ status: "waiting", tries: 1 });
    behaviour.poll = flaky;
    for (let i = 0; i < 3; i++) await step(job.id, providers);
    expect(await row(productId)).toMatchObject({ status: "failed", error_code: "AI_UNAVAILABLE" });
  });

  it("fails for good on a definitive answer and never stores unusable bytes", async () => {
    const first = await waiting();
    first.behaviour.poll = async () => ({ status: "failed", code: "AI_GARMENT_REJECTED" });
    const progress = await step(first.job.id, first.providers);
    expect(progress.jobs.find((j) => j.step === "on_model")).toMatchObject({ canRetry: false });
    expect(app.codeOf(await seller.run(() => retryAiJob(first.job.id)))).toBe("JOB_NOT_RETRYABLE");

    const second = await waiting();
    second.behaviour.poll = async () => ({
      status: "succeeded",
      image: { bytes: new TextEncoder().encode("<html>"), mimeType: "image/jpeg", width: 1, height: 1 },
    });
    await step(second.job.id, second.providers);
    expect(await row(second.productId)).toMatchObject({ status: "failed", error_code: "AI_PROVIDER_FAILED" });
  });

  it("removes the file if the product is deleted while the result arrives", async () => {
    const { productId, job, providers, behaviour } = await waiting();
    behaviour.poll = async () => {
      await seller.run(() => deleteProduct(productId));
      return { status: "succeeded", image: await fakeImage("jpeg") };
    };
    await app.makeDue(job.id);
    expect(app.codeOf(await app.advance(seller, job.id, providers))).toBe("NOT_FOUND");
    const left = await app.admin.storage.from(app.BUCKET).list(`${seller.store.id}/${productId}`);
    expect(left.data).toEqual([]);
  });
});

describe("provider misbehaviour", () => {
  it("gives up on a provider that ignores the abort signal", async () => {
    const productId = await draft();
    const job = await row(productId);
    const { providers, behaviour } = fakeProviders();
    behaviour.start = () => new Promise(() => {});
    const started = Date.now();
    for (let i = 0; i < 3; i++) await step(job.id, providers, 100);
    expect(Date.now() - started).toBeLessThan(5000);
    expect(await row(productId)).toMatchObject({ status: "failed", error_code: "AI_TIMEOUT" });
  });

  it("treats a non-transient error and an unexpected crash as final", async () => {
    const quiet = vi.spyOn(console, "error").mockImplementation(() => {});
    const productId = await draft();
    const { providers, behaviour } = fakeProviders();
    behaviour.start = async () => {
      throw new AiProviderError("AI_CREDITS_EXHAUSTED", false);
    };
    await step((await row(productId)).id, providers);
    expect(await row(productId)).toMatchObject({ status: "failed", error_code: "AI_CREDITS_EXHAUSTED" });

    behaviour.suggest = async () => {
      throw new Error("boom");
    };
    await step((await row(productId, "suggest")).id, providers);
    expect(await row(productId, "suggest")).toMatchObject({ status: "failed", error_code: "AI_PROVIDER_FAILED" });
    expect(quiet).toHaveBeenCalled();
  });

  it("rejects a suggestion that carries a price", async () => {
    const productId = await draft();
    const { providers, behaviour } = fakeProviders();
    behaviour.suggest = async () => ({ name: "Tee", category: "t-shirt", color: "Blue", price: 10 });
    const progress = await step((await row(productId, "suggest")).id, providers);
    expect(progress.suggestion).toBeNull();
    expect(await row(productId, "suggest")).toMatchObject({ error_code: "AI_INVALID_OUTPUT" });
  });
});

describe("what goes to the try-on", () => {
  const pixel = async (bytes: Uint8Array) => [...(await sharp(bytes).raw().toBuffer()).subarray(0, 3)];

  it("waits for the cutout, then sends it flattened on white with the suggested name", async () => {
    const productId = await draft({ skipCutout: false });
    const onModel = await row(productId);
    const { providers, calls, behaviour } = fakeProviders();
    expect((await step(onModel.id, providers)).retryAfterMs).toBe(2500);
    expect(calls.start).toHaveLength(0);

    const transparent = await sharp({
      create: { width: 50, height: 50, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } },
    })
      .png()
      .toBuffer();
    behaviour.cutout = async () => ({ bytes: new Uint8Array(transparent), mimeType: "image/png", width: 50, height: 50 });
    await step((await row(productId, "cutout")).id, providers);
    await step((await row(productId, "suggest")).id, providers);
    await step(onModel.id, providers);
    expect(calls.start[0]).toMatchObject({ title: "Blue tee", modelId: "womenswear" });
    expect(calls.start[0].garment.mimeType).toBe("image/jpeg");
    for (const channel of await pixel(calls.start[0].garment.bytes)) expect(channel).toBeGreaterThan(250);
  });

  it("sends the original photo when the cutout and the name are mocks", async () => {
    const productId = await draft({ skipCutout: false });
    const mock = fakeProviders({ isMock: true });
    await step((await row(productId, "cutout")).id, mock.providers);
    await step((await row(productId, "suggest")).id, mock.providers);
    const { providers, calls } = fakeProviders();
    await step((await row(productId)).id, providers);
    expect(calls.start[0].title).toBeUndefined();
    const [r, g, b] = await pixel(calls.start[0].garment.bytes);
    expect(b).toBeGreaterThan(r + g - 60);
  });
});
