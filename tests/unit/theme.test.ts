import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const css = readFileSync(fileURLToPath(new URL("../../app/globals.css", import.meta.url)), "utf8");

function block(selector: string): Record<string, string> {
  const start = css.indexOf(`${selector} {`);
  if (start === -1) throw new Error(`${selector} is not in globals.css`);
  const body = css.slice(css.indexOf("{", start) + 1, css.indexOf("}", start));
  return Object.fromEntries([...body.matchAll(/^\s*([\w-]+):\s*([^;]+);/gm)].map(([, name, value]) => [name, value]));
}
const light = block("@theme");
const chosen = block(':root[data-theme="dark"]');
const system = block(":root:not([data-theme])");
const themes = { light, dark: { ...light, ...chosen } };

function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5]
    .map((at) => parseInt(hex.slice(at, at + 2), 16) / 255)
    .map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
function contrast(theme: Record<string, string>, a: string, b: string): number {
  const [high, low] = [a, b].map((name) => luminance(theme[`--color-${name}`])).sort((x, y) => y - x);
  return (high + 0.05) / (low + 0.05);
}

const CARDS = ["lemon", "pink", "green", "orange"];
/** Text on background, as used in globals.css and in the components. */
const TEXT: [string, string][] = [
  ["ink", "paper"],
  ["ink", "ground"], // read-only link, preview being made
  ["paper", "ink"], // black tags, chosen sizes
  ["soft", "paper"],
  ["soft", "ground"], // disabled buttons
  ["danger", "paper"],
  ["paper", "danger"], // delete button
  ["chalk", "tarp"], // main button
  ["chalk", "band"],
  ["coal", "chalk"], // landing button
  ["chalk", "coal"], // sale notice
  ["lemon", "coal"], // undo
  ["coal", "cutout"], // pale cards of the overview
  ...CARDS.map((card): [string, string] => ["coal", card]),
];
/** Controls, focus rings and other marks that must be told apart. */
const MARKS: [string, string][] = [
  ["ink", "paper"], // borders and focus ring
  ["danger", "paper"],
  ["soft", "paper"], // dashed borders
  ["tarp", "paper"], // chosen tab, check mark
  ["tarp", "ground"], // progress bars
  ["chalk", "tarp"], // knob of a switch
  ["chalk", "band"], // focus ring on the bands
  ...CARDS.map((card): [string, string] => ["coal", card]),
];

describe.each(Object.entries(themes))("%s theme", (_, theme) => {
  it.each(TEXT)("text %s on %s reaches AA (4.5)", (text, background) => {
    expect(contrast(theme, text, background)).toBeGreaterThanOrEqual(4.5);
  });
  it.each(MARKS)("mark %s on %s reaches 3", (mark, background) => {
    expect(contrast(theme, mark, background)).toBeGreaterThanOrEqual(3);
  });
});

it("is the same dark theme when chosen and when it comes from the system", () => {
  expect(Object.keys(chosen).length).toBeGreaterThan(6);
  expect(system).toEqual(chosen);
  expect(chosen["color-scheme"]).toBe("dark");
});

it("keeps cutouts on a light background in the dark theme", () => {
  expect(luminance(themes.dark["--color-cutout"])).toBeGreaterThan(0.7);
});
