import { readFile } from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";
import type { AiStep } from "@/lib/shared/constants";
import { AiProviderError, type ImageBytes } from "../types";
import { abortError, throwIfAborted } from "../util";

export function mockLatencyMs(): number {
  const raw = process.env.MOCK_AI_LATENCY_MS?.trim();
  const ms = raw ? Number(raw) : NaN;
  return Number.isFinite(ms) && ms >= 0 ? ms : 1500;
}

export function mockShouldFail(step: AiStep): boolean {
  return (process.env.MOCK_AI_FAIL ?? "").split(",").some((s) => s.trim() === step);
}

export async function mockStep(step: AiStep, signal: AbortSignal): Promise<void> {
  throwIfAborted(signal);
  await new Promise<void>((resolve, reject) => {
    const onAbort = () => {
      clearTimeout(timer);
      reject(abortError(signal));
    };
    const timer = setTimeout(() => {
      signal.removeEventListener("abort", onAbort);
      resolve();
    }, mockLatencyMs());
    signal.addEventListener("abort", onAbort, { once: true });
  });
  if (mockShouldFail(step)) throw new AiProviderError("AI_PROVIDER_FAILED", false);
}

export const mockAsset = (name: string) =>
  readFile(path.join(process.cwd(), "lib", "ai", "assets", name));

/** Writes MOCK into the pixels themselves, so the label travels with the file. */
export async function stamp(input: Uint8Array, format: "jpeg" | "webp"): Promise<ImageBytes> {
  const base = await sharp(input).rotate().png().toBuffer({ resolveWithObject: true });
  const { width, height } = base.info;
  const mark = await sharp(await mockAsset("mock-stamp.png"))
    .resize({
      width: Math.max(1, Math.round(width * 0.8)),
      height: Math.max(1, Math.round(height * 0.8)),
      fit: "inside",
    })
    .toBuffer();
  const out = sharp(base.data).composite([{ input: mark, gravity: "centre" }]);
  const bytes = await (format === "jpeg" ? out.jpeg({ quality: 85 }) : out.webp({ quality: 90 })).toBuffer();
  return { bytes: new Uint8Array(bytes), mimeType: `image/${format}`, width, height };
}
