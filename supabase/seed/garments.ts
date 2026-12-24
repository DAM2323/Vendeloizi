// Original flat illustrations drawn in code: no photos, brands or third-party artwork.
import type { Category } from "../../lib/shared/constants";

export type Garment = {
  name: string;
  category: Category;
  color: string;
  price: number;
  variants: [size: string, quantity: number][];
  art: string;
};

const INK = "#2b2a28";
const shape = (d: string, fill: string) =>
  `<path d="${d}" fill="${fill}" stroke="${INK}" stroke-width="7" stroke-linejoin="round"/>`;
const line = (d: string, color = INK, width = 6) =>
  `<path d="${d}" fill="none" stroke="${color}" stroke-width="${width}" stroke-linecap="round"/>`;
const dot = (x: number, y: number) => `<circle cx="${x}" cy="${y}" r="9" fill="${INK}"/>`;

const TEE = "M300 230 L390 200 Q450 260 510 200 L600 230 L740 350 L660 460 L600 420 L600 880 L300 880 L300 420 L240 460 L160 350 Z";
const LONG = "M300 230 L390 200 Q450 260 510 200 L600 230 L690 300 L770 780 L670 800 L600 460 L600 880 L300 880 L300 460 L230 800 L130 780 L210 300 Z";
const TROUSERS = "M300 180 L600 180 L650 1000 L500 1000 L450 450 L400 1000 L250 1000 Z";

export const GARMENTS: Garment[] = [
  {
    name: "Everyday Cotton Tee",
    category: "t-shirt",
    color: "Terracotta",
    price: 39.9,
    variants: [["S", 6], ["M", 8], ["L", 4]],
    art: shape(TEE, "#c4653f") + line("M390 200 Q450 260 510 200") + line("M300 845 H600", "#9d4c2c"),
  },
  {
    name: "Striped Sailor Tee",
    category: "t-shirt",
    color: "Navy and white",
    price: 45,
    variants: [["XS", 2], ["S", 3], ["M", 0], ["L", 5]],
    art:
      shape(TEE, "#f4f1e8") +
      [470, 550, 630, 710, 790].map((y) => line(`M306 ${y} H594`, "#27406b", 28)).join("") +
      line("M390 200 Q450 260 510 200", "#27406b", 16),
  },
  {
    name: "Linen Button Shirt",
    category: "shirt",
    color: "Sage",
    price: 89.9,
    variants: [["M", 3], ["L", 3], ["XL", 1]],
    art:
      shape(LONG, "#9caf94") +
      shape("M390 200 L450 270 L510 200 L545 265 L480 320 L450 270 L420 320 L355 265 Z", "#aebfa7") +
      line("M450 290 V878") +
      [380, 480, 580, 680, 780].map((y) => dot(470, y)).join(""),
  },
  {
    name: "Soft Weekend Hoodie",
    category: "hoodie",
    color: "Charcoal",
    price: 119,
    variants: [["S", 2], ["M", 4], ["L", 2], ["XL", 2]],
    art:
      shape("M350 220 Q450 40 550 220 Z", "#4a4a4e") +
      shape(LONG, "#5a5a5f") +
      line("M370 210 Q450 340 530 210") +
      line("M420 290 V420", "#e9e4d8") +
      line("M480 290 V420", "#e9e4d8") +
      line("M350 700 H550 L580 830 H320 Z"),
  },
  {
    name: "Ribbed Knit Sweater",
    category: "sweater",
    color: "Mustard",
    price: 99.5,
    variants: [["ONE SIZE", 5]],
    art:
      shape(LONG, "#d3a12f") +
      [350, 390, 430, 470, 510, 550].map((x) => line(`M${x} 330 V820`, "#b4861d")).join("") +
      line("M300 835 H600"),
  },
  {
    name: "Straight Leg Jeans",
    category: "jeans",
    color: "Washed blue",
    price: 129.9,
    variants: [["28", 2], ["30", 3], ["32", 4], ["34", 1]],
    art:
      shape(TROUSERS, "#5b7fa8") +
      line("M300 240 H600") +
      line("M450 240 V450") +
      line("M320 260 Q340 340 420 330", "#e3b866") +
      line("M580 260 Q560 340 480 330", "#e3b866") +
      dot(450, 212),
  },
  {
    name: "Flowy Midi Dress",
    category: "dress",
    color: "Plum",
    price: 149,
    variants: [["S", 0], ["M", 0], ["L", 0]],
    art:
      shape("M360 180 L400 180 Q450 270 500 180 L540 180 L560 440 L720 1000 Q450 1060 180 1000 L340 440 Z", "#7b3f68") +
      line("M340 440 H560", "#efe6dc", 16) +
      line("M400 470 L330 990", "#5f2f50") +
      line("M500 470 L570 990", "#5f2f50"),
  },
  {
    name: "Utility Canvas Jacket",
    category: "jacket",
    color: "Olive",
    price: 189,
    variants: [["M", 2], ["L", 2]],
    art:
      shape(LONG, "#6d7245") +
      shape("M390 200 L450 330 L510 200 L560 260 L450 380 L340 260 Z", "#7d8253") +
      line("M450 380 V878") +
      line("M330 560 H420 V660 H330 Z") +
      line("M480 560 H570 V660 H480 Z") +
      dot(375, 585) +
      dot(525, 585),
  },
];

// A tiny block font keeps the label independent of the fonts installed on the machine.
const GLYPHS: Record<string, string> = {
  A: "01110 10001 10001 11111 10001 10001 10001",
  I: "11111 00100 00100 00100 00100 00100 11111",
  L: "10000 10000 10000 10000 10000 10000 11111",
  N: "10001 11001 10101 10101 10011 10001 10001",
  O: "01110 10001 10001 10001 10001 10001 01110",
  R: "11110 10001 10001 11110 10100 10010 10001",
  S: "01111 10000 10000 01110 00001 00001 11110",
  T: "11111 00100 00100 00100 00100 00100 00100",
  U: "10001 10001 10001 10001 10001 10001 01110",
};

function label(text: string, x: number, y: number, unit: number): string {
  return [...text]
    .flatMap((char, i) =>
      GLYPHS[char].split(" ").flatMap((bits, row) =>
        [...bits].map((bit, col) =>
          bit === "1"
            ? `<rect x="${x + (i * 6 + col) * unit}" y="${y + row * unit}" width="${unit}" height="${unit}" fill="#8a847a"/>`
            : "",
        ),
      ),
    )
    .join("");
}

export function toSvg(garment: Garment): string {
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" width="900" height="1200" viewBox="0 0 900 1200">` +
    `<rect width="900" height="1200" fill="#efece4"/>${garment.art}${label("ILLUSTRATION", 237, 1110, 6)}</svg>`
  );
}
