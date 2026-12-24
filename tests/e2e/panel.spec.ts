import { randomUUID } from "node:crypto";
import type { Page } from "@playwright/test";
import { admin, expect, logIn, productRows, seedProduct, shortId, test, type Seller } from "./support";

const DAY_MS = 86_400_000;
const button = (page: Page, name: string | RegExp) => page.getByRole("button", { name, exact: true });
const main = (page: Page) => page.getByRole("main");
const nav = (page: Page) => page.getByRole("navigation", { name: "My store" });

async function saleRows(seller: Seller) {
  const { data, error } = await admin().from("sales").select("name, size, price, product_id").eq("store_id", seller.storeId!);
  if (error) throw error;
  return data;
}
async function quantity(productId: string, size = "M") {
  const { data } = await admin().from("product_variants").select("quantity").eq("product_id", productId).eq("size", size).single();
  return data?.quantity;
}
async function seedSale(seller: Seller, sale: { name: string; price: number; daysAgo?: number; minutesAgo?: number }) {
  const ago = (sale.daysAgo ?? 0) * DAY_MS + (sale.minutesAgo ?? 0) * 60_000;
  const { error } = await admin()
    .from("sales")
    .insert({ id: randomUUID(), store_id: seller.storeId, name: sale.name, size: "M", price: sale.price, sold_at: new Date(Date.now() - ago).toISOString() });
  if (error) throw error;
}
/** A card of the overview, by its label. */
const figure = (page: Page, label: string) => main(page).getByRole("link", { name: new RegExp(`^${label}`) });

test("a sale shows up in the overview and in the sales, and undoing it brings the stock back", async ({ page, makeSeller }) => {
  const seller = await makeSeller();
  const name = `Polo ${shortId()}`;
  const product = await seedProduct(seller, { name, status: "published", sizes: { M: 5 } });
  await logIn(page, seller);
  await page.goto("/app/garments");
  const sell = main(page).getByRole("button", { name: new RegExp(`^Sell one ${name}, size M`) });
  // Three fast taps: none is lost and each is one sale.
  for (let tap = 0; tap < 3; tap++) await sell.click();
  await expect(page.getByText(`Sold 3, size M: ${name}`)).toBeVisible();
  await expect.poll(() => quantity(product.id)).toBe(2);
  await expect.poll(async () => (await saleRows(seller)).length).toBe(3);
  // The notice takes back the last one.
  await button(page, "Undo").click();
  await expect.poll(() => quantity(product.id)).toBe(3);
  expect(await saleRows(seller)).toEqual(Array(2).fill({ name, size: "M", price: 19.99, product_id: product.id }));

  await page.goto("/app");
  await expect(figure(page, "Sold today")).toContainText("S/ 39.98");
  await expect(figure(page, "Sold today")).toContainText("2 pieces");
  await expect(figure(page, "Last 7 days")).toContainText("S/ 39.98");
  await expect(figure(page, "In stock")).toContainText("3");
  await expect(main(page).getByText(`${name}, M`)).toHaveCount(2);

  await nav(page).getByRole("link", { name: "Sales", exact: true }).click();
  await page.waitForURL(/\/app\/sales$/);
  await expect(main(page).getByText("S/ 39.98")).toBeVisible();
  const undo = main(page).getByRole("button", { name: new RegExp(`^Undo ${name}, M`) });
  await expect(undo).toHaveCount(2);
  await undo.first().click();
  const dialog = page.getByRole("dialog", { name: "Undo this sale?" });
  await dialog.getByRole("button", { name: "Keep it" }).click();
  await expect(dialog).toHaveCount(0);
  expect(await saleRows(seller)).toHaveLength(2);
  await undo.first().click();
  await dialog.getByRole("button", { name: "Undo sale" }).click();
  await expect(page.getByText("Sale undone. That size now has 4 in stock.")).toBeVisible();
  await expect(undo).toHaveCount(1);
  await expect(main(page).getByText("1 piece", { exact: true })).toBeVisible();
  expect(await quantity(product.id)).toBe(4);
  expect(await saleRows(seller)).toHaveLength(1);
});

test("a sale whose answer is lost is sent again and counts once", async ({ page, makeSeller }) => {
  const seller = await makeSeller();
  const product = await seedProduct(seller, { name: "Polo Red", status: "published", sizes: { M: 5 } });
  await logIn(page, seller);
  await page.goto("/app/garments");
  let actions = 0;
  await page.route("**/app/garments", async (route) => {
    if (route.request().method() !== "POST") return route.continue();
    actions += 1;
    if (actions > 1) return route.continue();
    await route.fetch(); // the server does it, but the phone never hears back
    return route.abort();
  });
  await main(page).getByRole("button", { name: /^Sell one Polo Red/ }).click();
  await expect.poll(() => actions).toBe(2);
  await expect(main(page).getByText("4 left")).toBeVisible();
  expect(await saleRows(seller)).toHaveLength(1);
  expect(await quantity(product.id)).toBe(4);
});

test("deleting the garment keeps its sale, and undoing it then only removes the sale", async ({ page, makeSeller }) => {
  const seller = await makeSeller();
  const name = `Blusa ${shortId()}`;
  const product = await seedProduct(seller, { name, status: "published", sizes: { M: 2 } });
  await logIn(page, seller);
  await page.goto(`/app/products/${product.id}`);
  await button(page, "Sold one, size M").click();
  await expect.poll(async () => (await saleRows(seller)).length).toBe(1);
  await button(page, "Delete garment").click();
  await button(page, "Delete").click();
  await page.waitForURL(/\/app\/garments$/);

  await page.goto("/app/sales");
  await expect(main(page).getByText(name, { exact: true })).toBeVisible();
  await expect(main(page).getByRole("link", { name })).toHaveCount(0);
  await expect(main(page).getByText("S/ 19.99").first()).toBeVisible();
  await main(page).getByRole("button", { name: new RegExp(`^Undo ${name}`) }).click();
  await expect(page.getByText("The garment was deleted, so your stock does not change.")).toBeVisible();
  await button(page, "Undo sale").click();
  await expect(page.getByText("That size no longer exists, so your stock did not change.")).toBeVisible();
  await expect(page.getByText("No sales in the last 7 days")).toBeVisible();
});

test("the period filter changes the list and the total", async ({ page, makeSeller }) => {
  const seller = await makeSeller();
  await seedSale(seller, { name: "Polo Hoy", price: 10 });
  await seedSale(seller, { name: "Polo Semana", price: 20.5, daysAgo: 4 });
  await seedSale(seller, { name: "Polo Mes", price: 40, daysAgo: 20 });
  await seedSale(seller, { name: "Polo Viejo", price: 80, daysAgo: 45 });
  await logIn(page, seller);
  await page.goto("/app/sales");
  const period = page.getByRole("navigation", { name: "Period" });
  for (const [label, total, names] of [
    ["Last 7 days", "S/ 30.50", ["Polo Hoy", "Polo Semana"]],
    ["Today", "S/ 10.00", ["Polo Hoy"]],
    ["Last 30 days", "S/ 70.50", ["Polo Hoy", "Polo Semana", "Polo Mes"]],
  ] as const) {
    await period.getByRole("link", { name: label }).click();
    await expect(period.getByRole("link", { name: label })).toHaveAttribute("aria-current", "true");
    await expect(period.locator("[aria-current]")).toHaveCount(1);
    await expect(main(page).getByText(total).first()).toBeVisible();
    await expect(main(page).getByRole("rowheader")).toHaveCount(names.length);
    for (const name of names) await expect(main(page).getByText(name, { exact: true })).toBeVisible();
  }
});

test("sizes running low are listed, and Add refills them", async ({ page, makeSeller }) => {
  const seller = await makeSeller();
  const product = await seedProduct(seller, { name: "Falda Lino", status: "published", sizes: { S: 4, M: 1, L: 0 } });
  await seedProduct(seller, { name: "Falda Oculta", status: "hidden", sizes: { M: 1 } });
  await logIn(page, seller);
  const low = page.getByRole("region", { name: "Running low" });
  await expect(low.getByRole("listitem")).toHaveCount(1);
  await expect(low.getByText("Falda Lino, M", { exact: true }).first()).toBeVisible();
  await low.getByRole("button", { name: "Add Falda Lino, M" }).click();
  await page.getByLabel("How many came in?").fill("6");
  await page.getByRole("dialog").getByRole("button", { name: "Add", exact: true }).click();
  await expect(page.getByText("Added 6, size M: Falda Lino")).toBeVisible();
  await expect(low.getByText("No size is down to its last piece.")).toBeVisible();
  expect(await quantity(product.id)).toBe(7);
  await expect(page.getByRole("heading", { level: 1 })).toBeFocused();
});

test("a new store is guided in three steps that are marked as they are done", async ({ page, makeSeller }) => {
  const seller = await makeSeller();
  await logIn(page, seller);
  const steps = page.getByRole("region", { name: "Open your store in 3 steps" });
  await expect(steps.getByRole("listitem")).toHaveCount(3);
  await expect(steps.getByText("Done", { exact: true })).toHaveCount(0);
  await expect(steps.getByRole("link", { name: "Snap my first garment" })).toHaveAttribute("href", "/app/new");

  const draft = await seedProduct(seller, { name: "Polo Paso", status: "draft", sizes: { M: 3 } });
  await page.reload();
  await expect(steps.getByText("Done", { exact: true })).toHaveCount(1);
  await expect(steps.getByRole("link", { name: "Finish my garment" })).toHaveAttribute("href", `/app/products/${draft.id}/review`);

  await admin().from("products").update({ status: "published" }).eq("id", draft.id);
  await page.reload();
  await expect(steps.getByText("Done", { exact: true })).toHaveCount(2);
  await page.evaluate(() => Object.defineProperty(navigator, "share", { value: async () => {}, configurable: true }));
  await steps.getByRole("button", { name: "Share my store link" }).click();
  await expect(steps).toHaveCount(0);
  await page.reload();
  await expect(figure(page, "In stock")).toContainText("3");
  await expect(steps).toHaveCount(0);
});

const TABS = [["Overview", "/app"], ["Garments", "/app/garments"], ["Sales", "/app/sales"], ["My store", "/app/settings"]];

async function checkNavigation(page: Page) {
  for (const [name, path] of TABS) {
    await nav(page).getByRole("link", { name, exact: true }).click();
    await expect(page).toHaveURL(new RegExp(`${path}$`));
    await expect(nav(page).locator("[aria-current]")).toHaveCount(1);
    await expect(nav(page).getByRole("link", { name, exact: true })).toHaveAttribute("aria-current", "page");
    for (const link of await nav(page).getByRole("link").all()) expect((await link.boundingBox())!.height).toBeGreaterThanOrEqual(48);
  }
}

test("the bottom navigation shows where you are, and leaves room for the focused tasks", async ({ page, makeSeller }) => {
  const seller = await makeSeller();
  const live = await seedProduct(seller, { name: "Polo Vivo", status: "published", sizes: { M: 3 } });
  const draft = await seedProduct(seller, { name: "Polo Borrador", status: "draft", sizes: { M: 3 } });
  await logIn(page, seller);
  await checkNavigation(page);
  await page.goto(`/app/products/${live.id}`);
  await expect(nav(page).getByRole("link", { name: "Garments" })).toHaveAttribute("aria-current", "true");
  for (const path of ["/app/new", `/app/products/${draft.id}/review`, `/app/products/${draft.id}/processing`]) {
    await page.goto(path);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await expect(nav(page), path).toHaveCount(0);
  }
});

test.describe("on a computer", () => {
  test.use({ viewport: { width: 1280, height: 800 }, isMobile: false, hasTouch: false });

  test("the side navigation shows where you are", async ({ page, makeSeller }) => {
    const seller = await makeSeller();
    await logIn(page, seller);
    await checkNavigation(page);
    await expect(page.getByRole("complementary").getByRole("link", { name: "Snap a garment" })).toHaveAttribute("href", "/app/new");
    await page.getByRole("complementary").getByRole("button", { name: "Log out" }).click();
    await page.waitForURL(/\/login$/);
  });

  test("garments are sold, refilled, hidden and deleted from the table", async ({ page, makeSeller }) => {
    const seller = await makeSeller();
    const name = `Camisa ${shortId()}`;
    const product = await seedProduct(seller, { name, status: "published", sizes: { S: 2, M: 1 } });
    await logIn(page, seller);
    await page.goto("/app/garments");
    const row = page.getByRole("row", { name: new RegExp(name) });
    const dialog = page.getByRole("dialog");

    // Selling takes two clicks: the garment, then the size.
    await row.getByRole("button", { name: `Sell ${name}` }).click();
    await expect(dialog.getByRole("heading", { name: "Which size did you sell?" })).toBeVisible();
    expect(await saleRows(seller)).toHaveLength(0);
    await dialog.getByRole("button", { name: "M 1 left" }).click();
    await expect(page.getByText(`Sold 1, size M: ${name}`)).toBeVisible();
    await expect(row.getByText("M 0", { exact: true })).toBeVisible();
    await expect.poll(() => quantity(product.id)).toBe(0);
    await button(page, "Undo").click();
    await expect(row.getByText("M 1", { exact: true })).toBeVisible();
    await expect.poll(async () => [await quantity(product.id), (await saleRows(seller)).length]).toEqual([1, 0]);

    await row.getByRole("button", { name: `Add ${name}` }).click();
    await dialog.getByRole("radio", { name: "S", exact: true }).check({ force: true });
    await page.getByLabel("How many came in?").fill("3");
    await dialog.getByRole("button", { name: "Add", exact: true }).click();
    await expect.poll(() => quantity(product.id, "S")).toBe(5);

    await row.getByRole("button", { name: `Hide ${name}` }).click();
    await expect(page.getByText(`Hidden: ${name}`)).toBeVisible();
    await expect(row.getByText("Hidden", { exact: true })).toBeVisible();
    expect((await productRows(seller.storeId!, name))[0].status).toBe("hidden");
    await row.getByRole("button", { name: `Show ${name}` }).click();
    await expect(row.getByText("In my store", { exact: true })).toBeVisible();

    await row.getByRole("button", { name: `Delete ${name}` }).click();
    await dialog.getByRole("button", { name: "Keep it" }).click();
    expect(await productRows(seller.storeId!, name)).toHaveLength(1);
    await row.getByRole("button", { name: `Delete ${name}` }).click();
    await dialog.getByRole("button", { name: "Delete", exact: true }).click();
    await expect(page.getByText("Your rack is empty")).toBeVisible();
    await expect(page.getByRole("heading", { level: 1 })).toBeFocused();
    expect(await productRows(seller.storeId!, name)).toHaveLength(0);
  });
});
