// lib/shared/schemas.ts
import { z } from "zod";
import { normalizeWhatsapp } from "./whatsapp";
import {
  CATEGORY_CODES, CURRENCY_CODES, DEFAULT_CURRENCY, DEFAULT_MODEL_ID,
  MAX_QUANTITY, PRODUCT_STATUSES, UPLOAD_MODEL_CHOICES,
} from "./constants";

export const uuidSchema = z.uuid("Invalid id.");

export const loginSchema = z.object({
  email: z.string().trim().toLowerCase().pipe(z.email("Enter a valid email.")),
  password: z.string().min(1, "Enter your password.").max(72),
});
export const signUpSchema = loginSchema.extend({
  password: z.string().min(8, "Use at least 8 characters.").max(72, "Use 72 characters or fewer."),
});

export const slugSchema = z
  .string()
  .trim()
  .toLowerCase()
  .min(3, "Use at least 3 characters.")
  .max(40, "Use 40 characters or fewer.")
  .regex(/^[a-z0-9]+(-[a-z0-9]+)*$/, "Use letters, numbers and single hyphens.");

export const createStoreSchema = z.object({
  name: z.string().trim().min(2, "Enter your store name.").max(60, "Use 60 characters or fewer."),
  slug: slugSchema,
  whatsapp: z.string().transform((value, ctx) => {
    const digits = normalizeWhatsapp(value);
    if (digits) return digits;
    ctx.addIssue({
      code: "custom",
      message: "Enter a valid WhatsApp number, for example +51 987 654 321.",
    });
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
  .regex(/^[A-Z0-9][A-Z0-9 ./-]{0,11}$/, "Use up to 12 letters or numbers.");

export const variantInputSchema = z.object({
  size: sizeSchema,
  quantity: z.number().int("Use whole numbers.").min(0).max(MAX_QUANTITY),
});

const variantsSchema = z
  .array(variantInputSchema)
  .max(30, "Use 30 sizes or fewer.")
  .refine((v) => new Set(v.map((x) => x.size)).size === v.length, "Each size can appear only once.");

const nameSchema = z.string({ error: "Enter a name." }).trim().min(1, "Enter a name.").max(80, "Use 80 characters or fewer.");
const colorSchema = z.string().trim().min(1, "Enter a color or leave it blank.").max(30, "Use 30 characters or fewer.").nullable();
const priceSchema = z
  .number({ error: "Enter a price." })
  .positive("Enter a price above 0.")
  .max(99_999_999.99)
  .refine((n) => Math.abs(n * 100 - Math.round(n * 100)) < 1e-4, "Use up to 2 decimals.");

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
  category: z.enum(CATEGORY_CODES, { error: "Pick a category." }),
  price: priceSchema,
  variants: variantsSchema.min(1, "Add at least one size."),
});

export const adjustStockSchema = z.object({
  variantId: uuidSchema,
  delta: z.number().int().min(-999).max(999).refine((n) => n !== 0),
});
export const setStatusSchema = z.object({
  productId: uuidSchema,
  status: z.enum(["published", "hidden"]),
});
export const uploadFieldsSchema = z.object({
  productId: uuidSchema,
  modelId: z.enum(UPLOAD_MODEL_CHOICES).default(DEFAULT_MODEL_ID),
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
export type SetStatusInput = z.input<typeof setStatusSchema>;
export type InventoryFilter = z.infer<typeof inventoryFilterSchema>;
export type ProductSuggestion = z.infer<typeof productSuggestionSchema>;
