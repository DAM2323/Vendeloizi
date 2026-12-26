"use server";
import { revalidatePath } from "next/cache";
import { err, ok, type Result } from "@/lib/shared/result";
import { requestModelViewSchema, uuidSchema, type RequestModelViewInput } from "@/lib/shared/schemas";
import { isModelAvailable } from "../ai/models";
import { isRetryable } from "../ai/progress";
import { currentSeller } from "../auth";
import { aiLimits } from "../env";
import { dbError, guard, validationError } from "../errors";
import { createAdminClient } from "../supabase";

/**
 * Asks for the garment on one more model. Charges at most once per garment and model:
 * if a job already exists, in any state, its id comes back. Then advance it like any job.
 */
export async function requestModelView(input: RequestModelViewInput): Promise<Result<{ jobId: string }>> {
  return guard("requestModelView", async () => {
    const seller = await currentSeller();
    if (!seller) return err("UNAUTHENTICATED");
    const parsed = requestModelViewSchema.safeParse(input);
    if (!parsed.success) return validationError(parsed.error);
    const { productId, modelId } = parsed.data;
    if (!isModelAvailable(modelId)) return err("VALIDATION");

    // Reading through row level security proves ownership before the admin call.
    const product = await seller.db.from("products").select("status").eq("id", productId).maybeSingle();
    if (product.error) return dbError("requestModelView", product.error);
    if (!product.data) return err("NOT_FOUND");
    if (seller.isDemo && product.data.status !== "draft") return err("DEMO_LOCKED");

    const { data, error } = await createAdminClient().rpc("request_model_view", {
      p_product_id: productId,
      p_model_id: modelId,
      p_limits: aiLimits({ demo: seller.isDemo }),
      p_draft_only: seller.isDemo,
    });
    if (error) return dbError("requestModelView", error);
    revalidatePath("/app", "layout");
    return ok({ jobId: data });
  });
}

export async function retryAiJob(jobId: string): Promise<Result<{ jobId: string }>> {
  return guard("retryAiJob", async () => {
    const seller = await currentSeller();
    if (!seller) return err("UNAUTHENTICATED");
    if (!uuidSchema.safeParse(jobId).success) return err("NOT_FOUND");

    // Reading through row level security proves ownership before the admin call.
    const job = await seller.db
      .from("ai_jobs")
      .select("status, error_code, step, products(status)")
      .eq("id", jobId)
      .maybeSingle();
    if (job.error) return dbError("retryAiJob", job.error);
    if (!job.data) return err("NOT_FOUND");
    if (seller.isDemo && job.data.step === "model_view" && job.data.products?.status !== "draft") {
      return err("DEMO_LOCKED");
    }
    if (job.data.status !== "failed" || !isRetryable(job.data.error_code)) return err("JOB_NOT_RETRYABLE");

    const { data, error } = await createAdminClient().rpc("retry_ai_job", { p_job_id: jobId, p_limits: aiLimits({ demo: seller.isDemo }) });
    if (error) return dbError("retryAiJob", error);
    revalidatePath("/app", "layout");
    return ok({ jobId: data });
  });
}
