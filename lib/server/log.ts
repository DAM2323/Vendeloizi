import "server-only";

// Only name, code and message: error objects may carry request headers with keys.
export function logError(context: string, error: unknown): void {
  const e = (error ?? {}) as { name?: unknown; code?: unknown; message?: unknown };
  console.error(`[${context}]`, e.name ?? "", e.code ?? "", e.message ?? String(error));
}
