import sharp from "sharp";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { createClothsyProvider, MAX_RESULT_BYTES, prepareGarment } from "../clothsy";
import { AiProviderError, type ImageBytes } from "../types";
import { json, never, picture, withXmp } from "./helpers";

const fsMock = vi.hoisted(() => ({ model: null as Uint8Array | null }));
vi.mock("node:fs/promises", async (original) => {
  const real = await original<typeof import("node:fs/promises")>();
  return {
    ...real,
    readFile: (async (file: string, ...rest: []) => {
      if (!String(file).includes("assets/models/")) return real.readFile(file, ...rest);
      if (!fsMock.model) throw new Error("ENOENT");
      return Buffer.from(fsMock.model);
    }) as typeof real.readFile,
  };
});

const API = "https://api.clothsyai.fabricvton.com/api/v1";
const RESULT = "https://results.example.test/r.jpg";

let garment: ImageBytes;
let model: Uint8Array;
let resultBytes: Uint8Array;

type Call = { url: string; method: string; headers: Headers; body: unknown; signal?: AbortSignal | null };
type Handler = (call: Call) => Response | Promise<Response> | undefined;

/** Fake of the documented API. `override` answers first; undefined falls through. */
function fakeApi(override: Handler = () => undefined) {
  const calls: Call[] = [];
  let uploads = 0;
  const fetch = async (input: string | URL | Request, init?: RequestInit) => {
    const call: Call = {
      url: String(input),
      method: init?.method ?? "GET",
      headers: new Headers(init?.headers),
      body: init?.body,
      signal: init?.signal,
    };
    calls.push(call);
    const answer = await override(call);
    if (answer) return answer;
    if (call.url === `${API}/images`) {
      return json(200, { id: `img_${++uploads}`, expiresAt: new Date(Date.now() + 86_400_000).toISOString() });
    }
    if (call.url === `${API}/tryons`) return json(202, { id: "try_1", status: "pending" });
    if (call.url === `${API}/tryons/try_1`) return json(200, { id: "try_1", status: "success", resultUrl: RESULT });
    if (call.url === RESULT) return new Response(Buffer.from(resultBytes));
    return json(404, { code: "NOT_FOUND" });
  };
  return { calls, fetch, provider: createClothsyProvider({ apiKey: "test-key", fetch }) };
}

const start = (provider: ReturnType<typeof fakeApi>["provider"], signal = never()) =>
  provider.start({ garment, modelId: "womenswear", title: "x".repeat(200), idempotencyKey: "vlz-12345678" }, signal);

const caught = async (work: Promise<unknown>) => {
  const error = await work.then(
    () => undefined,
    (e: unknown) => e,
  );
  expect(error).toBeInstanceOf(AiProviderError);
  return error as AiProviderError;
};

const at = (path: string, respond: () => Response): Handler => (call) =>
  call.url === path ? respond() : undefined;

beforeAll(async () => {
  garment = await picture("jpeg");
  resultBytes = withXmp((await picture("jpeg", 90, 120)).bytes, "<x:xmpmeta>AI generated</x:xmpmeta>");
});

let run = 0;
beforeEach(async () => {
  // A different model photo per test keeps the upload cache from leaking between tests.
  model = (await picture("jpeg", 50, 100 + ++run)).bytes;
  fsMock.model = model;
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => vi.restoreAllMocks());

describe("happy path", () => {
  it("uploads both photos, creates the try-on and returns the exact bytes", async () => {
    const api = fakeApi();
    expect(await start(api.provider)).toEqual({ providerJobId: "try_1" });
    expect(api.calls.map((c) => c.url)).toEqual([`${API}/images`, `${API}/images`, `${API}/tryons`]);
    const create = api.calls[2];
    expect(create.headers.get("idempotency-key")).toBe("vlz-12345678");
    expect(JSON.parse(create.body as string)).toEqual({
      personImageId: "img_1",
      garmentImageId: "img_2",
      title: "x".repeat(120),
      consent: true,
    });

    const result = await api.provider.poll("try_1", never());
    if (result.status !== "succeeded") throw new Error(result.status);
    expect(Buffer.from(result.image.bytes).equals(Buffer.from(resultBytes))).toBe(true);
    expect(result.image).toMatchObject({ mimeType: "image/jpeg", width: 90, height: 120 });
    expect(api.calls.at(-1)!.headers.has("authorization")).toBe(false);
  });

  it("reuses the uploaded model photo", async () => {
    const api = fakeApi();
    await start(api.provider);
    await start(api.provider);
    expect(api.calls.filter((c) => c.url === `${API}/images`)).toHaveLength(3);
  });

  it("retries once with the same idempotency key", async () => {
    let failures = 1;
    const api = fakeApi((c) =>
      c.url === `${API}/tryons` && failures-- > 0 ? json(503, { code: "UNAVAILABLE" }) : undefined,
    );
    await start(api.provider);
    const creates = api.calls.filter((c) => c.url === `${API}/tryons`);
    expect(creates.map((c) => c.headers.get("idempotency-key"))).toEqual(["vlz-12345678", "vlz-12345678"]);
  });

  it("reports pending and failed statuses", async () => {
    for (const [status, expected] of [
      ["pending", { status: "pending" }],
      ["failed", { status: "failed", code: "AI_PROVIDER_FAILED" }],
    ] as const) {
      const api = fakeApi(at(`${API}/tryons/try_1`, () => json(200, { id: "try_1", status, resultUrl: null })));
      expect(await api.provider.poll("try_1", never())).toEqual(expected);
    }
  });
});

describe("error mapping", () => {
  it.each([
    [500, "INTERNAL_ERROR", "AI_UNAVAILABLE", true],
    [502, "START_FAILED", "AI_UNAVAILABLE", true],
    [503, "UNAVAILABLE", "AI_UNAVAILABLE", true],
    [402, "INSUFFICIENT_CREDITS", "AI_CREDITS_EXHAUSTED", false],
    [401, "INVALID_API_KEY", "AI_NOT_CONFIGURED", false],
    [422, "PERSON_PHOTO_REJECTED", "AI_NOT_CONFIGURED", false],
    [403, "CONSENT_REQUIRED", "AI_NOT_CONFIGURED", false],
    [422, "GARMENT_REJECTED", "AI_GARMENT_REJECTED", false],
    [422, "IMAGE_REJECTED", "AI_GARMENT_REJECTED", false],
    [400, "UNSUPPORTED_IMAGE", "AI_GARMENT_REJECTED", false],
    [413, "IMAGE_TOO_LARGE", "AI_GARMENT_REJECTED", false],
    [400, "INVALID_IMAGE_ID", "AI_UNAVAILABLE", true],
    [400, "IMAGE_DOWNLOAD_FAILED", "AI_PROVIDER_FAILED", false],
  ])("%i %s", async (status, code, expected, isTransient) => {
    const api = fakeApi(at(`${API}/tryons`, () => json(status, { code, error: "nope" })));
    const error = await caught(start(api.provider));
    expect([error.code, error.transient]).toEqual([expected, isTransient]);
  });

  it("blames a rejected model photo on the setup, not the garment", async () => {
    const api = fakeApi(at(`${API}/images`, () => json(422, { code: "IMAGE_REJECTED" })));
    expect((await caught(start(api.provider))).code).toBe("AI_NOT_CONFIGURED");
  });

  it("forgets the cached model after INVALID_IMAGE_ID", async () => {
    let failures = 1;
    const api = fakeApi((c) =>
      c.url === `${API}/tryons` && failures-- > 0 ? json(400, { code: "INVALID_IMAGE_ID" }) : undefined,
    );
    await caught(start(api.provider));
    await start(api.provider);
    expect(api.calls.filter((c) => c.url === `${API}/images`)).toHaveLength(4);
  });

  it("hands a long Retry-After back without waiting", async () => {
    for (const path of [`${API}/images`, `${API}/tryons`]) {
      const api = fakeApi(at(path, () => json(429, { code: "RATE_LIMITED" }, { "retry-after": "20" })));
      const error = await caught(start(api.provider));
      expect([error.code, error.transient, error.retryAfterMs]).toEqual(["AI_UNAVAILABLE", true, 20_000]);
      expect(api.calls.filter((c) => c.url === path)).toHaveLength(1);
    }
  });

  it("maps network failures", async () => {
    const api = fakeApi(() => {
      throw new TypeError("fetch failed");
    });
    const error = await caught(api.provider.poll("try_1", never()));
    expect([error.code, error.transient]).toEqual(["AI_UNAVAILABLE", true]);
  });

  it.each([403, 404, 410])("treats a result URL answering %i as expired", async (status) => {
    const api = fakeApi(at(RESULT, () => new Response("gone", { status })));
    const error = await caught(api.provider.poll("try_1", never()));
    expect([error.code, error.transient]).toEqual(["AI_RESULT_EXPIRED", false]);
  });

  it("refuses non-https, oversized and non-image results", async () => {
    const cases: Handler[] = [
      at(`${API}/tryons/try_1`, () => json(200, { id: "try_1", status: "success", resultUrl: "http://x.test/a.jpg" })),
      at(RESULT, () => new Response(new Uint8Array(MAX_RESULT_BYTES + 1))),
      at(RESULT, () => new Response("<html></html>")),
    ];
    for (const handler of cases) {
      const api = fakeApi(handler);
      expect((await caught(api.provider.poll("try_1", never()))).code).toBe("AI_PROVIDER_FAILED");
    }
  });

  it("reports a missing model photo without calling the API", async () => {
    fsMock.model = null;
    const api = fakeApi();
    const error = await caught(start(api.provider));
    expect([error.code, error.transient]).toEqual(["AI_NOT_CONFIGURED", false]);
    expect(api.calls).toHaveLength(0);
  });
});

describe("abort", () => {
  const hang = (path: string): Handler => (c) =>
    c.url === path ? new Promise<Response>((_, reject) => c.signal?.addEventListener("abort", () => reject(c.signal!.reason))) : undefined;

  it.each([`${API}/images`, `${API}/tryons`])("stops promptly while waiting on %s", async (path) => {
    const controller = new AbortController();
    const api = fakeApi(hang(path));
    setTimeout(() => controller.abort(), 100);
    const began = Date.now();
    const error = await caught(start(api.provider, controller.signal));
    expect(error.transient).toBe(true);
    expect(Date.now() - began).toBeLessThan(800);
    expect(api.calls.find((c) => c.url === path)!.signal?.aborted).toBe(true);
  });

  it("stops during the download", async () => {
    const controller = new AbortController();
    const api = fakeApi(hang(RESULT));
    setTimeout(() => controller.abort(), 100);
    expect((await caught(api.provider.poll("try_1", controller.signal))).transient).toBe(true);
  });

  it("does nothing when already aborted", async () => {
    const api = fakeApi();
    await caught(start(api.provider, AbortSignal.abort()));
    expect(api.calls).toHaveLength(0);
  });
});

describe("prepareGarment", () => {
  it("sends small JPEG and PNG untouched", async () => {
    for (const format of ["jpeg", "png"] as const) {
      const image = await picture(format);
      expect((await prepareGarment(image)).bytes).toBe(image.bytes);
    }
  });

  it("converts WebP to JPEG", async () => {
    const out = await prepareGarment(await picture("webp"));
    expect(out.contentType).toBe("image/jpeg");
    expect((await sharp(out.bytes).metadata()).format).toBe("jpeg");
  });

  it("shrinks files over 4 MB", async () => {
    const noise = Buffer.alloc(1600 * 1600 * 3);
    for (let i = 0; i < noise.length; i++) noise[i] = (Math.random() * 256) | 0;
    const png = await sharp(noise, { raw: { width: 1600, height: 1600, channels: 3 } }).png().toBuffer();
    const out = await prepareGarment({ bytes: png, mimeType: "image/png", width: 1600, height: 1600 });
    expect(png.byteLength).toBeGreaterThan(4 * 1024 * 1024);
    expect(out.bytes.byteLength).toBeLessThanOrEqual(4 * 1024 * 1024);
  });
});
