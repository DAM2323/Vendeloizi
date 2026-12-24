import "server-only";
import { AI_STEPS, type AiStep } from "@/lib/shared/constants";
import type { AiErrorCode } from "@/lib/shared/result";
import { productSuggestionSchema } from "@/lib/shared/schemas";
import type { AiJobStatus, AiProgress } from "@/lib/shared/types";
import { toImages } from "../products";
import type { Db } from "../supabase";

const NOT_RETRYABLE: readonly string[] = [
  "AI_GARMENT_REJECTED",
  "AI_NOT_CONFIGURED",
  "AI_CREDITS_EXHAUSTED",
  "AI_LIMIT_REACHED",
];

export const isRetryable = (errorCode: string | null) => errorCode !== null && !NOT_RETRYABLE.includes(errorCode);

/** Reads with the seller's client. null: the product does not exist or belongs to someone else. */
export async function readProgress(db: Db, productId: string): Promise<AiProgress | null> {
  const { data, error } = await db
    .from("products")
    .select(
      "id, product_images(id, kind, is_mock, width, height), ai_jobs(id, step, attempt, status, is_mock, error_code, result)",
    )
    .eq("id", productId)
    .maybeSingle();
  if (error) throw error;
  if (!data) return null;

  const latest = new Map<AiStep, (typeof data.ai_jobs)[number]>();
  for (const job of data.ai_jobs) {
    const step = job.step as AiStep;
    if (job.attempt > (latest.get(step)?.attempt ?? 0)) latest.set(step, job);
  }

  const suggest = latest.get("suggest");
  const parsed = suggest?.status === "succeeded" ? productSuggestionSchema.safeParse(suggest.result) : null;

  return {
    productId: data.id,
    jobs: AI_STEPS.flatMap((step) => {
      const job = latest.get(step);
      if (!job) return [];
      const failed = job.status === "failed";
      return [
        {
          id: job.id,
          step,
          status: job.status as AiJobStatus,
          isMock: job.is_mock,
          errorCode: failed ? (job.error_code as AiErrorCode) : null,
          canRetry: failed && isRetryable(job.error_code),
        },
      ];
    }),
    suggestion: parsed?.success ? parsed.data : null,
    images: toImages(data.product_images),
  };
}
