import "server-only";
import type { ErrorCode, Result } from "@/lib/shared/result";

const STATUS: Partial<Record<ErrorCode, number>> = {
  VALIDATION: 400,
  UNSUPPORTED_FILE: 400,
  INVALID_IMAGE: 400,
  UNAUTHENTICATED: 401,
  FORBIDDEN: 403,
  NOT_FOUND: 404,
  STORE_REQUIRED: 409,
  FILE_TOO_LARGE: 413,
};

export function jsonResult<T>(result: Result<T>, status = 200): Response {
  return Response.json(result, {
    status: result.ok ? status : (STATUS[result.error.code] ?? 500),
    headers: { "Cache-Control": "no-store" },
  });
}

/** Cross-site POSTs carry a foreign Origin; a missing one is rejected too. */
export function isSameOrigin(request: Request): boolean {
  const origin = request.headers.get("origin");
  const host = request.headers.get("x-forwarded-host") ?? request.headers.get("host");
  if (!origin || !host) return false;
  try {
    return new URL(origin).host === host;
  } catch {
    return false;
  }
}

/** null when the body exceeds the cap, even without a Content-Length header. */
export async function readBody(request: Request, maxBytes: number): Promise<Uint8Array<ArrayBuffer> | null> {
  if (Number(request.headers.get("content-length") ?? 0) > maxBytes) return null;
  const chunks: Uint8Array[] = [];
  let size = 0;
  if (request.body) {
    const reader = request.body.getReader();
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > maxBytes) {
        await reader.cancel();
        return null;
      }
      chunks.push(value);
    }
  }
  const body = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    body.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return body;
}
