// lib/shared/types.ts
import type { AiStep, Category, Currency, ModelId, OrderStatus, ProductStatus, SaleChannel } from "./constants";
import type { AiErrorCode } from "./result";
import type { ProductSuggestion } from "./schemas";

export type ImageKind = "original" | "cutout" | "on_model" | "model_view";
export type ProductImage = {
  id: string; // use imageUrl(id, width)
  kind: ImageKind;
  modelId: ModelId | null; // set on on_model and model_view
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

// One entry per available model, in MODEL_IDS order.
export type ModelViews = {
  views: {
    modelId: ModelId;
    status: "none" | AiJobStatus;
    jobId: string | null;
    imageId: string | null;
    isMock: boolean;
    errorCode: AiErrorCode | null; // set only when failed
    canRetry: boolean; // retry with retryAiJob(jobId)
    isMain: boolean; // the on_model preview chosen at upload
    canRequest?: boolean; // requestModelView may be called for this model now
  }[];
  leftToday: number; // AI previews the store can still request today
};

export type PublicProduct = {
  id: string;
  name: string;
  category: Category;
  color: string | null;
  price: number;
  sizes: { size: string; available: boolean }[]; // never the exact quantity
  images: ProductImage[]; // original, plus cutout, on_model and model_view only if the seller turned them on
};
export type PublicCatalog = {
  store: Pick<Store, "name" | "slug" | "whatsapp" | "currency">;
  products: PublicProduct[];
};

export type Sale = {
  id: string;
  productId: string | null; // null once the garment is deleted
  name: string;
  size: string;
  price: number; // copied at the time of the sale
  soldAt: string; // ISO 8601
  imageId: string | null; // the original photo
  channel?: SaleChannel; // always sent by the server; an online sale cannot be undone
};
export type SalesTotal = { units: number; amount: number };
export type LowSize = {
  productId: string;
  variantId: string;
  name: string;
  size: string;
  quantity: number;
  imageId: string | null;
};
// "Today" is the calendar day in Lima; 7 and 30 days include it.
export type Dashboard = {
  today: SalesTotal;
  week: SalesTotal;
  days: ({ date: string } & SalesTotal)[]; // 7, oldest to today, Lima YYYY-MM-DD, zeros included
  stock: { units: number; garments: number }; // published and hidden
  low: { count: number; items: LowSize[] }; // published sizes with 1 unit; up to 5 items
  recentSales: Sale[]; // 5
  recentProducts: Product[]; // 6, any status
  steps: { hasGarment: boolean; hasPublished: boolean };
};
export type SalesPeriod = "today" | "7d" | "30d";
export type SalesPage = { period: SalesPeriod; total: SalesTotal; sales: Sale[]; truncated: boolean }; // up to 200

// Online payment in test mode. No real money ever moves.
export type PaymentOffer = {
  offered: boolean; // true only for the demo store with a working test provider
  isSimulation: boolean; // the built-in mock: say it is a simulation
};
export type OrderView = {
  id: string;
  status: OrderStatus; // a pending order past expiresAt is reported as "expired"
  refundPending: boolean; // paid, out of stock, and the refund has not gone through yet
  isSimulation: boolean; // show the approve and reject buttons of the mock
  productName: string;
  size: string;
  price: number;
  currency: Currency;
  imageId: string | null; // the original photo
  store: Pick<Store, "name" | "slug" | "whatsapp">;
  checkoutUrl: string | null; // set only while pending
  expiresAt: string; // ISO 8601
  paidAt: string | null;
};
export type CreatedOrder = { orderId: string; checkoutUrl: string; expiresAt: string };
