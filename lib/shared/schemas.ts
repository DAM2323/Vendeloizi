// lib/shared/schemas.ts
import { z } from "zod";
import { MESSAGES } from "./messages";
import { normalizeWhatsapp } from "./whatsapp";
import {
  CATEGORY_CODES, CURRENCY_CODES, DEFAULT_CURRENCY, DEFAULT_MODEL_ID,
  MAX_QUANTITY, MODEL_IDS, PRODUCT_STATUSES, UPLOAD_MODEL_CHOICES,
} from "./constants";

export const uuidSchema = z.uuid(MESSAGES.id);

export const loginSchema = z.object({
  email: z.string().trim().toLowerCase().pipe(z.email(MESSAGES.email)),
  password: z.string().min(1, MESSAGES.password).max(72),
});
export const signUpSchema = loginSchema.extend({
  password: z.string().min(8, MESSAGES.min8).max(72, MESSAGES.max72),
});

export const slugSchema = z
  .string()
  .trim()
  .toLowerCase()
  .min(3, MESSAGES.min3)
  .max(40, MESSAGES.max40)
  .regex(/^[a-z0-9]+(-[a-z0-9]+)*$/, MESSAGES.slugFormat);

export const createStoreSchema = z.object({
  name: z.string().trim().min(2, MESSAGES.storeName).max(60, MESSAGES.max60),
  slug: slugSchema,
  whatsapp: z.string().transform((value, ctx) => {
    const digits = normalizeWhatsapp(value);
    if (digits) return digits;
    ctx.addIssue({ code: "custom", message: MESSAGES.whatsapp });
    return z.NEVER;
  }),
  currency: z.enum(CURRENCY_CODES).default(DEFAULT_CURRENCY),
});

// Slug and currency are not editable: shared links and prices depend on them.
export const updateStoreSchema = createStoreSchema.pick({ name: true, whatsapp: true });

export const sizeSchema = z
  .string()
  .trim()
  .toUpperCase()
  .regex(/^[A-Z0-9][A-Z0-9 ./-]{0,11}$/, MESSAGES.sizeFormat);

export const variantInputSchema = z.object({
  size: sizeSchema,
  quantity: z.number().int(MESSAGES.wholeNumber).min(0).max(MAX_QUANTITY),
});

const variantsSchema = z
  .array(variantInputSchema)
  .max(30, MESSAGES.sizesMax)
  .refine((v) => new Set(v.map((x) => x.size)).size === v.length, MESSAGES.sizesUnique);

const nameSchema = z.string({ error: MESSAGES.name }).trim().min(1, MESSAGES.name).max(80, MESSAGES.max80);
const colorSchema = z.string().trim().min(1, MESSAGES.color).max(30, MESSAGES.max30).nullable();
const priceSchema = z
  .number({ error: MESSAGES.price })
  .positive(MESSAGES.pricePositive)
  .max(99_999_999.99)
  .refine((n) => Math.abs(n * 100 - Math.round(n * 100)) < 1e-4, MESSAGES.priceDecimals);

// intent "save" on a draft: everything optional (null).
export const saveProductSchema = z.object({
  productId: uuidSchema,
  name: nameSchema.nullable(),
  category: z.enum(CATEGORY_CODES).nullable(),
  color: colorSchema,
  price: priceSchema.nullable(),
  showCutout: z.boolean(),
  showOnModel: z.boolean(),
  variants: variantsSchema,
});
// intent "publish", and any save on a published or hidden product.
export const completeProductSchema = saveProductSchema.extend({
  name: nameSchema,
  category: z.enum(CATEGORY_CODES, { error: MESSAGES.category }),
  price: priceSchema,
  variants: variantsSchema.min(1, MESSAGES.sizesMin),
});

// Adding only: units leave through a sale.
export const adjustStockSchema = z.object({
  variantId: uuidSchema,
  delta: z.number().int().min(1).max(999),
});
export const sellUnitSchema = z.object({
  saleId: uuidSchema, // client-generated: retrying never sells twice
  variantId: uuidSchema,
});
export const undoSaleSchema = z.object({ saleId: uuidSchema });
export const salesPeriodSchema = z.enum(["today", "7d", "30d"]).catch("7d");
export const setStatusSchema = z.object({
  productId: uuidSchema,
  status: z.enum(["published", "hidden"]),
});
export const uploadFieldsSchema = z.object({
  productId: uuidSchema,
  modelId: z.enum(UPLOAD_MODEL_CHOICES).default(DEFAULT_MODEL_ID),
});
// The server also checks that the model has a photo and is not the main one.
export const requestModelViewSchema = z.object({
  productId: uuidSchema,
  modelId: z.enum(MODEL_IDS),
});
// Online payment. The buyer is anonymous; price and name always come from the database.
export const createOrderSchema = z.object({
  orderId: uuidSchema, // client-generated: a double tap never reserves twice
  slug: slugSchema,
  productId: uuidSchema,
  size: sizeSchema,
});
export const orderRefSchema = z.object({
  slug: slugSchema,
  orderId: uuidSchema,
  // Return parameter of the provider. Only a hint: the payment is always read from its API.
  paymentId: z.string().regex(/^\d{1,30}$/).optional().catch(undefined),
});
export const mockPaymentSchema = z.object({
  slug: slugSchema,
  orderId: uuidSchema,
  outcome: z.enum(["approve", "reject"]),
});
// Invalid search params fall back to "no filter"; they never break the page.
export const inventoryFilterSchema = z.object({
  q: z.string().trim().max(80).optional().catch(undefined),
  category: z.enum(CATEGORY_CODES).optional().catch(undefined),
  status: z.enum(PRODUCT_STATUSES).optional().catch(undefined),
});

// Never price nor size. null means "no suggestion".
export const productSuggestionSchema = z.strictObject({
  name: z.string().trim().min(1).max(80).nullable(),
  category: z.enum(CATEGORY_CODES).nullable(),
  color: z.string().trim().min(1).max(30).nullable(),
});

export type LoginInput = z.input<typeof loginSchema>;
export type SignUpInput = z.input<typeof signUpSchema>;
export type CreateStoreInput = z.input<typeof createStoreSchema>;
export type UpdateStoreInput = z.input<typeof updateStoreSchema>;
export type SaveProductInput = z.input<typeof saveProductSchema>;
export type AdjustStockInput = z.input<typeof adjustStockSchema>;
export type SellUnitInput = z.input<typeof sellUnitSchema>;
export type UndoSaleInput = z.input<typeof undoSaleSchema>;
export type RequestModelViewInput = z.input<typeof requestModelViewSchema>;
export type SetStatusInput = z.input<typeof setStatusSchema>;
export type CreateOrderInput = z.input<typeof createOrderSchema>;
export type OrderRefInput = z.input<typeof orderRefSchema>;
export type MockPaymentInput = z.input<typeof mockPaymentSchema>;
export type InventoryFilter = z.infer<typeof inventoryFilterSchema>;
export type ProductSuggestion = z.infer<typeof productSuggestionSchema>;
