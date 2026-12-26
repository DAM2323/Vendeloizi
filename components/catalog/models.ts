import { MODEL_IDS, type ModelId } from "@/lib/shared/constants";
import type { ProductImage, PublicProduct } from "@/lib/shared/types";

export const MODEL_COOKIE = "model";

type WithImages = Pick<PublicProduct, "images">;
const isView = (image: ProductImage) => image.kind === "on_model" || image.kind === "model_view";
const modelsOf = (product: WithImages) =>
  new Set(product.images.filter(isView).flatMap((image) => (image.modelId ? [image.modelId] : [])));

/** null: nothing was chosen, or the cookie holds something else. */
export function pickModel(cookie: string | undefined): ModelId | null {
  return MODEL_IDS.find((id) => id === cookie) ?? null;
}

/** Who a customer can choose. Empty while no garment can be seen on two models: there is nothing to compare. */
export function catalogModels(products: WithImages[]): ModelId[] {
  const sets = products.map(modelsOf);
  if (!sets.some((models) => models.size > 1)) return [];
  return MODEL_IDS.filter((id) => sets.some((models) => models.has(id)));
}

/** The preview to show: the one on the chosen model, or the seller's main one when nobody was chosen. */
export function viewFor(product: WithImages, modelId: ModelId | null): ProductImage | undefined {
  const views = product.images.filter(isView);
  if (modelId) return views.find((image) => image.modelId === modelId);
  return views.find((image) => image.kind === "on_model") ?? views[0];
}
