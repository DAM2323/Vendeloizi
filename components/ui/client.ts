"use client";

import type { z } from "zod";
import { ERROR_MESSAGES, type AppError, type Result } from "@/lib/shared/result";

export const OFFLINE_MESSAGE = "No connection. Check your signal and try again.";

/** Runs a server action. A lost connection throws, so it is turned into a normal error. */
export async function run<T>(call: () => Promise<Result<T>>): Promise<Result<T>> {
  try {
    return await call();
  } catch {
    return { ok: false, error: { code: "INTERNAL", message: OFFLINE_MESSAGE } };
  }
}

/** Validates with the shared schema and returns errors in the same shape the server uses. */
export function check<S extends z.ZodType>(schema: S, value: unknown): Result<z.output<S>> {
  const parsed = schema.safeParse(value);
  if (parsed.success) return { ok: true, data: parsed.data };
  const fields: Record<string, string> = {};
  for (const issue of parsed.error.issues) fields[issue.path.join(".")] ??= issue.message;
  return { ok: false, error: { code: "VALIDATION", message: ERROR_MESSAGES.VALIDATION, fields } };
}

export function focusFirstError(form: HTMLElement | null): void {
  requestAnimationFrame(() => {
    form?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus();
  });
}

export function needsLogin(error: AppError): boolean {
  return error.code === "UNAUTHENTICATED";
}
