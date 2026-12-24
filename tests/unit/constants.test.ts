import { describe, expect, it } from "vitest";
import {
  AI_STEPS, CATEGORIES, CATEGORY_CODES, CURRENCIES, CURRENCY_CODES, DEFAULT_CURRENCY,
  DEFAULT_MODEL_ID, LETTER_SIZES, LIST_LIMIT, MAX_QUANTITY, MODEL_IDS, NUMBER_SIZES,
  ONE_SIZE, PRODUCT_STATUSES, UPLOAD_MAX_BYTES, UPLOAD_MAX_SIDE, UPLOAD_MIME_TYPES,
} from "../../lib/shared/constants";

describe("currencies", () => {
  it("lists every currency with its code as key", () => {
    expect(CURRENCY_CODES).toEqual(Object.keys(CURRENCIES));
    expect(CURRENCY_CODES).toHaveLength(9);
  });

  it("defaults to PEN", () => {
    expect(DEFAULT_CURRENCY).toBe("PEN");
    expect(CURRENCY_CODES).toContain(DEFAULT_CURRENCY);
  });

  it("uses zero decimals only for COP and CLP", () => {
    const zero = CURRENCY_CODES.filter((code) => CURRENCIES[code].decimals === 0);
    expect(zero.sort()).toEqual(["CLP", "COP"]);
  });
});

describe("categories", () => {
  it("has a code list matching the label map", () => {
    expect(CATEGORY_CODES).toEqual(Object.keys(CATEGORIES));
    expect(CATEGORY_CODES).toHaveLength(14);
  });

  it("keeps the slug-style code for t-shirts", () => {
    expect(CATEGORY_CODES[0]).toBe("t-shirt");
    expect(CATEGORIES["t-shirt"]).toBe("T-shirts");
  });
});

describe("sizes", () => {
  it("orders letter sizes from XS to XXL", () => {
    expect([...LETTER_SIZES]).toEqual(["XS", "S", "M", "L", "XL", "XXL"]);
  });

  it("lists numeric sizes in ascending order", () => {
    const numbers = NUMBER_SIZES.map(Number);
    expect([...numbers].sort((a, b) => a - b)).toEqual(numbers);
  });

  it("exposes the one-size label in uppercase", () => {
    expect(ONE_SIZE).toBe("ONE SIZE");
  });
});

describe("enumerations and limits", () => {
  it("lists product statuses", () => {
    expect([...PRODUCT_STATUSES]).toEqual(["draft", "published", "hidden"]);
  });

  it("lists AI steps in pipeline order", () => {
    expect([...AI_STEPS]).toEqual(["cutout", "suggest", "on_model"]);
  });

  it("defaults the model to womenswear", () => {
    expect(MODEL_IDS).toContain(DEFAULT_MODEL_ID);
    expect(DEFAULT_MODEL_ID).toBe("womenswear");
  });

  it("keeps upload limits consistent", () => {
    expect(UPLOAD_MAX_BYTES).toBe(4_000_000);
    expect(UPLOAD_MAX_SIDE).toBe(1600);
    expect([...UPLOAD_MIME_TYPES]).toEqual(["image/jpeg", "image/png", "image/webp"]);
    expect(MAX_QUANTITY).toBe(9999);
    expect(LIST_LIMIT).toBe(200);
  });
});
