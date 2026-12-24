import { logError } from "@/lib/server/log";
import { serveImage } from "@/lib/server/serve-image";

export async function GET(request: Request, { params }: { params: Promise<{ imageId: string }> }): Promise<Response> {
  try {
    const { imageId } = await params;
    return await serveImage(imageId, new URL(request.url).searchParams.get("w"));
  } catch (error) {
    logError("GET /api/images", error);
    return new Response(null, { status: 500, headers: { "Cache-Control": "no-store" } });
  }
}
