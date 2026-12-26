import { describe, expect, it } from "vitest";
import { DICTIONARIES, errorText, fieldText, pickLang, pickTheme } from "../../lib/shared/i18n";
import { MESSAGES } from "../../lib/shared/messages";
import { err, ERROR_MESSAGES } from "../../lib/shared/result";
import { completeProductSchema, createStoreSchema, loginSchema } from "../../lib/shared/schemas";
import { whatsappUrl } from "../../lib/shared/whatsapp";

const { en, es } = DICTIONARIES;

/** Every text by its path. Texts with blanks to fill are called with sample values. */
function texts(node: unknown, path = ""): Map<string, string> {
  if (typeof node === "string") return new Map([[path, node]]);
  if (typeof node === "function") {
    const args = path.endsWith(".message") ? [{ store: "Aurora", order: "A1B2C3", product: "Polo", size: "M", price: "S/ 5.00" }] : ["7", "8", "9"];
    return new Map([[path, node(...args) as string]]);
  }
  return new Map(
    Object.entries(node as object).flatMap(([key, value]) => [...texts(value, path ? `${path}.${key}` : key)]),
  );
}
const english = texts(en);
const spanish = texts(es);

describe("dictionaries", () => {
  it("have the same keys", () => {
    expect([...spanish.keys()].sort()).toEqual([...english.keys()].sort());
    expect(english.size).toBeGreaterThan(300);
  });

  it.each([["en", english], ["es", spanish]] as const)("%s has no empty, broken or dashed text", (_, map) => {
    for (const [path, text] of map) {
      expect(text.trim().length, path).toBeGreaterThan(0);
      expect(text, path).not.toMatch(/undefined|\[object|[\u2013\u2014]/);
    }
  });

  it("leaves nothing in English by mistake", () => {
    const same = [...spanish].filter(([path, text]) => english.get(path) === text).map(([, text]) => text);
    expect([...new Set(same)].sort()).toEqual(["Beige", "Boliviano", "Color", "Euro", "Jeans", "Shorts", "Stock"]);
  });

  it("says that mock results are not real AI in both languages", () => {
    for (const path of ["images.mock", "images.onModelMockAlt", "images.cutoutMockAlt", "ai.doneMock", "review.mock"]) {
      expect(english.get(path), path).toMatch(/mock/i);
      expect(spanish.get(path), path).toMatch(/simula.*no es IA real/i);
    }
    expect(es.images.onModel).toBe("Vista con IA");
  });
});

describe("pickLang", () => {
  it.each([
    [undefined, "es", "es"],
    [undefined, "es-PE,es;q=0.9,en;q=0.8", "es"],
    [undefined, "ES-419", "es"],
    [undefined, "en-US,en;q=0.9,es;q=0.8", "en"],
    [undefined, "es;q=0.3,en;q=0.7", "en"],
    [undefined, "qu-PE,es;q=0.9,en;q=0.5", "es"],
    [undefined, "fr-FR,fr;q=0.9", "en"],
    [undefined, "es;q=0,fr", "en"],
    [undefined, "est", "en"],
    [undefined, "*", "en"],
    [undefined, "", "en"],
    [undefined, null, "en"],
    ["es", "en-US", "es"],
    ["en", "es-PE", "en"],
    ["constructor", "es-PE", "es"],
  ])("cookie %j and Accept-Language %j give %s", (cookie, header, lang) => {
    expect(pickLang(cookie, header)).toBe(lang);
  });
});

it("pickTheme follows the system unless a known theme was chosen", () => {
  expect(["light", "dark", "blue", undefined].map(pickTheme)).toEqual(["light", "dark", null, null]);
});

describe("error translation", () => {
  it("has a different English text for every message, because the text is the key", () => {
    const all = Object.values(MESSAGES);
    expect(new Set(all).size).toBe(all.length);
  });

  it("translates every message and every error a field can show", () => {
    for (const [key, text] of Object.entries(MESSAGES)) {
      expect(fieldText(es, text)).toBe(es.messages[key as keyof typeof MESSAGES]);
      expect(fieldText(en, text)).toBe(text);
    }
    expect(fieldText(es, ERROR_MESSAGES.SLUG_TAKEN)).toBe(es.errors.SLUG_TAKEN);
  });

  it("translates what the schemas answer and hides texts of the validation library", () => {
    const issues = (result: { error?: { issues: { message: string }[] } }) => result.error?.issues.map((i) => fieldText(es, i.message));
    expect(issues(loginSchema.safeParse({ email: "x", password: "" }))).toEqual([es.messages.email, es.messages.password]);
    expect(issues(loginSchema.safeParse({ email: "a@b.co", password: "x".repeat(73) }))).toEqual([es.messages.invalid]);
    expect(issues(createStoreSchema.safeParse({ name: "", slug: "a", whatsapp: "1" }))).toEqual([
      es.messages.storeName,
      es.messages.min3,
      es.messages.whatsapp,
    ]);
    const publish = issues(completeProductSchema.safeParse({ name: null, category: null, price: null, variants: [], color: null }));
    expect(publish).toEqual(expect.arrayContaining([es.messages.name, es.messages.category, es.messages.price, es.messages.sizesMin]));
  });

  it("translates by code, and connection failures by their text", () => {
    const denied = err("INVALID_CREDENTIALS");
    if (denied.ok) throw new Error("unreachable");
    expect(errorText(es, denied.error)).toBe("Correo o contraseña incorrectos.");
    expect(errorText(es, { code: "INTERNAL", message: MESSAGES.offline })).toBe(es.messages.offline);
    expect(errorText(es, { code: "INTERNAL", message: "text from another version" })).toBe(es.errors.INTERNAL);
  });
});

it("writes the WhatsApp order in Spanish without touching the seller's data or the price", () => {
  const base = { whatsapp: "51987654321", storeName: "Aurora Modas", productName: "Blue shirt", price: 1259.9, currency: "PEN" as const };
  const text = (size: string) => new URL(whatsappUrl({ ...base, size }, es)).searchParams.get("text");
  expect(text("M")).toBe('¡Hola, Aurora Modas! Me interesa "Blue shirt", talla M, S/ 1,259.90. ¿Está disponible?');
  expect(text("ONE SIZE")).toContain("talla única");
});
