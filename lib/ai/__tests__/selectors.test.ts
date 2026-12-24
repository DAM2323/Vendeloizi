import sharp from "sharp";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getCutoutProvider, getOnModelProvider, getVisionProvider } from "../index";
import { never, picture } from "./helpers";

const steps = [
  { get: getCutoutProvider, env: "AI_CUTOUT_PROVIDER", real: "u2netp", key: null },
  { get: getOnModelProvider, env: "AI_ON_MODEL_PROVIDER", real: "clothsy", key: "CLOTHSY_API_KEY" },
  { get: getVisionProvider, env: "AI_VISION_PROVIDER", real: "gemini", key: "VISION_API_KEY" },
];

let warn: ReturnType<typeof vi.spyOn>;
beforeEach(() => {
  warn = vi.spyOn(console, "warn").mockImplementation(() => {});
  for (const { env, key } of steps) {
    vi.stubEnv(env, "");
    if (key) vi.stubEnv(key, "");
  }
  vi.stubEnv("MOCK_AI_LATENCY_MS", "0");
  vi.stubEnv("MOCK_AI_FAIL", "");
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe.each(steps)("$env", ({ get, env, real, key }) => {
  it("is the mock when unset or mock, even with a key present", () => {
    if (key) vi.stubEnv(key, "secret-value");
    for (const value of ["", "mock"]) {
      vi.stubEnv(env, value);
      expect(get()).toMatchObject({ id: "mock", isMock: true });
    }
    expect(warn).not.toHaveBeenCalled();
  });

  it("is off when asked", () => {
    vi.stubEnv(env, "off");
    expect(get()).toMatchObject({ id: "off", isMock: false });
  });

  it("uses the real provider when it is named and has what it needs", () => {
    vi.stubEnv(env, ` ${real.toUpperCase()} `);
    if (key) vi.stubEnv(key, "secret-value");
    expect(get()).toMatchObject({ id: real, isMock: false });
  });

  it.runIf(key)("falls back to the mock without a key and warns without values", () => {
    vi.stubEnv(env, real);
    expect(get().isMock).toBe(true);
    expect(warn).toHaveBeenCalledOnce();
    expect(String(warn.mock.calls[0])).toContain(key!);
  });

  it("falls back to the mock for unknown names and never echoes them", () => {
    for (const value of ["sk-pasted-by-mistake", "toString"]) {
      vi.stubEnv(env, value);
      expect(get().isMock).toBe(true);
    }
    expect(String(warn.mock.calls)).not.toContain("sk-pasted");
  });
});

it("off providers refuse without retry", async () => {
  for (const { env } of steps) vi.stubEnv(env, "off");
  const image = await picture("jpeg");
  const refused = { code: "AI_NOT_CONFIGURED", transient: false };
  await expect(getCutoutProvider().removeBackground(image, never())).rejects.toMatchObject(refused);
  await expect(getOnModelProvider().poll("x", never())).rejects.toMatchObject(refused);
  await expect(getVisionProvider().suggest(image, never())).rejects.toMatchObject(refused);
});

describe("mocks", () => {
  it("stamps the cutout without changing its size", async () => {
    const image = await picture("jpeg", 600, 800);
    const out = await getCutoutProvider().removeBackground(image, never());
    expect(out).toMatchObject({ width: 600, height: 800, mimeType: "image/webp" });
    const stats = await sharp(out.bytes).stats();
    expect(stats.channels[1].max).toBeGreaterThan(180);
  });

  it("stamps very small photos too", async () => {
    const out = await getCutoutProvider().removeBackground(await picture("png", 8, 8), never());
    expect(out.width).toBe(8);
  });

  it("returns fixed suggestions", async () => {
    await expect(getVisionProvider().suggest(await picture("jpeg"), never())).resolves.toEqual({
      name: "Sample garment",
      category: "other",
      color: null,
    });
  });

  it("is idempotent, waits for the latency and returns a stamped silhouette", async () => {
    vi.stubEnv("MOCK_AI_LATENCY_MS", "50");
    const provider = getOnModelProvider();
    const input = { garment: await picture("jpeg"), modelId: "menswear" as const, idempotencyKey: "vlz-mock-key" };
    const first = await provider.start(input, never());
    expect(await getOnModelProvider().start(input, never())).toEqual(first);
    expect(await provider.poll(first.providerJobId, never())).toEqual({ status: "pending" });
    await new Promise((resolve) => setTimeout(resolve, 70));
    await expect(provider.poll(first.providerJobId, never())).resolves.toMatchObject({
      status: "succeeded",
      image: { mimeType: "image/jpeg", width: 900, height: 1200 },
    });
  });

  it("fails the steps listed in MOCK_AI_FAIL", async () => {
    vi.stubEnv("MOCK_AI_FAIL", "cutout, suggest,on_model");
    const image = await picture("jpeg");
    const failed = { code: "AI_PROVIDER_FAILED", transient: false };
    await expect(getCutoutProvider().removeBackground(image, never())).rejects.toMatchObject(failed);
    await expect(getVisionProvider().suggest(image, never())).rejects.toMatchObject(failed);
    const provider = getOnModelProvider();
    const { providerJobId } = await provider.start(
      { garment: image, modelId: "womenswear", idempotencyKey: "vlz-fail-key" },
      never(),
    );
    await expect(provider.poll(providerJobId, never())).resolves.toEqual({
      status: "failed",
      code: "AI_PROVIDER_FAILED",
    });
  });

  it("respects abort during the latency", async () => {
    vi.stubEnv("MOCK_AI_LATENCY_MS", "5000");
    await expect(
      getVisionProvider().suggest(await picture("jpeg"), AbortSignal.timeout(20)),
    ).rejects.toMatchObject({ code: "AI_UNAVAILABLE", transient: true });
  });
});
