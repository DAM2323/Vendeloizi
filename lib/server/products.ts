import "server-only";
import { MODEL_IDS, type Category, type ModelId, type ProductStatus } from "@/lib/shared/constants";
import { compareSizes } from "@/lib/shared/format";
import type { ImageKind, Product, ProductImage } from "@/lib/shared/types";

export const PRODUCT_SELECT =
  "id, name, category, color, price, status, show_cutout, show_on_model, created_at, updated_at, " +
  "product_variants(id, size, quantity), product_images(id, kind, model_id, is_mock, width, height), ai_jobs(step, status)";

export type ImageRow = {
  id: string;
  kind: string;
  model_id: string | null;
  is_mock: boolean;
  width: number;
  height: number;
};

export type ProductRow = {
  id: string;
  name: string | null;
  category: string | null;
  color: string | null;
  price: number | null;
  status: string;
  show_cutout: boolean;
  show_on_model: boolean;
  created_at: string;
  updated_at: string;
  product_variants: { id: string; size: string; quantity: number }[];
  product_images: ImageRow[];
  ai_jobs: { step: string; status: string }[];
};

const KIND_ORDER: ImageKind[] = ["original", "cutout", "on_model", "model_view"];
const rank = (i: ProductImage) => KIND_ORDER.indexOf(i.kind) * 100 + (i.modelId ? MODEL_IDS.indexOf(i.modelId) : 0);

/** By kind, then extra views in model order. */
export const sortImages = (images: ProductImage[]) => [...images].sort((a, b) => rank(a) - rank(b));

export function toImages(rows: ImageRow[]): ProductImage[] {
  return sortImages(
    rows.map((i) => ({
      id: i.id,
      kind: i.kind as ImageKind,
      modelId: i.model_id as ModelId | null,
      isMock: i.is_mock,
      width: i.width,
      height: i.height,
    })),
  );
}

export function toProduct(row: ProductRow): Product {
  return {
    id: row.id,
    name: row.name,
    category: row.category as Category | null,
    color: row.color,
    price: row.price === null ? null : Number(row.price),
    status: row.status as ProductStatus,
    showCutout: row.show_cutout,
    showOnModel: row.show_on_model,
    createdAt: new Date(row.created_at).toISOString(),
    updatedAt: new Date(row.updated_at).toISOString(),
    variants: [...row.product_variants].sort((a, b) => compareSizes(a.size, b.size)),
    images: toImages(row.product_images),
    // Extra model views never hold back processing or review.
    aiPending: row.ai_jobs.some((j) => j.step !== "model_view" && ["queued", "running", "waiting"].includes(j.status)),
  };
}
