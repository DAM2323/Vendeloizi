import sharp from "sharp";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createGeminiProvider, DEFAULT_GEMINI_MODEL } from "../gemini";
import { json, never, picture } from "./helpers";

const answer = (text: string) => json(200, { candidates: [{ content: { parts: [{ text }] } }] });
const good = { name: "Red tee", category: "t-shirt", color: "red" };

function setup(respond: () => Response | Promise<Response>, model?: string) {
  const fetch = vi.fn<typeof globalThis.fetch>(async () => respond());
  return { fetch, provider: createGeminiProvider({ apiKey: "secret-value", model, fetch }) };
}

beforeEach(() => vi.spyOn(console, "error").mockImplementation(() => {}));
afterEach(() => vi.restoreAllMocks());

describe("gemini", () => {
  it("sends the key in a header, a 768 px image and a closed schema", async () => {
    const { fetch, provider } = setup(() => answer(JSON.stringify(good)));
    await expect(provider.suggest(await picture("webp", 1200, 1600), never())).resolves.toEqual(good);

    const [url, init] = fetch.mock.calls[0];
    expect(String(url)).toContain(`/models/${DEFAULT_GEMINI_MODEL}:generateContent`);
    expect(String(url)).not.toContain("secret-value");
    expect(new Headers(init!.headers).get("x-goog-api-key")).toBe("secret-value");
    const body = JSON.parse(init!.body as string);
    const sent = Buffer.from(body.contents[0].parts[0].inlineData.data, "base64");
    expect(await sharp(sent).metadata()).toMatchObject({ format: "jpeg", width: 576, height: 768 });
    const schema = body.generationConfig.responseSchema;
    expect(schema.properties.category.enum).toContain("t-shirt");
    expect(Object.keys(schema.properties)).toEqual(["name", "category", "color"]);
  });

  it("allows another model", async () => {
    const { fetch, provider } = setup(() => answer(JSON.stringify(good)), "gemini-other");
    await provider.suggest(await picture("jpeg"), never());
    expect(String(fetch.mock.calls[0][0])).toContain("/models/gemini-other:");
  });

  it.each([
    ["not json", "Sure! It is a shirt."],
    ["a price", JSON.stringify({ ...good, price: 20 })],
    ["a size", JSON.stringify({ ...good, size: "M" })],
    ["an unknown category", JSON.stringify({ ...good, category: "cape" })],
    ["a missing field", JSON.stringify({ name: "Tee" })],
  ])("rejects %s", async (_label, text) => {
    const { provider } = setup(() => answer(text));
    await expect(provider.suggest(await picture("jpeg"), never())).rejects.toMatchObject({
      code: "AI_INVALID_OUTPUT",
      transient: false,
    });
  });

  it("drops a name that carries a price or a size", async () => {
    for (const name of ["Tee S/ 25", "Tee size M", "Tee $10"]) {
      const { provider } = setup(() => answer(JSON.stringify({ ...good, name })));
      await expect(provider.suggest(await picture("jpeg"), never())).resolves.toMatchObject({ name: null });
    }
  });

  it("treats a blocked answer as invalid output", async () => {
    const { provider } = setup(() => json(200, { promptFeedback: { blockReason: "SAFETY" } }));
    await expect(provider.suggest(await picture("jpeg"), never())).rejects.toMatchObject({
      code: "AI_INVALID_OUTPUT",
    });
  });

  it.each([
    [429, {}, "AI_UNAVAILABLE", true],
    [503, {}, "AI_UNAVAILABLE", true],
    [400, { error: { details: [{ reason: "API_KEY_INVALID" }] } }, "AI_NOT_CONFIGURED", false],
    [403, {}, "AI_NOT_CONFIGURED", false],
    [404, {}, "AI_NOT_CONFIGURED", false],
    [400, {}, "AI_PROVIDER_FAILED", false],
  ])("maps status %i", async (status, body, code, isTransient) => {
    const { provider } = setup(() => json(status, body));
    await expect(provider.suggest(await picture("jpeg"), never())).rejects.toMatchObject({
      code,
      transient: isTransient,
    });
  });

  it("maps network failures and abort to a transient error", async () => {
    const { provider } = setup(() => Promise.reject(new TypeError("fetch failed")));
    const unavailable = { code: "AI_UNAVAILABLE", transient: true };
    await expect(provider.suggest(await picture("jpeg"), never())).rejects.toMatchObject(unavailable);
    await expect(provider.suggest(await picture("jpeg"), AbortSignal.abort())).rejects.toMatchObject(unavailable);
  });
});
