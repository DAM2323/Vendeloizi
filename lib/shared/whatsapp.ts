// lib/shared/whatsapp.ts
import type { Currency } from "./constants";
import { formatPrice } from "./format";

/** Returns E.164 digits without "+", or null if invalid. */
export function normalizeWhatsapp(input: string): string | null {
  const compact = input.trim().replace(/[\s().-]/g, "");
  const international = /^(\+|00)/.test(compact);
  let digits = compact.replace(/^(\+|00)/, "");
  if (!/^\d+$/.test(digits)) return null;
  if (!international) {
    if (/^9\d{8}$/.test(digits)) digits = `51${digits}`; // Peruvian mobile
    else if (!/^519\d{8}$/.test(digits)) return null; // other countries need the prefix
  }
  if (digits.startsWith("51") && !/^519\d{8}$/.test(digits)) return null;
  return /^[1-9]\d{7,14}$/.test(digits) ? digits : null;
}

export function whatsappUrl(p: {
  whatsapp: string;
  storeName: string;
  productName: string;
  size: string;
  price: number;
  currency: Currency;
}): string {
  const text =
    `Hi ${p.storeName}! I'm interested in "${p.productName}", ` +
    `size ${p.size}, ${formatPrice(p.price, p.currency)}. Is it available?`;
  return `https://wa.me/${p.whatsapp}?text=${encodeURIComponent(text)}`;
}
