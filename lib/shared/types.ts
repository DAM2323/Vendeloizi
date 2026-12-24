// lib/shared/types.ts
import type { AiStep, Category, Currency, ProductStatus } from "./constants";
import type { AiErrorCode } from "./result";
import type { ProductSuggestion } from "./schemas";

export type ImageKind = "original" | "cutout" | "on_model";
export type ProductImage = {
  id: string; // use imageUrl(id, width)
  kind: ImageKind;
  isMock: boolean;
  width: number;
  height: number;
};

export type Store = {
  id: string;
  name: string;
  slug: string;
  whatsapp: string; // digits, no "+"
  currency: Currency;
};

export type Variant = { id: string; size: string; quantity: number };

export type Product = {
  id: string;
  name: string | null; // null only in drafts
  category: Category | null;
  color: string | null;
  price: number | null;
  status: ProductStatus;
  showCutout: boolean;
  showOnModel: boolean;
  createdAt: string; // ISO 8601
  updatedAt: string;
  variants: Variant[]; // sorted with compareSizes
  images: ProductImage[]; // always contains "original"
  aiPending: boolean; // some latest job is queued, running or waiting
};

export type AiJobStatus = "queued" | "running" | "waiting" | "succeeded" | "failed";
export type AiJobView = {
  id: string;
  step: AiStep;
  status: AiJobStatus;
  isMock: boolean;
  errorCode: AiErrorCode | null; // set only when failed
  canRetry: boolean;
};
export type AiProgress = {
  productId: string;
  jobs: AiJobView[]; // latest attempt per step, in AI_STEPS order
  suggestion: ProductSuggestion | null;
  images: ProductImage[];
};
export type AiAdvance = AiProgress & {
  retryAfterMs: number | null; // for the job just advanced; null: that job is finished
};

export type PublicProduct = {
  id: string;
  name: string;
  category: Category;
  color: string | null;
  price: number;
  sizes: { size: string; available: boolean }[]; // never the exact quantity
  images: ProductImage[]; // original, plus cutout and on_model only if the seller turned them on
};
export type PublicCatalog = {
  store: Pick<Store, "name" | "slug" | "whatsapp" | "currency">;
  products: PublicProduct[];
};
