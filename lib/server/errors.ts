import "server-only";
import type { z } from "zod";
import { ERROR_MESSAGES, err, type ErrorCode, type Result } from "@/lib/shared/result";
import { logError } from "./log";

export function validationError(error: z.ZodError): Result<never> {
  const fields: Record<string, string> = {};
  for (const issue of error.issues) fields[issue.path.join(".")] ??= issue.message;
  return err("VALIDATION", fields);
}

/** Database functions raise the ErrorCode as the message; anything else is unexpected. */
export function dbError(context: string, error: { message: string }): Result<never> {
  if (Object.hasOwn(ERROR_MESSAGES, error.message)) return err(error.message as ErrorCode);
  logError(context, error);
  return err("INTERNAL");
}

export async function guard<T>(context: string, run: () => Promise<Result<T>>): Promise<Result<T>> {
  try {
    return await run();
  } catch (error) {
    logError(context, error);
    return err("INTERNAL");
  }
}
