// lib/shared/constants.ts
export const CURRENCIES = {
  PEN: { label: "Peruvian sol", symbol: "S/", decimals: 2 },
  USD: { label: "US dollar", symbol: "US$", decimals: 2 },
  MXN: { label: "Mexican peso", symbol: "MX$", decimals: 2 },
  COP: { label: "Colombian peso", symbol: "COL$", decimals: 0 },
  CLP: { label: "Chilean peso", symbol: "CLP$", decimals: 0 },
  ARS: { label: "Argentine peso", symbol: "AR$", decimals: 2 },
  BRL: { label: "Brazilian real", symbol: "R$", decimals: 2 },
  BOB: { label: "Boliviano", symbol: "Bs", decimals: 2 },
  EUR: { label: "Euro", symbol: "€", decimals: 2 },
} as const;
export type Currency = keyof typeof CURRENCIES;
export const CURRENCY_CODES = Object.keys(CURRENCIES) as [Currency, ...Currency[]];
export const DEFAULT_CURRENCY: Currency = "PEN";

export const CATEGORIES = {
  "t-shirt": "T-shirts",
  shirt: "Shirts",
  blouse: "Blouses",
  sweater: "Sweaters",
  hoodie: "Hoodies",
  jacket: "Jackets",
  dress: "Dresses",
  skirt: "Skirts",
  pants: "Pants",
  jeans: "Jeans",
  shorts: "Shorts",
  activewear: "Activewear",
  accessory: "Accessories",
  other: "Other",
} as const;
export type Category = keyof typeof CATEGORIES;
export const CATEGORY_CODES = Object.keys(CATEGORIES) as [Category, ...Category[]];

export const LETTER_SIZES = ["XS", "S", "M", "L", "XL", "XXL"] as const;
export const NUMBER_SIZES = ["26", "28", "30", "32", "34", "36", "38", "40"] as const;
export const ONE_SIZE = "ONE SIZE";

export const PRODUCT_STATUSES = ["draft", "published", "hidden"] as const;
export type ProductStatus = (typeof PRODUCT_STATUSES)[number];

export const AI_STEPS = ["cutout", "suggest", "on_model"] as const;
export type AiStep = (typeof AI_STEPS)[number];

// AI-generated adults. Order is the display order.
export const MODEL_IDS = [
  "womenswear", "menswear", "woman_curvy", "woman_senior", "man_broad", "woman_deep",
] as const;
export type ModelId = (typeof MODEL_IDS)[number];
export const DEFAULT_MODEL_ID: ModelId = "womenswear";
// Models that have a photo in lib/ai/assets/models. Only these are offered or accepted.
// Written by scripts/model-thumbnails.ts; do not edit by hand.
export const AVAILABLE_MODEL_IDS: readonly ModelId[] = ["womenswear", "menswear"];
// Public thumbnail of an available model, 192 px square.
export const modelThumbnailPath = (modelId: ModelId) => `/models/${modelId}.jpg`;
// "none": the seller skips the AI preview, so the garment is never sent to the try-on service.
export type UploadModelChoice = ModelId | "none";
export const UPLOAD_MODEL_CHOICES: readonly UploadModelChoice[] = [...AVAILABLE_MODEL_IDS, "none"];

export const PICKED_FILE_MAX_BYTES = 25_000_000; // before compressing, client only
export const UPLOAD_MAX_BYTES = 4_000_000; // what reaches the server
export const UPLOAD_MAX_SIDE = 1600;
export const UPLOAD_MIME_TYPES = ["image/jpeg", "image/png", "image/webp"] as const;
export const MAX_QUANTITY = 9999;
export const LIST_LIMIT = 200;

export const ORDER_STATUSES = ["pending", "paid", "rejected", "expired", "refunded"] as const;
export type OrderStatus = (typeof ORDER_STATUSES)[number];
export type SaleChannel = "manual" | "online";
