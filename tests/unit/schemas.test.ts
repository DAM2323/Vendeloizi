import { describe, expect, it } from "vitest";
import {
  adjustStockSchema, completeProductSchema, createStoreSchema, inventoryFilterSchema,
  salesPeriodSchema, sellUnitSchema, undoSaleSchema,
  loginSchema, productSuggestionSchema, saveProductSchema, signUpSchema, sizeSchema,
  slugSchema, uploadFieldsSchema, variantInputSchema,
} from "../../lib/shared/schemas";

const PRODUCT_ID = "123e4567-e89b-42d3-a456-426614174000";

function messageFor(result: { success: boolean; error?: { issues: { path: PropertyKey[]; message: string }[] } }, path: string) {
  if (result.success || !result.error) return undefined;
  return result.error.issues.find((issue) => issue.path.join(".") === path)?.message;
}

const draft = {
  productId: PRODUCT_ID,
  name: null,
  category: null,
  color: null,
  price: null,
  showCutout: false,
  showOnModel: false,
  variants: [],
};

const complete = {
  ...draft,
  name: "Polo basico",
  category: "shirt",
  price: 19.99,
  variants: [{ size: "M", quantity: 3 }],
};

describe("loginSchema and signUpSchema", () => {
  it("trims and lowercases the email", () => {
    expect(loginSchema.parse({ email: "  Ana@Mail.COM ", password: "x" }).email).toBe("ana@mail.com");
  });

  it("rejects an invalid email", () => {
    const result = loginSchema.safeParse({ email: "not-an-email", password: "x" });
    expect(messageFor(result, "email")).toBe("Enter a valid email.");
  });

  it("requires a password on login", () => {
    const result = loginSchema.safeParse({ email: "a@b.co", password: "" });
    expect(messageFor(result, "password")).toBe("Enter your password.");
  });

  it("accepts a 72-character login password and rejects 73", () => {
    expect(loginSchema.safeParse({ email: "a@b.co", password: "a".repeat(72) }).success).toBe(true);
    expect(loginSchema.safeParse({ email: "a@b.co", password: "a".repeat(73) }).success).toBe(false);
  });

  it("requires at least 8 characters on sign up", () => {
    const short = signUpSchema.safeParse({ email: "a@b.co", password: "1234567" });
    expect(messageFor(short, "password")).toBe("Use at least 8 characters.");
    expect(signUpSchema.safeParse({ email: "a@b.co", password: "12345678" }).success).toBe(true);
  });

  it("rejects 73-character sign up passwords", () => {
    const result = signUpSchema.safeParse({ email: "a@b.co", password: "a".repeat(73) });
    expect(messageFor(result, "password")).toBe("Use 72 characters or fewer.");
  });
});

describe("slugSchema", () => {
  it.each(["abc", "my-shop", "tienda-2026", "a1b", "a".repeat(40)])("accepts %s", (slug) => {
    expect(slugSchema.parse(slug)).toBe(slug);
  });

  it("trims and lowercases before checking", () => {
    expect(slugSchema.parse("  My-Shop ")).toBe("my-shop");
  });

  it.each([
    ["ab", "Use at least 3 characters."],
    ["a".repeat(41), "Use 40 characters or fewer."],
    ["a--b", "Use letters, numbers and single hyphens."],
    ["-ab", "Use letters, numbers and single hyphens."],
    ["ab-", "Use letters, numbers and single hyphens."],
    ["a_b", "Use letters, numbers and single hyphens."],
    ["tienda ñ", "Use letters, numbers and single hyphens."],
    ["a b c", "Use letters, numbers and single hyphens."],
  ])("rejects %j", (slug, message) => {
    const result = slugSchema.safeParse(slug);
    expect(result.success).toBe(false);
    expect(result.error?.issues[0]?.message).toBe(message);
  });
});

describe("createStoreSchema", () => {
  const store = { name: "Tienda Lima", slug: "tienda-lima", whatsapp: "+51 987 654 321" };

  it("normalises whatsapp and defaults the currency to PEN", () => {
    expect(createStoreSchema.parse(store)).toEqual({
      name: "Tienda Lima",
      slug: "tienda-lima",
      whatsapp: "51987654321",
      currency: "PEN",
    });
  });

  it("keeps an explicit currency", () => {
    expect(createStoreSchema.parse({ ...store, currency: "COP" }).currency).toBe("COP");
  });

  it("rejects an unknown currency", () => {
    const result = createStoreSchema.safeParse({ ...store, currency: "XYZ" });
    expect(result.success).toBe(false);
  });

  it("rejects a one-letter store name and accepts two", () => {
    expect(messageFor(createStoreSchema.safeParse({ ...store, name: "A" }), "name")).toBe(
      "Enter your store name.",
    );
    expect(createStoreSchema.safeParse({ ...store, name: "AB" }).success).toBe(true);
  });

  it("reports an invalid whatsapp number on the whatsapp field", () => {
    const result = createStoreSchema.safeParse({ ...store, whatsapp: "4155552671" });
    expect(messageFor(result, "whatsapp")).toBe(
      "Enter a valid WhatsApp number, for example +51 987 654 321.",
    );
  });
});

describe("sizeSchema", () => {
  it.each([
    ["m", "M"],
    [" xl ", "XL"],
    ["26", "26"],
    ["one size", "ONE SIZE"],
    ["a/b", "A/B"],
    ["10.5", "10.5"],
  ])("normalises %j to %j", (input, expected) => {
    expect(sizeSchema.parse(input)).toBe(expected);
  });

  it("accepts exactly 12 characters and rejects 13", () => {
    expect(sizeSchema.safeParse("A".repeat(12)).success).toBe(true);
    expect(sizeSchema.safeParse("A".repeat(13)).success).toBe(false);
  });

  it.each(["", "   ", "-S", ".5", "S!", "M#L"])("rejects %j", (size) => {
    expect(sizeSchema.safeParse(size).success).toBe(false);
  });
});

describe("variantInputSchema", () => {
  it("accepts zero and the maximum quantity", () => {
    expect(variantInputSchema.safeParse({ size: "M", quantity: 0 }).success).toBe(true);
    expect(variantInputSchema.safeParse({ size: "M", quantity: 9999 }).success).toBe(true);
  });

  it("rejects quantities above the maximum", () => {
    expect(variantInputSchema.safeParse({ size: "M", quantity: 10000 }).success).toBe(false);
  });

  it("rejects negative and fractional quantities", () => {
    expect(variantInputSchema.safeParse({ size: "M", quantity: -1 }).success).toBe(false);
    const fractional = variantInputSchema.safeParse({ size: "M", quantity: 1.5 });
    expect(messageFor(fractional, "quantity")).toBe("Use whole numbers.");
  });
});

describe("saveProductSchema (drafts)", () => {
  it("accepts a draft with every optional field null", () => {
    expect(saveProductSchema.safeParse(draft).success).toBe(true);
  });

  it("accepts a draft with a name only", () => {
    expect(saveProductSchema.safeParse({ ...draft, name: "Polo" }).success).toBe(true);
  });

  it("rejects an empty color string, so an absent color must be sent as null", () => {
    expect(saveProductSchema.safeParse({ ...draft, color: "" }).success).toBe(false);
    expect(saveProductSchema.safeParse({ ...draft, color: null }).success).toBe(true);
  });

  it("rejects a whitespace-only name even in a draft", () => {
    const result = saveProductSchema.safeParse({ ...draft, name: "   " });
    expect(messageFor(result, "name")).toBe("Enter a name.");
  });

  it("rejects a non-uuid productId", () => {
    const result = saveProductSchema.safeParse({ ...draft, productId: "not-a-uuid" });
    expect(messageFor(result, "productId")).toBe("Invalid id.");
  });

  it("rejects prices with more than two decimals", () => {
    const result = saveProductSchema.safeParse({ ...draft, price: 0.001 });
    expect(messageFor(result, "price")).toBe("Use up to 2 decimals.");
  });

  it("rejects a zero price", () => {
    const result = saveProductSchema.safeParse({ ...draft, price: 0 });
    expect(messageFor(result, "price")).toBe("Enter a price above 0.");
  });

  it("rejects duplicate sizes that only differ by case", () => {
    const result = saveProductSchema.safeParse({
      ...draft,
      variants: [
        { size: "m", quantity: 1 },
        { size: "M", quantity: 2 },
      ],
    });
    expect(result.success).toBe(false);
    expect(messageFor(result, "variants")).toBe("Each size can appear only once.");
  });

  it("rejects more than 30 sizes", () => {
    const variants = Array.from({ length: 31 }, (_, i) => ({ size: `S${i}`, quantity: 1 }));
    const result = saveProductSchema.safeParse({ ...draft, variants });
    expect(messageFor(result, "variants")).toBe("Use 30 sizes or fewer.");
  });
});

describe("completeProductSchema (publish)", () => {
  it("accepts a complete product", () => {
    expect(completeProductSchema.safeParse(complete).success).toBe(true);
  });

  it("rejects a null name", () => {
    expect(completeProductSchema.safeParse({ ...complete, name: null }).success).toBe(false);
  });

  it("rejects a null category with the category message", () => {
    const result = completeProductSchema.safeParse({ ...complete, category: null });
    expect(messageFor(result, "category")).toBe("Pick a category.");
  });

  it("rejects a null price", () => {
    expect(completeProductSchema.safeParse({ ...complete, price: null }).success).toBe(false);
  });

  it("rejects an empty variant list", () => {
    const result = completeProductSchema.safeParse({ ...complete, variants: [] });
    expect(messageFor(result, "variants")).toBe("Add at least one size.");
  });

  it("still applies the draft rules to a publish payload", () => {
    const result = completeProductSchema.safeParse({ ...complete, price: 1.234 });
    expect(messageFor(result, "price")).toBe("Use up to 2 decimals.");
  });
});

describe("price rules", () => {
  it("accepts 19.99", () => {
    expect(saveProductSchema.safeParse({ ...draft, price: 19.99 }).success).toBe(true);
  });

  it("accepts 0.1 + 0.2 as the two-decimal value 0.3", () => {
    expect(saveProductSchema.safeParse({ ...draft, price: 0.1 + 0.2 }).success).toBe(true);
  });

  it("accepts the maximum 99,999,999.99 and rejects anything above", () => {
    expect(saveProductSchema.safeParse({ ...draft, price: 99_999_999.99 }).success).toBe(true);
    expect(saveProductSchema.safeParse({ ...draft, price: 100_000_000 }).success).toBe(false);
  });

  it("rejects a negative price", () => {
    expect(saveProductSchema.safeParse({ ...draft, price: -1 }).success).toBe(false);
  });

  it("rejects NaN and Infinity", () => {
    expect(saveProductSchema.safeParse({ ...draft, price: Number.NaN }).success).toBe(false);
    expect(saveProductSchema.safeParse({ ...draft, price: Number.POSITIVE_INFINITY }).success).toBe(false);
  });
});

describe("adjustStockSchema", () => {
  const variantId = PRODUCT_ID;

  it("accepts adding from 1 to 999 units", () => {
    expect(adjustStockSchema.safeParse({ variantId, delta: 1 }).success).toBe(true);
    expect(adjustStockSchema.safeParse({ variantId, delta: 999 }).success).toBe(true);
  });

  it("rejects zero, removals, fractions and more than 999", () => {
    for (const delta of [0, -1, -999, 1.5, 1000]) {
      expect(adjustStockSchema.safeParse({ variantId, delta }).success).toBe(false);
    }
  });
});

describe("sales schemas", () => {
  it("require ids", () => {
    expect(sellUnitSchema.safeParse({ saleId: PRODUCT_ID, variantId: PRODUCT_ID }).success).toBe(true);
    expect(sellUnitSchema.safeParse({ saleId: "1", variantId: PRODUCT_ID }).success).toBe(false);
    expect(undoSaleSchema.safeParse({}).success).toBe(false);
  });

  it("falls back to 7 days for an unknown period", () => {
    expect(salesPeriodSchema.parse("today")).toBe("today");
    expect(salesPeriodSchema.parse("30d")).toBe("30d");
    for (const value of [undefined, "year", ["today"]]) expect(salesPeriodSchema.parse(value)).toBe("7d");
  });
});

describe("productSuggestionSchema", () => {
  it("accepts a suggestion with nulls", () => {
    expect(
      productSuggestionSchema.safeParse({ name: null, category: null, color: null }).success,
    ).toBe(true);
  });

  it("accepts a filled suggestion", () => {
    expect(
      productSuggestionSchema.safeParse({ name: "Polo", category: "shirt", color: "azul" }).success,
    ).toBe(true);
  });

  it("rejects a suggested price", () => {
    const result = productSuggestionSchema.safeParse({
      name: "Polo", category: "shirt", color: "azul", price: 25,
    });
    expect(result.success).toBe(false);
  });

  it("rejects a suggested size", () => {
    const result = productSuggestionSchema.safeParse({
      name: "Polo", category: "shirt", color: "azul", size: "M",
    });
    expect(result.success).toBe(false);
  });

  it("rejects a suggested variants list", () => {
    const result = productSuggestionSchema.safeParse({
      name: null, category: null, color: null, variants: [{ size: "M", quantity: 1 }],
    });
    expect(result.success).toBe(false);
  });

  it("rejects an unknown category", () => {
    expect(
      productSuggestionSchema.safeParse({ name: null, category: "coat", color: null }).success,
    ).toBe(false);
  });
});

describe("inventoryFilterSchema", () => {
  it("keeps valid filters", () => {
    expect(inventoryFilterSchema.parse({ q: " polo ", category: "shirt", status: "draft" })).toEqual({
      q: "polo",
      category: "shirt",
      status: "draft",
    });
  });

  it("drops invalid values instead of failing", () => {
    expect(
      inventoryFilterSchema.parse({ q: "a".repeat(81), category: "coat", status: "sold" }),
    ).toEqual({ q: undefined, category: undefined, status: undefined });
  });
});

describe("uploadFieldsSchema", () => {
  it("defaults the model to womenswear", () => {
    expect(uploadFieldsSchema.parse({ productId: PRODUCT_ID }).modelId).toBe("womenswear");
  });

  it("rejects an unknown model", () => {
    expect(uploadFieldsSchema.safeParse({ productId: PRODUCT_ID, modelId: "kids" }).success).toBe(false);
  });
});
