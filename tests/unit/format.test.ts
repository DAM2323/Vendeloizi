import { describe, expect, it } from "vitest";
import { compareSizes, formatPrice, imageUrl } from "../../lib/shared/format";

describe("formatPrice", () => {
  it("matches the documented example", () => {
    expect(formatPrice(1259.9, "PEN")).toBe("S/ 1,259.90");
  });

  it("shows two decimals for whole amounts in 2-decimal currencies", () => {
    expect(formatPrice(0, "PEN")).toBe("S/ 0.00");
    expect(formatPrice(50, "USD")).toBe("US$ 50.00");
  });

  it("shows no decimals for whole amounts in zero-decimal currencies", () => {
    expect(formatPrice(0, "COP")).toBe("COL$ 0");
    expect(formatPrice(1259, "CLP")).toBe("CLP$ 1,259");
  });

  it("shows cents in zero-decimal currencies when the amount has them", () => {
    expect(formatPrice(1500.5, "COP")).toBe("COL$ 1,500.50");
  });

  it("keeps two decimals for amounts with cents", () => {
    expect(formatPrice(19.99, "PEN")).toBe("S/ 19.99");
    expect(formatPrice(0.1 + 0.2, "PEN")).toBe("S/ 0.30");
  });

  it("groups thousands with commas", () => {
    expect(formatPrice(99_999_999.99, "EUR")).toBe("€ 99,999,999.99");
  });

  it("uses each currency symbol", () => {
    expect(formatPrice(10, "MXN")).toBe("MX$ 10.00");
    expect(formatPrice(10, "BOB")).toBe("Bs 10.00");
    expect(formatPrice(10, "BRL")).toBe("R$ 10.00");
  });
});

describe("compareSizes", () => {
  it("puts letter sizes first in XS..XXL order", () => {
    const sizes = ["XXL", "M", "XS", "XL", "S", "L"];
    expect([...sizes].sort(compareSizes)).toEqual(["XS", "S", "M", "L", "XL", "XXL"]);
  });

  it("puts letter sizes before numeric sizes", () => {
    expect(["28", "M"].sort(compareSizes)).toEqual(["M", "28"]);
  });

  it("sorts numeric sizes naturally, not lexically", () => {
    expect(["100", "26", "8", "9"].sort(compareSizes)).toEqual(["8", "9", "26", "100"]);
  });

  it("puts unknown labels after known letter sizes", () => {
    expect(["ONE SIZE", "XXL", "S"].sort(compareSizes)).toEqual(["S", "XXL", "ONE SIZE"]);
  });

  it("returns 0 for equal sizes", () => {
    expect(compareSizes("M", "M")).toBe(0);
    expect(compareSizes("28", "28")).toBe(0);
  });

  it("is antisymmetric across letter and numeric sizes", () => {
    expect(Math.sign(compareSizes("XS", "26"))).toBe(-1);
    expect(Math.sign(compareSizes("26", "XS"))).toBe(1);
  });
});

describe("imageUrl", () => {
  it("builds the bare path without a width", () => {
    expect(imageUrl("abc-123")).toBe("/api/images/abc-123");
  });

  it("adds the width query for resized variants", () => {
    expect(imageUrl("abc-123", 480)).toBe("/api/images/abc-123?w=480");
    expect(imageUrl("abc-123", 960)).toBe("/api/images/abc-123?w=960");
  });
});
