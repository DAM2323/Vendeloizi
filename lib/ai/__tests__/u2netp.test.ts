import sharp from "sharp";
import { describe, expect, it, vi } from "vitest";
import { toMask, u2netpCutout } from "../u2netp";
import { never, picture } from "./helpers";

const garment = () =>
  sharp({ create: { width: 600, height: 800, channels: 3, background: "#f0f0f0" } })
    .composite([{ input: { create: { width: 300, height: 400, channels: 3, background: "#c81e28" } }, gravity: "centre" }])
    .png()
    .toBuffer();

const alphaAt = (data: Buffer, x: number, y: number) => data[(y * 600 + x) * 4 + 3];

describe("toMask", () => {
  const map = (share: number, high = 0.9) =>
    Float32Array.from({ length: 1000 }, (_, i) => (i < share * 1000 ? high : 0.01));

  it("accepts a plausible mask", () => {
    expect(toMask(map(0.4))[0]).toBe(255);
  });

  it.each([
    ["almost empty", map(0.005)],
    ["almost full", map(0.99)],
    ["without any confident pixel", map(0.4, 0.2)],
    ["flat", new Float32Array(1000).fill(0.9)],
  ])("rejects a mask that is %s", (_label, prediction) => {
    expect(() => toMask(prediction)).toThrow("AI_PROVIDER_FAILED");
  });
});

describe("u2netp", { timeout: 30_000 }, () => {
  it("only adds alpha, at full resolution", async () => {
    const bytes = new Uint8Array(await garment());
    const out = await u2netpCutout.removeBackground(
      { bytes, mimeType: "image/png", width: 600, height: 800 },
      never(),
    );
    expect(out).toMatchObject({ width: 600, height: 800, mimeType: "image/webp" });
    const before = await sharp(bytes).ensureAlpha().raw().toBuffer();
    const after = await sharp(out.bytes).raw().toBuffer();
    let changed = 0;
    for (let i = 0; i < after.length; i += 4) {
      if (after[i + 3] === 0) continue;
      if (after[i] !== before[i] || after[i + 1] !== before[i + 1] || after[i + 2] !== before[i + 2]) changed++;
    }
    expect(changed).toBe(0);
    expect(alphaAt(after, 300, 400)).toBeGreaterThan(240);
    expect(alphaAt(after, 5, 5)).toBeLessThan(15);
  });

  it("rejects a blank photo", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    await expect(u2netpCutout.removeBackground(await picture("jpeg", 300, 400), never())).rejects.toMatchObject({
      code: "AI_PROVIDER_FAILED",
    });
  });

  it("respects abort", async () => {
    await expect(
      u2netpCutout.removeBackground(await picture("jpeg"), AbortSignal.abort()),
    ).rejects.toMatchObject({ code: "AI_UNAVAILABLE", transient: true });
  });
});
