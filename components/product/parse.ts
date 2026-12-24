/** Reads a typed price: "39,90", "39.90", "1,259.90" and "1.259,90" all work. NaN when it is not a number. */
export function parsePrice(text: string): number {
  const compact = text.replace(/[^\d.,-]/g, "");
  const separators = compact.match(/[.,]/g) ?? [];
  const lastSeparator = Math.max(compact.lastIndexOf("."), compact.lastIndexOf(","));
  const decimals = compact.length - lastSeparator - 1;
  const mixed = new Set(separators).size > 1;
  // A single kind of separator followed by exactly three digits groups thousands: "1,259".
  const thousandsOnly = separators.length > 0 && !mixed && decimals === 3;
  const clean =
    lastSeparator === -1 || thousandsOnly
      ? compact.replace(/[.,]/g, "")
      : `${compact.slice(0, lastSeparator).replace(/[.,]/g, "")}.${compact.slice(lastSeparator + 1)}`;
  return clean === "" || clean === "." ? Number.NaN : Number(clean);
}

const COLORS: Record<string, string> = {
  black: "#111111",
  white: "#ffffff",
  gray: "#8a8d91",
  beige: "#d9c7a3",
  brown: "#6f4a2f",
  red: "#c8203a",
  burgundy: "#6d1028",
  pink: "#f28cb1",
  orange: "#ea7a1c",
  yellow: "#f2c318",
  green: "#1f7a55",
  olive: "#6b6b2a",
  "light blue": "#9cc7e8",
  blue: "#2453a6",
  navy: "#1c2a4a",
  purple: "#6b3fa0",
};
export const COLOR_NAMES = Object.keys(COLORS).map((name) => name[0].toUpperCase() + name.slice(1));

export function swatchFor(color: string): string | null {
  return COLORS[color.trim().toLowerCase().replace("grey", "gray")] ?? null;
}
