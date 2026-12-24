// lib/shared/format.ts
import { CURRENCIES, LETTER_SIZES, type Currency } from "./constants";

/** formatPrice(1259.9, "PEN") === "S/ 1,259.90". Zero-decimal currencies show cents only if present. */
export function formatPrice(amount: number, currency: Currency): string {
  const { symbol, decimals } = CURRENCIES[currency];
  const digits = Number.isInteger(amount) ? decimals : 2;
  const value = new Intl.NumberFormat("en-US", {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  }).format(amount);
  return `${symbol} ${value}`;
}

/** Letter sizes first (XS..XXL), then the rest in natural order. */
export function compareSizes(a: string, b: string): number {
  const order: readonly string[] = LETTER_SIZES;
  const ia = order.indexOf(a);
  const ib = order.indexOf(b);
  if (ia !== -1 || ib !== -1) return (ia === -1 ? 99 : ia) - (ib === -1 ? 99 : ib);
  return a.localeCompare(b, "en", { numeric: true });
}

/** Resized versions exist for original and cutout only. on_model always returns its exact bytes. */
export function imageUrl(imageId: string, width?: 480 | 960): string {
  return `/api/images/${imageId}${width ? `?w=${width}` : ""}`;
}
