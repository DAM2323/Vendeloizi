import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { retryAiJob } from "@/lib/server/actions/ai";
import { getAiProgress } from "@/lib/server/queries";
import { AI_STEPS } from "@/lib/shared/constants";
import * as app from "./helpers/app";
import { fakeProviders } from "./helpers/fakes";

vi.mock("next/headers", async () => (await import("./helpers/next")).headersMock);
vi.mock("next/cache", async () => (await import("./helpers/next")).cacheMock);

let alice: app.Seller;
let bob: app.Seller;
const saved = { ...process.env };

beforeAll(async () => {
  [alice, bob] = [await app.createSeller(), await app.createSeller()];
});
beforeEach(async () => {
  // The global counters are shared with every other test run today.
  await app.admin.from("ai_usage").delete().neq("scope", "");
  for (const [key, value] of Object.entries(saved)) if (key.startsWith("AI_")) process.env[key] = value;
});
afterAll(async () => {
  await app.admin.from("ai_usage").delete().neq("scope", "");
  await app.cleanup();
});

const setLimit = (scope: "STORE" | "GLOBAL", value: number) => {
  process.env[`AI_${scope}_DAILY_LIMIT_ON_MODEL`] = String(value);
};

/** Advancing a job that is already over its limit must not reach any provider. */
async function expectBlocked(seller: app.Seller, productId: string, code: string) {
  const job = await app.jobOf(productId, "on_model");
  expect(job).toMatchObject({ status: "failed", error_code: code });
  const { providers, calls } = fakeProviders();
  const result = app.unwrap(await app.advance(seller, job.id, providers));
  expect(result.retryAfterMs).toBeNull();
  expect(calls.start).toHaveLength(0);
  const view = app.unwrap(await seller.run(() => getAiProgress(productId))).jobs.find((j) => j.step === "on_model");
  expect(view).toMatchObject({ errorCode: code, canRetry: false });
}

describe("daily AI limits", () => {
  it("blocks one store without affecting another", async () => {
    setLimit("STORE", 2);
    const first = await app.upload(alice.jar);
    const second = await app.upload(alice.jar);
    const third = await app.upload(alice.jar);
    expect(third.status).toBe(201);
    for (const { productId } of [first, second]) expect((await app.jobOf(productId, "on_model")).status).toBe("queued");
    await expectBlocked(alice, third.productId, "AI_LIMIT_REACHED");
    expect((await app.jobOf(third.productId, "cutout")).status).toBe("queued");
    expect(await app.usage(alice.store.id, "on_model")).toBe(2);

    const other = await app.upload(bob.jar);
    expect((await app.jobOf(other.productId, "on_model")).status).toBe("queued");
  });

  it("stops every store once the global limit is used up", async () => {
    setLimit("GLOBAL", 3);
    const results = [];
    for (const seller of [alice, bob, alice, bob, alice]) {
      results.push({ seller, ...(await app.upload(seller.jar)) });
    }
    const statuses = await Promise.all(results.map(async (r) => (await app.jobOf(r.productId, "on_model")).status));
    expect(statuses).toEqual(["queued", "queued", "queued", "failed", "failed"]);
    expect(await app.usage("global", "on_model")).toBe(3);
    await expectBlocked(results[3].seller, results[3].productId, "AI_LIMIT_REACHED");
    await expectBlocked(results[4].seller, results[4].productId, "AI_LIMIT_REACHED");
  });

  it("never exceeds the limit under concurrent requests", async () => {
    const limits = { store: { on_model: 100 }, global: { on_model: 5 } };
    const results = await Promise.all(
      Array.from({ length: 30 }, (_, i) =>
        app.admin.rpc("consume_ai_quota", {
          p_store_id: (i % 2 ? alice : bob).store.id,
          p_step: "on_model",
          p_limits: limits,
        }),
      ),
    );
    expect(results.filter((r) => r.data === true)).toHaveLength(5);
    expect(results.filter((r) => r.data === false)).toHaveLength(25);
    expect(await app.usage("global", "on_model")).toBe(5);
  });

  it("charges a new attempt and refuses it when the limit is reached", async () => {
    setLimit("STORE", 2);
    const { productId } = await app.upload(alice.jar);
    const job = await app.jobOf(productId, "on_model");
    const fail = (id: string) =>
      app.admin.from("ai_jobs").update({ status: "failed", error_code: "AI_PROVIDER_FAILED" }).eq("id", id);
    await fail(job.id);
    const retried = app.unwrap(await alice.run(() => retryAiJob(job.id)));
    expect(retried.jobId).not.toBe(job.id);
    expect(await app.usage(alice.store.id, "on_model")).toBe(2);
    await fail(retried.jobId);
    expect(app.codeOf(await alice.run(() => retryAiJob(retried.jobId)))).toBe("AI_LIMIT_REACHED");
    expect(app.codeOf(await alice.run(() => retryAiJob(job.id)))).toBe("JOB_NOT_RETRYABLE");
    expect((await app.jobsOf(productId)).filter((j) => j.step === "on_model")).toHaveLength(2);
  });
});

describe('uploading with "No model preview"', () => {
  it("charges nothing, never calls the provider and cannot be retried", async () => {
    const { productId } = await app.upload(alice.jar, { modelId: "none" });
    expect(await app.usage(alice.store.id, "on_model")).toBe(0);
    expect(await app.usage("global", "on_model")).toBe(0);
    for (const step of AI_STEPS.filter((s) => s !== "on_model")) {
      expect(await app.usage(alice.store.id, step)).toBe(1);
    }
    await expectBlocked(alice, productId, "AI_NOT_CONFIGURED");

    const job = await app.jobOf(productId, "on_model");
    expect(app.codeOf(await alice.run(() => retryAiJob(job.id)))).toBe("JOB_NOT_RETRYABLE");
    const direct = await app.admin.rpc("retry_ai_job", {
      p_job_id: job.id,
      p_limits: { store: { on_model: 9 }, global: { on_model: 9 } },
    });
    expect(direct.error?.message).toBe("JOB_NOT_RETRYABLE");
    expect(await app.usage("global", "on_model")).toBe(0);
    expect((await app.jobsOf(productId)).filter((j) => j.step === "on_model")).toHaveLength(1);
  });
});
