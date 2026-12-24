// lib/ai/types.ts
import type { ModelId } from "@/lib/shared/constants";
import type { AiErrorCode } from "@/lib/shared/result";
import type { ProductSuggestion } from "@/lib/shared/schemas";

export type ImageBytes = {
  bytes: Uint8Array;
  mimeType: "image/jpeg" | "image/png" | "image/webp";
  width: number;
  height: number;
};
type Provider = { readonly id: string; readonly isMock: boolean };

export interface CutoutProvider extends Provider {
  /** Transparent PNG or WebP of the same garment. */
  removeBackground(image: ImageBytes, signal: AbortSignal): Promise<ImageBytes>;
}

export type OnModelPoll =
  | { status: "pending" }
  | { status: "succeeded"; image: ImageBytes } // bytes exactly as downloaded
  | { status: "failed"; code: AiErrorCode };

export interface OnModelProvider extends Provider {
  /** Same idempotencyKey must return the same providerJobId and never charge twice. */
  start(
    input: { garment: ImageBytes; modelId: ModelId; title?: string; idempotencyKey: string },
    signal: AbortSignal,
  ): Promise<{ providerJobId: string }>;
  poll(providerJobId: string, signal: AbortSignal): Promise<OnModelPoll>;
}

export interface VisionProvider extends Provider {
  /** Validated with productSuggestionSchema. Never price nor size. */
  suggest(image: ImageBytes, signal: AbortSignal): Promise<ProductSuggestion>;
}

/** The only error a provider may throw. transient: the same call can be repeated later. */
export class AiProviderError extends Error {
  constructor(
    readonly code: AiErrorCode,
    readonly transient: boolean,
    readonly retryAfterMs?: number,
  ) {
    super(code);
    this.name = "AiProviderError";
  }
}
