import { revalidatePath } from "next/cache";
import { handleNotification } from "@/lib/server/orders";

export const dynamic = "force-dynamic";

/** Mercado Pago notifications. Anyone can call this: the signature and the payments API decide. */
export async function POST(request: Request): Promise<Response> {
  const { status, slug } = await handleNotification(request);
  if (slug) {
    revalidatePath("/app", "layout");
    revalidatePath(`/s/${slug}`, "layout");
  }
  return new Response(null, { status, headers: { "Cache-Control": "no-store" } });
}
