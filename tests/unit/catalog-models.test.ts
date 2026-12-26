import { describe, expect, it } from "vitest";
import { catalogModels, pickModel, viewFor } from "@/components/catalog/models";
import type { ModelId } from "@/lib/shared/constants";
import type { ProductImage } from "@/lib/shared/types";

const image = (kind: ProductImage["kind"], modelId: ModelId | null = null): ProductImage => ({
  id: `${kind}-${modelId}`,
  kind,
  modelId,
  isMock: false,
  width: 3,
  height: 4,
});
const original = image("original");
const main = image("on_model", "womenswear");
const extra = image("model_view", "menswear");

describe("catalogModels", () => {
  it("offers nothing until one garment can be seen on two models", () => {
    expect(catalogModels([])).toEqual([]);
    expect(catalogModels([{ images: [original, main] }])).toEqual([]);
    expect(catalogModels([{ images: [original, main] }, { images: [original, extra] }])).toEqual([]);
  });
  it("then offers every model in the store, in display order", () => {
    const products = [
      { images: [original, image("model_view", "woman_deep")] },
      { images: [original, extra, main] },
      { images: [original] },
    ];
    expect(catalogModels(products)).toEqual(["womenswear", "menswear", "woman_deep"]);
  });
});

describe("viewFor", () => {
  it("shows the main preview when nobody was chosen, or the first extra one", () => {
    expect(viewFor({ images: [original, extra, main] }, null)).toBe(main);
    expect(viewFor({ images: [original, extra] }, null)).toBe(extra);
    expect(viewFor({ images: [original, image("cutout")] }, null)).toBeUndefined();
  });
  it("shows only the chosen model, never another one in its place", () => {
    expect(viewFor({ images: [original, main, extra] }, "womenswear")).toBe(main);
    expect(viewFor({ images: [original, main, extra] }, "menswear")).toBe(extra);
    expect(viewFor({ images: [original, main] }, "menswear")).toBeUndefined();
  });
});

it("reads only known models from the cookie", () => {
  expect(pickModel("menswear")).toBe("menswear");
  for (const value of [undefined, "", "none", "someone"]) expect(pickModel(value)).toBeNull();
});
