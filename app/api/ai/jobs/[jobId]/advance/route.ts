import { getCutoutProvider, getOnModelProvider, getVisionProvider } from "@/lib/ai";
import { err } from "@/lib/shared/result";
import { advanceAiJob } from "@/lib/server/ai/pipeline";
import { currentSeller } from "@/lib/server/auth";
import { isSameOrigin, jsonResult } from "@/lib/server/http";
import { logError } from "@/lib/server/log";
import { createAdminClient } from "@/lib/server/supabase";

export const maxDuration = 60;

export async function POST(request: Request, { params }: { params: Promise<{ jobId: string }> }): Promise<Response> {
  try {
    if (!isSameOrigin(request)) return jsonResult(err("FORBIDDEN"));
    const seller = await currentSeller();
    if (!seller) return jsonResult(err("UNAUTHENTICATED"));
    const { jobId } = await params;
    return jsonResult(
      await advanceAiJob(jobId, {
        db: seller.db,
        admin: createAdminClient(),
        providers: { cutout: getCutoutProvider, onModel: getOnModelProvider, vision: getVisionProvider },
      }),
    );
  } catch (error) {
    logError("POST /api/ai/jobs/advance", error);
    return jsonResult(err("INTERNAL"));
  }
}
