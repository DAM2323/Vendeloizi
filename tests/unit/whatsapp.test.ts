import { describe, expect, it } from "vitest";
import { normalizeWhatsapp, whatsappUrl } from "../../lib/shared/whatsapp";

describe("normalizeWhatsapp", () => {
  it.each([
    ["987 654 321", "51987654321"],
    ["+51 987-654-321", "51987654321"],
    ["0051987654321", "51987654321"],
    ["51987654321", "51987654321"],
    ["+51 987 654 321", "51987654321"],
    ["987654321", "51987654321"],
    ["(987) 654-321", "51987654321"],
    ["  +51987654321  ", "51987654321"],
  ])("normalises Peruvian mobile %j to %j", (input, expected) => {
    expect(normalizeWhatsapp(input)).toBe(expected);
  });

  it.each([
    ["+1 (415) 555-2671", "14155552671"],
    ["+44 20 7946 0958", "442079460958"],
    ["0014155552671", "14155552671"],
    ["+123456789", "123456789"],
  ])("normalises international %j to %j", (input, expected) => {
    expect(normalizeWhatsapp(input)).toBe(expected);
  });

  it.each([
    ["4155552671", "local number without country code outside Peru"],
    ["+51 1 234 5678", "Peruvian landline"],
    ["abc", "letters"],
    ["", "empty string"],
    ["   ", "blank string"],
    ["+", "plus sign only"],
    ["+0123456789", "country code cannot start with zero"],
    ["+51 98765432", "Peruvian mobile one digit short"],
    ["+51 9876543210", "Peruvian mobile one digit long"],
    ["98765432", "local Peruvian mobile too short"],
    ["987 654 3210", "local Peruvian mobile too long"],
    ["+1 415 555 2671 ext 4", "trailing text"],
    ["+1234567", "below the 8-digit minimum"],
    ["+1234567890123456", "above the 15-digit maximum"],
  ])("rejects %j (%s)", (input) => {
    expect(normalizeWhatsapp(input)).toBeNull();
  });

  it("accepts the 15-digit maximum and 8-digit minimum", () => {
    expect(normalizeWhatsapp("+123456789012345")).toBe("123456789012345");
    expect(normalizeWhatsapp("+12345678")).toBe("12345678");
  });
});

describe("whatsappUrl", () => {
  const base = {
    whatsapp: "51987654321",
    storeName: "Tienda Lima",
    productName: "Polo basico",
    size: "M",
    price: 19.99,
    currency: "PEN" as const,
  };

  it("builds a wa.me link with the encoded message", () => {
    const url = whatsappUrl(base);
    expect(url.startsWith("https://wa.me/51987654321?text=")).toBe(true);
    const text = new URL(url).searchParams.get("text");
    expect(text).toBe(
      `Hi Tienda Lima! I'm interested in "Polo basico", size M, S/ 19.99. Is it available?`,
    );
  });

  it("encodes accents and the enye", () => {
    const url = whatsappUrl({ ...base, productName: "Camisa Ñandú azul" });
    expect(url).toContain("Camisa%20%C3%91and%C3%BA%20azul");
    expect(url).not.toContain("Ñ");
    expect(new URL(url).searchParams.get("text")).toContain("Camisa Ñandú azul");
  });

  it("encodes ampersands so they do not split the query", () => {
    const url = whatsappUrl({ ...base, productName: "Jeans & Co" });
    expect(url).toContain("Jeans%20%26%20Co");
    expect(new URL(url).searchParams.get("text")).toContain('"Jeans & Co"');
  });

  it("encodes double quotes", () => {
    const url = whatsappUrl({ ...base, productName: 'Talla "grande"' });
    expect(url).toContain("%22grande%22");
    expect(new URL(url).searchParams.get("text")).toContain('"Talla "grande""');
  });

  it("round-trips emoji in store and product names", () => {
    const url = whatsappUrl({ ...base, storeName: "Moda 👗", productName: "Vestido 🌸" });
    expect(url).not.toMatch(/[^\x00-\x7F]/);
    expect(new URL(url).searchParams.get("text")).toContain("Hi Moda 👗!");
    expect(new URL(url).searchParams.get("text")).toContain('"Vestido 🌸"');
  });

  it("formats a zero price with two decimals", () => {
    const text = new URL(whatsappUrl({ ...base, price: 0 })).searchParams.get("text");
    expect(text).toContain("S/ 0.00");
  });

  it("formats zero-decimal currencies without decimals", () => {
    const text = new URL(
      whatsappUrl({ ...base, price: 15000, currency: "COP" }),
    ).searchParams.get("text");
    expect(text).toContain("size M, COL$ 15,000. Is it available?");
  });

  it("encodes the currency symbol", () => {
    const url = whatsappUrl({ ...base, price: 5, currency: "EUR" });
    expect(new URL(url).searchParams.get("text")).toContain("€ 5.00");
    expect(url).toContain("%E2%82%AC");
  });
});
