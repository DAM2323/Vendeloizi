"use server";
import { revalidatePath } from "next/cache";
import { err, ok, type Result } from "@/lib/shared/result";
import { uuidSchema } from "@/lib/shared/schemas";
import { isRetryable } from "../ai/progress";
import { currentSeller } from "../auth";
import { aiLimits } from "../env";
import { dbError, guard } from "../errors";
import { createAdminClient } from "../supabase";

export async function retryAiJob(jobId: string): Promise<Result<{ jobId: string }>> {
  return guard("retryAiJob", async () => {
    const seller = await currentSeller();
    if (!seller) return err("UNAUTHENTICATED");
    if (!uuidSchema.safeParse(jobId).success) return err("NOT_FOUND");

    // Reading through row level security proves ownership before the admin call.
    const job = await seller.db.from("ai_jobs").select("status, error_code").eq("id", jobId).maybeSingle();
    if (job.error) return dbError("retryAiJob", job.error);
    if (!job.data) return err("NOT_FOUND");
    if (job.data.status !== "failed" || !isRetryable(job.data.error_code)) return err("JOB_NOT_RETRYABLE");

    const { data, error } = await createAdminClient().rpc("retry_ai_job", { p_job_id: jobId, p_limits: aiLimits({ demo: seller.isDemo }) });
    if (error) return dbError("retryAiJob", error);
    revalidatePath("/app", "layout");
    return ok({ jobId: data });
  });
}
