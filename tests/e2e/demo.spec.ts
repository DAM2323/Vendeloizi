import { randomUUID } from "node:crypto";
import type { Page } from "@playwright/test";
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

const card = (page: Page, name: string) => page.getByRole("article").filter({ hasText: name });
const tryDemo = (page: Page) => page.getByRole("button", { name: "Try the demo", exact: true });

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
  await expect(page.getByRole("button", { name: /Make preview/ })).toHaveCount(0);
  await expect(page.getByRole("region", { name: "Models", exact: true })).toHaveCount(0);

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

test.describe("the online test payment", () => {
  const stockOf = async (productId: string) => {
    const { data, error } = await admin().from("product_variants").select("quantity").eq("product_id", productId).eq("size", "M").single();
    if (error) throw error;
    return data.quantity;
  };
  const salesOf = async (storeId: string) => {
    const { data, error } = await admin().from("sales").select("name, size, channel").eq("store_id", storeId);
    if (error) throw error;
    return data;
  };
  const ordersOf = async (storeId: string) => {
    const { data, error } = await admin().from("orders").select("id, status").eq("store_id", storeId).order("created_at");
    if (error) throw error;
    return data;
  };
  const pay = (page: Page, name: string) => card(page, name).getByRole("button", { name: `Pay online : ${name}`, exact: true });
  const ORDER = /\/order\/([0-9a-f-]{36})$/;

  test("a customer pays, writes to the store, and the seller sees one online sale", async ({ page, makeSeller }) => {
    const problems: string[] = [];
    page.on("console", (message) => message.type() === "error" && problems.push(message.text()));
    page.on("pageerror", (error) => problems.push(String(error)));
    const owner = await makeSeller({ slug: demoSlug() });
    const { id } = await seedProduct(owner, { name: "Polo Pagado", status: "published", sizes: { M: 2, L: 0 }, photo: true });
    await page.goto(`/s/${demoSlug()}`);
    await expect(card(page, "Polo Pagado").getByText("Test payment. No real money moves.")).toBeVisible();
    await expect(card(page, "Polo Pagado").getByRole("link", { name: "Order on WhatsApp : Polo Pagado" })).toBeVisible();
    // Two taps before the screen can change make one order.
    await pay(page, "Polo Pagado").evaluate((button: HTMLElement) => {
      button.click();
      button.click();
    });
    await page.waitForURL(ORDER);
    const orderId = ORDER.exec(page.url())![1];
    await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", /noindex/);
    await expect(page.getByRole("heading", { name: "It is yours for now" })).toBeVisible();
    await expect(page.getByRole("img", { name: "Real photo of Polo Pagado" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Simulation" })).toBeVisible();
    expect(await stockOf(id)).toBe(2);

    await page.getByRole("button", { name: "Approve the payment", exact: true }).click();
    const paid = page.getByRole("heading", { name: "Paid!", exact: true });
    await expect(paid).toBeFocused();
    await expect(page.getByText("Test payment. No real money moves.")).toBeVisible();
    const link = await page.getByRole("link", { name: "Write on WhatsApp", exact: true }).getAttribute("href");
    expect(link).toMatch(/^https:\/\/wa\.me\/51987654321\?text=/);
    expect(new URL(link!).searchParams.get("text")).toBe(
      `Hi ${owner.storeName}! I paid for test order ${orderId.slice(0, 8).toUpperCase()}: "Polo Pagado", size M, S/ 19.99. How do we arrange the delivery?`,
    );

    // Opening it again never sells again.
    for (let visit = 0; visit < 2; visit++) {
      await page.reload();
      await expect(paid).toBeVisible();
    }
    expect(await ordersOf(owner.storeId!)).toEqual([{ id: orderId, status: "paid" }]);
    expect(await salesOf(owner.storeId!)).toEqual([{ name: "Polo Pagado", size: "M", channel: "online" }]);
    expect(await stockOf(id)).toBe(1);

    await logIn(page, owner);
    const main = page.getByRole("main");
    await expect(main.getByText("Online", { exact: true })).toBeVisible();
    await page.goto("/app/sales");
    await expect(main.getByRole("row", { name: /Polo Pagado/ }).getByText("Online", { exact: true })).toBeVisible();
    await expect(main.getByRole("button", { name: /^Undo/ })).toHaveCount(0);
    expect(problems).toEqual([]);
  });

  test("the last unit is held for one customer, and a declined payment frees it", async ({ page, browser, makeSeller }) => {
    const owner = await makeSeller({ slug: demoSlug() });
    const { id } = await seedProduct(owner, { name: "Polo Unico", status: "published", sizes: { M: 1 } });
    const store = `/s/${demoSlug()}`;
    const { baseURL, viewport, locale } = test.info().project.use;
    const other = await browser.newContext({ baseURL, viewport, locale });
    try {
      const rival = await other.newPage();
      await rival.goto(store);
      await logIn(page, owner);
      await page.goto(`/app/products/${id}`);
      const sold = page.getByRole("button", { name: "Sold one, size M", exact: true });
      await expect(sold).toBeVisible();

      const buyer = await other.newPage();
      await buyer.goto(store);
      await pay(buyer, "Polo Unico").click();
      await buyer.waitForURL(ORDER);

      // Another customer, whose page is older than the order.
      await pay(rival, "Polo Unico").click();
      await expect(rival.getByRole("alert").filter({ hasText: "Someone is paying for that unit right now." })).toBeVisible();
      await expect(card(rival, "Polo Unico").getByText("Sold out", { exact: true })).toBeVisible();
      await expect(rival).toHaveURL(new RegExp(`${store}$`));
      // The seller, in person.
      await sold.click();
      await expect(
        page.getByRole("status").filter({ hasText: "Someone is paying for that unit right now. Try again in a few minutes. The stock of size M did not change." }),
      ).toBeVisible();
      await expect(page.getByText("1 left").first()).toBeVisible();
      expect(await salesOf(owner.storeId!)).toEqual([]);

      await buyer.getByRole("button", { name: "Decline the payment", exact: true }).click();
      await expect(buyer.getByRole("heading", { name: "Payment declined" })).toBeVisible();
      await buyer.getByRole("link", { name: "Try again", exact: true }).click();
      await expect(buyer).toHaveURL(new RegExp(`${store}#g-${id}$`));
      await pay(buyer, "Polo Unico").click();
      await buyer.waitForURL(ORDER);
      expect((await ordersOf(owner.storeId!)).map((order) => order.status)).toEqual(["rejected", "pending"]);
      expect(await stockOf(id)).toBe(1);
    } finally {
      await other.close();
    }
  });

  test("a lost answer is asked again with the same order, and the page follows a payment made elsewhere", async ({ page, makeSeller }) => {
    const owner = await makeSeller({ slug: demoSlug() });
    await seedProduct(owner, { name: "Polo Perdido", status: "published", sizes: { M: 3 } });
    await page.goto(`/s/${demoSlug()}`);
    let calls = 0;
    await page.route(`**/s/${demoSlug()}`, async (route) => {
      if (route.request().method() !== "POST" || ++calls > 1) return route.continue();
      await route.fetch(); // The server did it, but the phone never hears.
      return route.abort();
    });
    await pay(page, "Polo Perdido").click();
    await expect(page.getByText("No connection. Check your signal and try again.")).toBeVisible();
    await pay(page, "Polo Perdido").click();
    await page.waitForURL(ORDER);
    const orders = await ordersOf(owner.storeId!);
    expect(orders).toHaveLength(1);

    const { error } = await admin().from("orders").update({ expires_at: new Date(Date.now() - 1000).toISOString() }).eq("id", orders[0].id);
    if (error) throw error;
    await expect(page.getByRole("heading", { name: "Time ran out" })).toBeVisible();
    let asked = 0;
    page.on("request", (request) => request.method() === "POST" && asked++);
    await page.waitForTimeout(6000); // More than the time between two questions.
    expect(asked).toBe(0);
  });

  test("only the demo store offers it, and an unknown order says so", async ({ page, makeSeller }) => {
    await makeSeller({ slug: demoSlug() });
    const seller = await makeSeller();
    await seedProduct(seller, { name: "Polo Normal", status: "published", sizes: { M: 2 } });
    await page.goto(`/s/${seller.slug}`);
    await expect(card(page, "Polo Normal").getByRole("link", { name: "Order on WhatsApp : Polo Normal" })).toBeVisible();
    await expect(page.getByRole("button", { name: /Pay online/ })).toHaveCount(0);
    await expect(page.getByText("Test payment")).toHaveCount(0);
    for (const path of [`/s/${seller.slug}/order/${randomUUID()}`, `/s/${demoSlug()}/order/${randomUUID()}`, `/s/${demoSlug()}/order/x`]) {
      expect((await page.goto(path))?.status()).toBe(404);
      await expect(page.getByRole("heading", { name: "We can't find this order" })).toBeVisible();
    }
  });

  test.describe("in Spanish", () => {
    test.use({ locale: "es-PE" });
    test("paying and being paid read in Spanish", async ({ page, makeSeller }) => {
      const owner = await makeSeller({ slug: demoSlug() });
      await seedProduct(owner, { name: "Polo Local", status: "published", sizes: { M: 2 } });
      await page.goto(`/s/${demoSlug()}`);
      await expect(page.getByText("Pago de prueba. No se mueve dinero real.")).toBeVisible();
      await page.getByRole("button", { name: "Pagar en línea : Polo Local", exact: true }).click();
      await page.waitForURL(ORDER);
      await expect(page).toHaveTitle(/Tu pedido/);
      await page.getByRole("button", { name: "Aprobar el pago", exact: true }).click();
      await expect(page.getByRole("heading", { name: "¡Pagado!" })).toBeVisible();
      const link = await page.getByRole("link", { name: "Escribir por WhatsApp", exact: true }).getAttribute("href");
      expect(new URL(link!).searchParams.get("text")).toMatch(/Ya pagué el pedido de prueba [0-9A-F]{8}: "Polo Local", talla M, S\/ 19\.99/);
      await page.context().addCookies([{ name: "lang", value: "en", url: new URL(page.url()).origin }]);
      await logIn(page, owner);
      await page.context().addCookies([{ name: "lang", value: "es", url: new URL(page.url()).origin }]);
      await page.reload();
      await expect(page.getByRole("main").getByText("En línea", { exact: true })).toBeVisible();
    });
  });
});
