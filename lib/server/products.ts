import "server-only";
import type { Category, ProductStatus } from "@/lib/shared/constants";
import { compareSizes } from "@/lib/shared/format";
import type { ImageKind, Product, ProductImage } from "@/lib/shared/types";

export const PRODUCT_SELECT =
  "id, name, category, color, price, status, show_cutout, show_on_model, created_at, updated_at, " +
  "product_variants(id, size, quantity), product_images(id, kind, is_mock, width, height), ai_jobs(status)";

export type ImageRow = { id: string; kind: string; is_mock: boolean; width: number; height: number };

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
  ai_jobs: { status: string }[];
};

export const KIND_ORDER: ImageKind[] = ["original", "cutout", "on_model"];

export function toImages(rows: ImageRow[]): ProductImage[] {
  return rows
    .map((i) => ({ id: i.id, kind: i.kind as ImageKind, isMock: i.is_mock, width: i.width, height: i.height }))
    .sort((a, b) => KIND_ORDER.indexOf(a.kind) - KIND_ORDER.indexOf(b.kind));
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
    aiPending: row.ai_jobs.some((j) => ["queued", "running", "waiting"].includes(j.status)),
  };
}
