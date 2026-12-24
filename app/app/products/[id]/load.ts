import "server-only";
import { notFound, redirect } from "next/navigation";
import { getAiProgress, getProduct } from "@/lib/server/queries";
import type { Result } from "@/lib/shared/result";
import type { AiProgress, Product } from "@/lib/shared/types";

/** Expected failures become a redirect or a 404. The rest goes to the error screen, which can retry. */
function unwrap<T>(result: Result<T>): T {
  if (result.ok) return result.data;
  if (result.error.code === "NOT_FOUND") notFound();
  if (result.error.code === "UNAUTHENTICATED") redirect("/login");
  throw new Error(`Garment could not be loaded: ${result.error.code}`);
}

export async function loadProgress(id: string): Promise<AiProgress> {
  return unwrap(await getAiProgress(id));
}
export async function loadGarment(id: string): Promise<{ product: Product; progress: AiProgress }> {
  const [product, progress] = await Promise.all([getProduct(id), getAiProgress(id)]);
  return { product: unwrap(product), progress: unwrap(progress) };
}
