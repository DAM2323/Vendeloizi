// Server only. API reference: https://clothsyai.fabricvton.com/docs/api
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import path from "node:path";
import {
  Clothsy,
  ClothsyError,
  ConnectionError,
  MAX_IMAGE_BYTES,
  RateLimitError,
  type FetchLike,
} from "clothsy-ai";
import sharp from "sharp";
import type { ModelId } from "@/lib/shared/constants";
import { AiProviderError, type ImageBytes, type OnModelProvider } from "./types";
import { abortable, abortError, describeImage, parseRetryAfterMs, throwIfAborted, transient } from "./util";

/** Matches the size limit of the storage bucket. */
export const MAX_RESULT_BYTES = 10 * 1024 * 1024;
const REQUEST_TIMEOUT_MS = 10_000;
const DOWNLOAD_TIMEOUT_MS = 15_000;
// The SDK sleeps up to 30 s on a 429. Longer waits are handed back to the caller instead.
const MAX_INLINE_RETRY_AFTER_MS = 2_000;
const MODEL_CACHE_MS = 23 * 60 * 60 * 1000;

const modelUploads = new Map<string, { imageId: string; expiresAt: number }>();

export const modelPhotoPath = (modelId: ModelId) =>
  path.join(process.cwd(), "lib", "ai", "assets", "models", `${modelId}.jpg`);

export async function readModelPhoto(modelId: ModelId): Promise<Uint8Array> {
  const file = modelPhotoPath(modelId);
  const fail = (why: string) => {
    console.error(`[ai] Model photo ${file} ${why}. See lib/ai/assets/models/README.md.`);
    return new AiProviderError("AI_NOT_CONFIGURED", false);
  };
  let bytes: Buffer;
  try {
    bytes = await readFile(file);
  } catch {
    throw fail("is missing or unreadable");
  }
  if (bytes.byteLength > MAX_IMAGE_BYTES) throw fail("is larger than 4 MB");
  if ((await describeImage(bytes))?.mimeType !== "image/jpeg") throw fail("is not a JPEG");
  return new Uint8Array(bytes);
}

/** Clothsy takes JPEG or PNG up to 4 MB; anything else is converted to JPEG. */
export async function prepareGarment(
  image: ImageBytes,
): Promise<{ bytes: Uint8Array; contentType: "image/jpeg" | "image/png" }> {
  const { bytes, mimeType } = image;
  if (mimeType !== "image/webp" && bytes.byteLength <= MAX_IMAGE_BYTES) {
    return { bytes, contentType: mimeType };
  }
  try {
    for (const [side, quality] of [[2400, 92], [1600, 90], [1600, 80], [1200, 80]]) {
      const jpeg = await sharp(bytes)
        .rotate()
        .flatten({ background: "#ffffff" })
        .resize({ width: side, height: side, fit: "inside", withoutEnlargement: true })
        .jpeg({ quality, chromaSubsampling: "4:4:4" })
        .keepIccProfile()
        .toBuffer();
      if (jpeg.byteLength <= MAX_IMAGE_BYTES) {
        return { bytes: new Uint8Array(jpeg), contentType: "image/jpeg" };
      }
    }
  } catch {
    // Unreadable input is reported below.
  }
  throw new AiProviderError("AI_GARMENT_REJECTED", false);
}

type Stage = "model" | "other";

function toAiError(error: unknown, signal: AbortSignal, stage: Stage = "other"): AiProviderError {
  if (error instanceof AiProviderError) return error;
  if (signal.aborted) return abortError(signal);
  if (!(error instanceof ClothsyError)) return transient();
  if (error instanceof ConnectionError) return transient();

  const { code, status } = error;
  const fail = (aiCode: AiProviderError["code"]) => {
    console.error(`[ai] Clothsy rejected a ${stage === "model" ? "model photo " : ""}request: ${code} (${status ?? "no status"}).`);
    return new AiProviderError(aiCode, false);
  };
  if (error instanceof RateLimitError) {
    return transient(error.retryAfter === undefined ? undefined : error.retryAfter * 1000);
  }
  if (status && [429, 500, 502, 503, 504].includes(status)) return transient();
  if (code === "INVALID_RESPONSE") return transient();
  if (code === "INSUFFICIENT_CREDITS" || status === 402) return fail("AI_CREDITS_EXHAUSTED");
  if (["INVALID_API_KEY", "MISSING_API_KEY", "PERSON_PHOTO_REJECTED", "CONSENT_REQUIRED"].includes(code) || status === 401) {
    return fail("AI_NOT_CONFIGURED");
  }
  if (["GARMENT_REJECTED", "IMAGE_REJECTED", "UNSUPPORTED_IMAGE", "IMAGE_TOO_LARGE"].includes(code) || status === 413) {
    // A rejected model photo is our setup problem, not the seller's garment.
    return fail(stage === "model" ? "AI_NOT_CONFIGURED" : "AI_GARMENT_REJECTED");
  }
  if (code === "INVALID_IMAGE_ID") {
    modelUploads.clear();
    return transient();
  }
  return fail("AI_PROVIDER_FAILED");
}

export type ClothsyProviderOptions = {
  apiKey: string;
  /** Test seam. */
  fetch?: FetchLike;
};

export function createClothsyProvider(options: ClothsyProviderOptions): OnModelProvider {
  const baseFetch: FetchLike = options.fetch ?? ((input, init) => fetch(input, init));

  // One client per operation, so that the caller's signal also covers uploads,
  // which the SDK does not let us abort.
  function session(signal: AbortSignal) {
    throwIfAborted(signal);
    const giveUp = new AbortController();
    const combined = AbortSignal.any([signal, giveUp.signal]);
    const client = new Clothsy({
      apiKey: options.apiKey,
      maxRetries: 1,
      timeoutMs: REQUEST_TIMEOUT_MS,
      fetch: async (input, init) => {
        if (combined.aborted) throw abortError(combined);
        const res = await baseFetch(input, {
          ...init,
          signal: init?.signal ? AbortSignal.any([init.signal, combined]) : combined,
        });
        const wait = res.status === 429 ? parseRetryAfterMs(res.headers.get("retry-after")) : undefined;
        if (wait !== undefined && wait > MAX_INLINE_RETRY_AFTER_MS) {
          const reason = transient(wait);
          giveUp.abort(reason);
          throw reason;
        }
        return res;
      },
    });
    return { client, signal: combined };
  }

  async function download(resultUrl: string, signal: AbortSignal): Promise<ImageBytes> {
    const failed = () => new AiProviderError("AI_PROVIDER_FAILED", false);
    const isHttps = (url: string) => URL.canParse(url) && new URL(url).protocol === "https:";
    if (!isHttps(resultUrl)) throw failed();

    const limited = AbortSignal.any([signal, AbortSignal.timeout(DOWNLOAD_TIMEOUT_MS)]);
    const read = async () => {
      const res = await baseFetch(resultUrl, { signal: limited });
      try {
        if ([403, 404, 410].includes(res.status)) throw new AiProviderError("AI_RESULT_EXPIRED", false);
        if (res.status === 429 || res.status >= 500) {
          throw transient(parseRetryAfterMs(res.headers.get("retry-after")));
        }
        if (!res.ok || (res.url && !isHttps(res.url))) throw failed();
        if (Number(res.headers.get("content-length")) > MAX_RESULT_BYTES) throw failed();
        const chunks: Uint8Array[] = [];
        let size = 0;
        for await (const chunk of res.body ?? []) {
          size += chunk.byteLength;
          if (size > MAX_RESULT_BYTES) throw failed();
          chunks.push(chunk);
        }
        return new Uint8Array(Buffer.concat(chunks));
      } finally {
        if (!res.bodyUsed) await res.body?.cancel().catch(() => {});
      }
    };
    let bytes: Uint8Array;
    try {
      bytes = await abortable(read(), limited);
    } catch (error) {
      throw error instanceof AiProviderError ? error : transient();
    }
    const image = await describeImage(bytes);
    if (!image) throw failed();
    return image;
  }

  return {
    id: "clothsy",
    isMock: false,

    async start({ garment, modelId, title, idempotencyKey }, outer) {
      const { client, signal } = session(outer);
      let stage: Stage = "other";
      try {
        const model = await readModelPhoto(modelId);
        const prepared = await prepareGarment(garment);

        const cacheKey = createHash("sha256").update(options.apiKey).update(model).digest("hex");
        let cached = modelUploads.get(cacheKey);
        if (!cached || cached.expiresAt <= Date.now()) {
          stage = "model";
          const uploaded = await abortable(client.images.upload(model, { contentType: "image/jpeg" }), signal);
          const expiresAt = Date.parse(uploaded.expiresAt) - 60_000;
          cached = {
            imageId: uploaded.id,
            expiresAt: Math.min(Date.now() + MODEL_CACHE_MS, Number.isNaN(expiresAt) ? Infinity : expiresAt),
          };
          modelUploads.set(cacheKey, cached);
          stage = "other";
        }

        const { id: garmentId } = await abortable(
          client.images.upload(prepared.bytes, { contentType: prepared.contentType }),
          signal,
        );
        const label = title?.trim().slice(0, 120);
        const tryOn = await client.tryons.create(
          {
            person: { imageId: cached.imageId },
            garment: { imageId: garmentId },
            ...(label ? { title: label } : {}),
            // Truthful only because the model is a generated adult and the garment is the seller's.
            consent: true,
            idempotencyKey,
          },
          { signal },
        );
        if (!tryOn.id || tryOn.id === "undefined") throw transient();
        return { providerJobId: tryOn.id };
      } catch (error) {
        throw toAiError(error, signal, stage);
      }
    },

    async poll(providerJobId, outer) {
      const { client, signal } = session(outer);
      try {
        const tryOn = await client.tryons.retrieve(providerJobId, { signal });
        if (tryOn.status === "failed") return { status: "failed", code: "AI_PROVIDER_FAILED" };
        if (tryOn.status !== "success" || !tryOn.resultUrl) return { status: "pending" };
        return { status: "succeeded", image: await download(tryOn.resultUrl, signal) };
      } catch (error) {
        throw toAiError(error, signal);
      }
    },
  };
}
