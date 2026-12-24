import { randomUUID } from "node:crypto";
import {
  admin,
  demoSlug,
  expect,
  fillAndPublish,
  garmentJpeg,
  logIn,
  pickPhoto,
  productRows,
  purgeStoreOwner,
  seedProduct,
  shortId,
  test,
  waitForProcessing,
} from "./support";

// The only file that uses the demo store: tests of one file never run at the same time.
test.beforeEach(() => purgeStoreOwner(demoSlug()));

const tryDemo = (page: import("@playwright/test").Page) => page.getByRole("button", { name: "Try the demo", exact: true });

test("without a demo store, the home page says the demo is not available", async ({ page }) => {
  await page.goto("/");
  await tryDemo(page).click();
  await expect(page.getByText("The demo isn't available right now. You can create a free account.")).toBeVisible();
  await expect(page).toHaveURL(/\/$/);
  await expect(tryDemo(page)).toBeVisible();
});

test("one tap opens the demo, where a visitor can publish but not change what is shared", async ({ page, makeSeller }) => {
  const owner = await makeSeller({ slug: demoSlug() });
  await page.goto("/");
  await tryDemo(page).click();
  await page.waitForURL(/\/app$/);
  await expect(page.getByText("Shared demo. Other visitors see what you publish.")).toBeVisible();

  await page.goto("/app/new");
  await pickPhoto(page, { buffer: await garmentJpeg() });
  const productId = await waitForProcessing(page);
  await page.getByRole("link", { name: "Continue without waiting", exact: true }).click();
  await page.waitForURL(/\/review$/);
  await expect(page.getByRole("button", { name: "Delete draft", exact: true })).toBeVisible();
  const name = `Polo Demo ${shortId()}`;
  await fillAndPublish(page, { name, price: "25", size: "M", pieces: "2" });
  expect(await productRows(owner.storeId!, name)).toEqual([expect.objectContaining({ id: productId, status: "published" })]);

  await expect(page.getByRole("button", { name: "Sold one, size M", exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Delete garment" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Hide from my store" })).toHaveCount(0);
  await expect(page.getByLabel("Name", { exact: true })).toHaveCount(0);
  await expect(page.getByRole("switch")).toHaveCount(0);

  await page.goto("/app/settings");
  await expect(page.getByText("Its name and WhatsApp number stay as they are.")).toBeVisible();
  await expect(page.getByLabel("Store name", { exact: true })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Save changes" })).toHaveCount(0);

  await page.goto("/app");
  await page.getByRole("button", { name: "Create my own store", exact: true }).click();
  await page.waitForURL(/\/signup$/);
  await expect(page.getByRole("button", { name: "Create account", exact: true })).toBeVisible();
  await page.goto("/app");
  await expect(page).toHaveURL(/\/login$/);
});

test("the owner of the demo store, with the password, keeps every action", async ({ page, makeSeller }) => {
  const owner = await makeSeller({ slug: demoSlug() });
  const product = await seedProduct(owner, { name: `Polo ${shortId()}`, status: "published", sizes: { M: 1 } });
  await logIn(page, owner);
  await expect(page.getByText("Shared demo.")).toHaveCount(0);
  await page.goto(`/app/products/${product.id}`);
  await expect(page.getByRole("button", { name: "Delete garment", exact: true })).toBeVisible();
  await page.goto("/app/settings");
  await expect(page.getByLabel("Store name", { exact: true })).toBeVisible();
});

test.describe("the demo on a computer", () => {
  test.use({ viewport: { width: 1280, height: 800 }, isMobile: false, hasTouch: false });

  test("the panel does not offer what the demo blocks", async ({ page, makeSeller }) => {
    const owner = await makeSeller({ slug: demoSlug() });
    await seedProduct(owner, { name: "Polo Compartido", status: "published", sizes: { M: 5 } });
    const { error } = await admin()
      .from("sales")
      .insert({ id: randomUUID(), store_id: owner.storeId, name: "Venta Antigua", size: "M", price: 30, sold_at: new Date(Date.now() - 11 * 60_000).toISOString() });
    if (error) throw error;
    await page.goto("/");
    await tryDemo(page).click();
    await page.waitForURL(/\/app$/);
    const main = page.getByRole("main");
    await expect(main.getByText("Shared demo. Other visitors see what you publish.")).toBeVisible();
    await expect(main.getByRole("link", { name: "Edit" })).toHaveCount(0);

    await page.goto("/app/garments");
    const row = page.getByRole("row", { name: /Polo Compartido/ });
    await expect(row.getByRole("button")).toHaveText(["Sell Polo Compartido", "Add Polo Compartido"]);
    await expect(row.getByRole("link", { name: "Edit" })).toHaveCount(0);
    await row.getByRole("button", { name: "Sell Polo Compartido" }).click();
    await page.getByRole("dialog").getByRole("button", { name: "M 5 left" }).click();
    await expect(row.getByText("M 4", { exact: true })).toBeVisible();
    await expect.poll(async () => (await admin().from("sales").select("id").eq("store_id", owner.storeId!)).data?.length).toBe(2);

    // Only what was just sold can be taken back.
    await page.goto("/app/sales?period=30d");
    await expect(main.getByText("You can undo a sale for 10 minutes after you mark it.")).toBeVisible();
    await expect(main.getByText("Venta Antigua")).toBeVisible();
    await expect(main.getByRole("button", { name: /^Undo/ })).toHaveCount(1);
    await main.getByRole("button", { name: /^Undo Polo Compartido, M/ }).click();
    await page.getByRole("button", { name: "Undo sale", exact: true }).click();
    await expect(page.getByText("Sale undone. That size now has 5 in stock.")).toBeVisible();
    await expect(main.getByRole("button", { name: /^Undo/ })).toHaveCount(0);
  });
});
