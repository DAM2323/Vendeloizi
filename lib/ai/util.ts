import sharp from "sharp";
import { AiProviderError, type ImageBytes } from "./types";

export const transient = (retryAfterMs?: number) =>
  new AiProviderError("AI_UNAVAILABLE", true, retryAfterMs);

export function abortError(signal: AbortSignal): AiProviderError {
  return signal.reason instanceof AiProviderError ? signal.reason : transient();
}

export function throwIfAborted(signal: AbortSignal): void {
  if (signal.aborted) throw abortError(signal);
}

/** Settles as soon as the signal aborts, even if the underlying work cannot be cancelled. */
export function abortable<T>(work: Promise<T>, signal: AbortSignal): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const onAbort = () => reject(abortError(signal));
    if (signal.aborted) onAbort();
    else signal.addEventListener("abort", onAbort, { once: true });
    work.then(resolve, reject).finally(() => signal.removeEventListener("abort", onAbort));
  });
}

export function parseRetryAfterMs(value: string | null): number | undefined {
  if (!value) return undefined;
  const seconds = Number(value);
  const ms = Number.isFinite(seconds) ? seconds * 1000 : Date.parse(value) - Date.now();
  return Number.isNaN(ms) ? undefined : Math.max(0, ms);
}

const MIME = { jpeg: "image/jpeg", png: "image/png", webp: "image/webp" } as const;

/** Reads type and size from the header. The bytes are returned untouched. */
export async function describeImage(bytes: Uint8Array): Promise<ImageBytes | null> {
  try {
    const { format, width, height } = await sharp(bytes).metadata();
    const mimeType = MIME[format as keyof typeof MIME];
    return mimeType && width && height ? { bytes, mimeType, width, height } : null;
  } catch {
    return null;
  }
}
