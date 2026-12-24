import type { AiErrorCode, AppError, ErrorCode, Result } from "@/lib/shared/result";
import { ERROR_MESSAGES } from "@/lib/shared/result";
import type { AiStep } from "@/lib/shared/constants";
import type {
  AiAdvance,
  AiJobStatus,
  AiJobView,
  AiProgress,
  Dashboard,
  Product,
  ProductImage,
  PublicCatalog,
  PublicProduct,
  Sale,
  SalesPage,
  Store,
  Variant,
} from "@/lib/shared/types";

/** Made-up data for the development gallery. Image ids are drawing names, never stored files. */
export const store: Store = {
  id: "store-1",
  name: "Aurora Modas",
  slug: "aurora-modas",
  whatsapp: "51987654321",
  currency: "PEN",
};

export const drawingUrl = (id: string) => `/illustrations/${id.split("#")[0]}.svg`;

export const image = (id: string, kind: ProductImage["kind"] = "original", isMock = false): ProductImage => ({
  id: `${id}#${kind}`,
  kind,
  isMock,
  width: 800,
  height: 960,
});

const variants = (id: string, sizes: Record<string, number>): Variant[] =>
  Object.entries(sizes).map(([size, quantity]) => ({ id: `${id}-${size}`, size, quantity }));

export function product(id: string, change: Partial<Product> & { sizes?: Record<string, number> } = {}): Product {
  const { sizes = { S: 3, M: 4, L: 3 }, ...rest } = change;
  return {
    id,
    name: "Striped cotton tee",
    category: "t-shirt",
    color: "Red",
    price: 39.9,
    status: "published",
    showCutout: false,
    showOnModel: false,
    createdAt: "2026-12-24T12:00:00.000Z",
    updatedAt: "2026-12-24T12:00:00.000Z",
    variants: variants(id, sizes),
    images: [image("tee-photo")],
    aiPending: false,
    ...rest,
  };
}

export const products: Product[] = [
  product("p1", { sizes: { S: 3, M: 4, L: 3, XL: 0 } }),
  product("p2", {
    name: "Denim jacket",
    category: "jacket",
    price: 1119,
    sizes: { M: 1, L: 1 },
    images: [image("jacket-photo")],
  }),
  product("p3", {
    name: "Dotted midi dress with a very long name for a small tile",
    category: "dress",
    price: 85,
    sizes: { XS: 2, S: 2, M: 3, L: 1, XL: 4 },
    images: [image("dress")],
  }),
  product("p4", {
    name: "Mustard hoodie",
    category: "hoodie",
    price: 79.9,
    status: "hidden",
    sizes: { "ONE SIZE": 9 },
    images: [image("hoodie")],
  }),
  product("p5", { name: null, category: null, price: null, status: "draft", sizes: {}, aiPending: true }),
  product("p6", { name: "Sold out tee", price: 25, sizes: { S: 0, M: 0 } }),
];

export const draft = product("p7", {
  name: null,
  category: null,
  color: null,
  price: null,
  status: "draft",
  sizes: {},
});

export function job(step: AiStep, status: AiJobStatus, errorCode: AiErrorCode | null = null, isMock = false): AiJobView {
  const final: AiErrorCode[] = ["AI_NOT_CONFIGURED", "AI_LIMIT_REACHED", "AI_GARMENT_REJECTED", "AI_CREDITS_EXHAUSTED"];
  return {
    id: `job-${step}`,
    step,
    status,
    isMock,
    errorCode,
    canRetry: status === "failed" && errorCode !== null && !final.includes(errorCode),
  };
}

export const suggestion = { name: "Striped cotton tee", category: "t-shirt", color: "Red" } as const;

export function progress(jobs: AiJobView[], images: ProductImage[] = [], withSuggestion = true): AiProgress {
  return {
    productId: "p7",
    jobs,
    suggestion: withSuggestion ? suggestion : null,
    images: [image("tee-photo"), ...images],
  };
}

export const allDone = progress(
  [job("cutout", "succeeded"), job("suggest", "succeeded"), job("on_model", "succeeded")],
  [image("tee-photo", "cutout"), image("tee-on-model", "on_model")],
);
export const allMock = progress(
  [
    job("cutout", "succeeded", null, true),
    job("suggest", "succeeded", null, true),
    job("on_model", "succeeded", null, true),
  ],
  [image("tee-photo", "cutout", true), image("tee-on-model", "on_model", true)],
);

const publicProduct = (id: string, change: Partial<PublicProduct> = {}): PublicProduct => ({
  id,
  name: "Striped cotton tee",
  category: "t-shirt",
  color: "Red and white",
  price: 39.9,
  sizes: [
    { size: "S", available: true },
    { size: "M", available: true },
    { size: "L", available: true },
    { size: "XL", available: false },
  ],
  images: [image("tee-photo"), image("tee-on-model", "on_model")],
  ...change,
});

export const catalog: PublicCatalog = {
  store,
  products: [
    publicProduct("c1"),
    publicProduct("c2", {
      name: "Denim jacket",
      category: "jacket",
      color: "Blue",
      price: 1119,
      sizes: [{ size: "M", available: true }],
      images: [image("jacket-photo")],
    }),
    publicProduct("c3", {
      name: "Dotted midi dress",
      category: "dress",
      color: null,
      price: 85,
      sizes: [
        { size: "S", available: false },
        { size: "M", available: false },
      ],
      images: [image("dress")],
    }),
    publicProduct("c4", {
      name: "Tee with every image",
      images: [image("tee-photo"), image("tee-photo", "cutout"), image("tee-on-model", "on_model")],
    }),
    publicProduct("c5", {
      name: "Tee with mock images",
      images: [image("tee-photo"), image("tee-on-model", "on_model", true)],
    }),
    publicProduct("c6", {
      name: "Mustard hoodie",
      category: "hoodie",
      color: "Mustard",
      price: 79.9,
      sizes: [{ size: "ONE SIZE", available: true }],
      images: [image("hoodie"), image("hoodie", "cutout")],
    }),
  ],
};

export const appError = (code: ErrorCode, fields?: Record<string, string>): AppError => ({
  code,
  message: ERROR_MESSAGES[code],
  ...(fields ? { fields } : {}),
});
export const reject = (code: ErrorCode, fields?: Record<string, string>) => async (): Promise<Result<never>> => ({
  ok: false,
  error: appError(code, fields),
});
/** A server that never answers: keeps a screen in its loading state. */
export const never = () => new Promise<never>(() => {});
export const neverAdvance = () => new Promise<Result<AiAdvance>>(() => {});

/** One moment for every sale, so that the gallery looks the same on every visit: Dec 24, 4:30 PM in Lima. */
export const NOW = Date.parse("2026-12-24T21:30:00.000Z");
const minutesAgo = (minutes: number) => new Date(NOW - minutes * 60_000).toISOString();
const sale = (id: string, minutes: number, change: Partial<Sale> = {}): Sale => ({
  id,
  productId: "p1",
  name: "Striped cotton tee",
  size: "M",
  price: 39.9,
  soldAt: minutesAgo(minutes),
  imageId: "tee-photo#original",
  ...change,
});
export const sales: Sale[] = [
  sale("s1", 4),
  sale("s2", 180, { productId: "p2", name: "Denim jacket", size: "L", price: 1119, imageId: "jacket-photo#original" }),
  sale("s3", 325, { productId: null, name: "Old polo that was deleted", size: "ONE SIZE", price: 25, imageId: null }),
  sale("s4", 1500, { productId: "p3", name: "Dotted midi dress with a very long name", price: 85, imageId: "dress#original" }),
  sale("s5", 4400, { size: "S" }),
];
const DAYS = ["18", "19", "20", "21", "22", "23", "24"].map((day) => `2026-12-${day}`);
const day = (units: number[]) => DAYS.map((date, index) => ({ date, units: units[index], amount: units[index] * 39.9 }));

export const dashboard: Dashboard = {
  today: { units: 3, amount: 1183.9 },
  week: { units: 14, amount: 1638.6 },
  days: day([1, 2, 1, 4, 3, 0, 3]),
  stock: { units: 47, garments: 5 },
  low: {
    count: 7,
    items: [
      { productId: "p2", variantId: "p2-M", name: "Denim jacket", size: "M", quantity: 1, imageId: "jacket-photo#original" },
      { productId: "p2", variantId: "p2-L", name: "Denim jacket", size: "L", quantity: 1, imageId: "jacket-photo#original" },
      { productId: "p3", variantId: "p3-L", name: "Dotted midi dress", size: "L", quantity: 1, imageId: "dress#original" },
    ],
  },
  recentSales: sales,
  recentProducts: products,
  steps: { hasGarment: true, hasPublished: true },
};
const nothing = { units: 0, amount: 0 };
export const newStore: Dashboard = {
  today: nothing,
  week: nothing,
  days: day([0, 0, 0, 0, 0, 0, 0]),
  stock: { units: 0, garments: 0 },
  low: { count: 0, items: [] },
  recentSales: [],
  recentProducts: [],
  steps: { hasGarment: false, hasPublished: false },
};
export const salesPage: SalesPage = { period: "7d", total: { units: 14, amount: 1638.6 }, sales, truncated: false };
