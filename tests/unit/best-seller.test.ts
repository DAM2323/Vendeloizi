import { expect, it } from "vitest";
import { bestSeller } from "../../components/panel/sales-screen";
import type { Sale } from "../../lib/shared/types";

const sale = (productId: string | null, name: string): Sale => ({ id: name, productId, name, size: "M", price: 1, soldAt: "", imageId: null });

it("names the garment sold most, by garment and not by name", () => {
  expect(bestSeller([])).toBeNull();
  expect(bestSeller([sale("a", "Polo"), sale("b", "Polo")])).toBeNull();
  expect(bestSeller([sale("a", "Polo"), sale("b", "Falda"), sale("b", "Falda larga"), sale(null, "Vieja")])).toEqual({ name: "Falda", units: 2 });
});
