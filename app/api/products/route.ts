import { err } from "@/lib/shared/result";
import { jsonResult } from "@/lib/server/http";
import { logError } from "@/lib/server/log";
import { handleUpload } from "@/lib/server/upload";

export async function POST(request: Request): Promise<Response> {
  try {
    const { result, status } = await handleUpload(request);
    return jsonResult(result, status);
  } catch (error) {
    logError("POST /api/products", error);
    return jsonResult(err("INTERNAL"));
  }
}
