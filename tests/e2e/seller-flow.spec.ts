import { expect, productRows, logIn, pickPhoto, seedProduct, shortId, test, admin, garmentJpeg, waitForProcessing, fillAndPublish, type Seller } from "./support";

const SIGNUP_PASSWORD = "Pw-signup-2468";

async function signUpViaUi(page: import("@playwright/test").Page, accounts: string[]): Promise<string> {
  const email = `e2e-${shortId()}@example.com`;
  accounts.push(email);
  await page.goto("/signup");
  await page.getByLabel("Email", { exact: true }).fill(email);
  await page.getByLabel("Password", { exact: true }).fill(SIGNUP_PASSWORD);
  await page.getByRole("button", { name: "Create account", exact: true }).click();
  await page.waitForURL(/\/onboarding$/);
  return email;
}

async function storeIdBySlug(slug: string): Promise<string> {
  const { data, error } = await admin().from("stores").select("id").eq("slug", slug).single();
  if (error) throw error;
  return data.id;
}

test("seller signs up, publishes a garment and a buyer orders it on WhatsApp", async ({ page, accounts }) => {
  await signUpViaUi(page, accounts);
  const storeName = `E2E Tienda ${shortId()}`;
  const slug = storeName.toLowerCase().replace(/[^a-z0-9]+/g, "-");
  await page.getByLabel("Store name", { exact: true }).fill(storeName);
  await page.getByLabel("WhatsApp number", { exact: true }).fill("+51 987 654 321");
  await page.getByRole("button", { name: "Create my store", exact: true }).click();
  await page.waitForURL(/\/app$/);

  await page.goto("/app/new");
  const productName = 'Polo "Básico" & Azul';
  const started = Date.now();
  await pickPhoto(page, { buffer: await garmentJpeg("#1d4ed8") });
  const productId = await waitForProcessing(page);
  // The seller does not wait for the AI: the publish path must stand on its own.
  await page.getByRole("link", { name: "Continue without waiting", exact: true }).click();
  await page.waitForURL(/\/review$/);
  await fillAndPublish(page, { name: productName, price: "19.99", size: "M", pieces: "3" });
  const elapsed = Date.now() - started;
  test.info().annotations.push({ type: "timing", description: `photo chosen to published: ${elapsed} ms, no AI wait` });
  console.log(`[e2e] photo chosen to published: ${elapsed} ms (publish did not wait for AI)`);
  expect(elapsed).toBeLessThan(60_000);

  const storeId = await storeIdBySlug(slug);
  const rows = await productRows(storeId);
  expect(rows).toHaveLength(1);
  expect(rows[0]).toMatchObject({ id: productId, name: productName, status: "published", price: 19.99 });

  await page.goto(`/s/${slug}`);
  await expect(page.getByRole("heading", { name: productName, exact: true })).toBeVisible();
  const order = page.getByRole("link", { name: /Order on WhatsApp/ });
  await expect(order).toBeVisible();
  const url = new URL((await order.getAttribute("href")) ?? "");
  expect(url.hostname).toBe("wa.me");
  expect(url.pathname).toBe("/51987654321");
  const text = url.searchParams.get("text") ?? "";
  expect(text).toContain(`"${productName}"`);
  expect(text).toContain("size M");
  expect(text).toContain("S/ 19.99");
});

test("the whatsapp order link carries the chosen size", async ({ page, makeSeller }) => {
  const seller: Seller = await makeSeller();
  await seedProduct(seller, { name: "Blusa Crema", status: "published", sizes: { S: 2, M: 2 } });
  await page.goto(`/s/${seller.slug}`);
  await expect(page.getByRole("heading", { name: "Blusa Crema" })).toBeVisible();
  await page.getByRole("radio", { name: "M", exact: true }).check();
  const href = await page.getByRole("link", { name: /Order on WhatsApp/ }).getAttribute("href");
  expect(new URL(href ?? "").searchParams.get("text")).toContain("size M");
});

test("a taken store link is refused", async ({ page, makeSeller, accounts }) => {
  const taken = await makeSeller();
  await signUpViaUi(page, accounts);
  await page.getByLabel("Store name", { exact: true }).fill(taken.storeName!);
  await page.getByLabel("WhatsApp number", { exact: true }).fill("+51 987 654 321");
  await page.getByRole("button", { name: "Create my store", exact: true }).click();
  await expect(page.getByText("That store link is taken. Try another one.")).toBeVisible();
});

test("an invalid WhatsApp number is refused with a message on the field", async ({ page, accounts }) => {
  await signUpViaUi(page, accounts);
  await page.getByLabel("Store name", { exact: true }).fill("Tienda Prueba");
  await page.getByLabel("WhatsApp number", { exact: true }).fill("4155552671");
  await page.getByRole("button", { name: "Create my store", exact: true }).click();
  await expect(page.getByText("Enter a valid WhatsApp number, for example +51 987 654 321.")).toBeVisible();
  await expect(page).toHaveURL(/\/onboarding$/);
});

test("a file that is not a picture is refused", async ({ page, makeSeller }) => {
  const seller = await makeSeller();
  await logIn(page, seller);
  await page.goto("/app/new");
  await pickPhoto(page, { buffer: Buffer.from("this is not a photo"), name: "notes.txt", mimeType: "text/plain" }, "gallery");
  await expect(page.getByText("We couldn't open that file. Use a JPEG, PNG or WebP photo.")).toBeVisible();
});

test("a photo that is too heavy is refused before upload", async ({ page, makeSeller }) => {
  const seller = await makeSeller();
  await logIn(page, seller);
  await page.goto("/app/new");
  const uploads: string[] = [];
  page.on("request", (request) => {
    if (request.url().endsWith("/api/products")) uploads.push(request.url());
  });
  await pickPhoto(page, { buffer: Buffer.alloc(26_000_000, 1), name: "huge.jpg" }, "gallery");
  await expect(page.getByText("That photo is too heavy. Try another one.")).toBeVisible();
  expect(uploads).toHaveLength(0);
});

test("a lost connection on upload is retried without a duplicate garment", async ({ page, makeSeller }) => {
  const seller = await makeSeller();
  await logIn(page, seller);
  await page.goto("/app/new");
  let attempts = 0;
  await page.route("**/api/products", (route) => {
    attempts += 1;
    return attempts === 1 ? route.abort() : route.continue();
  });
  await pickPhoto(page, { buffer: await garmentJpeg() });
  await expect(page.getByText("No connection. Check your signal and try again.")).toBeVisible();
  await page.getByRole("button", { name: "Upload again", exact: true }).click();
  const productId = await waitForProcessing(page);
  expect(attempts).toBe(2);
  const rows = await productRows(seller.storeId!);
  expect(rows).toHaveLength(1);
  expect(rows[0].id).toBe(productId);
});

test("reloading while the AI works resumes without a second preview job", async ({ page, makeSeller }) => {
  const seller = await makeSeller();
  await logIn(page, seller);
  await page.goto("/app/new");
  await pickPhoto(page, { buffer: await garmentJpeg() });
  const productId = await waitForProcessing(page);
  const db = admin();
  const { data: atReload } = await db.from("ai_jobs").select("step, status").eq("product_id", productId).eq("step", "on_model");
  console.log(`[e2e] on_model status at reload: ${atReload?.[0]?.status ?? "none"}`);
  await page.reload();
  await waitForProcessing(page);
  await expect(page.getByRole("link", { name: "Check and publish", exact: true })).toBeVisible({ timeout: 30_000 });
  const { data: jobs, error } = await db.from("ai_jobs").select("step, status, attempt").eq("product_id", productId);
  if (error) throw error;
  expect(jobs?.filter((job) => job.step === "on_model")).toHaveLength(1);
  expect(jobs?.every((job) => job.attempt === 1)).toBe(true);
  expect(jobs?.find((job) => job.step === "on_model")?.status).toBe("succeeded");
});

test("mock results are labelled as mock on the review screen", async ({ page, makeSeller }) => {
  const seller = await makeSeller();
  await logIn(page, seller);
  await page.goto("/app/new");
  await pickPhoto(page, { buffer: await garmentJpeg() });
  await waitForProcessing(page);
  await expect(page.getByText("Done. Mock result, not real AI").first()).toBeVisible({ timeout: 30_000 });
  await page.getByRole("link", { name: "Check and publish", exact: true }).click();
  await page.waitForURL(/\/review$/);
  await expect(page.getByText("Mock preview, not real AI").first()).toBeVisible();
  await expect(page.getByText("Mock suggestions, not real AI")).toBeVisible();
});

test("skipping the model preview marks it as skipped and never calls a provider", async ({ page, makeSeller }) => {
  const seller = await makeSeller();
  await logIn(page, seller);
  await page.goto("/app/new");
  await page.getByLabel("No model preview", { exact: true }).check();
  await pickPhoto(page, { buffer: await garmentJpeg() });
  const productId = await waitForProcessing(page);
  await expect(page.getByText("Skipped").first()).toBeVisible();
  const { data, error } = await admin()
    .from("ai_jobs")
    .select("step, status, error_code, is_mock, provider")
    .eq("product_id", productId)
    .eq("step", "on_model");
  if (error) throw error;
  expect(data).toEqual([
    { step: "on_model", status: "failed", error_code: "AI_NOT_CONFIGURED", is_mock: false, provider: null },
  ]);
});

const soldOneM = (page: import("@playwright/test").Page) => page.getByRole("button", { name: "Sold one, size M", exact: true });

test("sold one, undo, and out of stock", async ({ page, makeSeller }) => {
  const seller = await makeSeller();
  const name = `Polo Vendido ${shortId()}`;
  const product = await seedProduct(seller, { name, status: "published", sizes: { M: 1 } });
  await logIn(page, seller);
  // The size and the number on the tab are part of its name.
  await page.goto("/app/garments");
  await expect(page.getByRole("button", { name: `Sell one ${name}, size M 1 in stock`, exact: true })).toBeVisible();
  await page.goto(`/app/products/${product.id}`);
  await soldOneM(page).click();
  await expect(page.getByText("Sold out").first()).toBeVisible();
  await expect(page.getByText(`Sold 1, size M: ${name}`)).toBeVisible();
  await page.getByRole("button", { name: "Undo", exact: true }).click();
  await expect(page.getByText("1 left")).toBeVisible();
  await soldOneM(page).click();
  await expect(page.getByText("Sold out").first()).toBeVisible();
  const sold = soldOneM(page);
  await expect(sold).toHaveAttribute("aria-disabled", "true");
  await expect(page.getByText("None", { exact: true })).toBeVisible();
  // The screen updates at once and the sale is sent to the server from a queue, so wait for the write.
  await expect
    .poll(async () => (await admin().from("product_variants").select("quantity").eq("product_id", product.id).single()).data?.quantity)
    .toBe(0);
});

test("hiding a garment removes it from the store and its photo stops being served", async ({ page, request, makeSeller }) => {
  const seller = await makeSeller();
  const name = `Camisa Oculta ${shortId()}`;
  const product = await seedProduct(seller, { name, status: "published", sizes: { M: 2 }, photo: true });
  await page.goto(`/s/${seller.slug}`);
  await expect(page.getByRole("heading", { name, exact: true })).toBeVisible();
  const photo = `/api/images/${product.imageId}?w=480`;
  expect((await request.get(photo)).status()).toBe(200);

  await logIn(page, seller);
  await page.goto(`/app/products/${product.id}`);
  await page.getByRole("button", { name: "Hide from my store", exact: true }).click();
  await expect(page.getByText("Hidden.")).toBeVisible();

  await page.goto(`/s/${seller.slug}`);
  await expect(page.getByRole("heading", { name })).toHaveCount(0);
  expect((await request.get(`/api/images/${product.imageId}?w=480&cb=${Date.now()}`)).status()).toBe(404);
  expect((await request.get(`/api/images/${product.imageId}?w=480`)).status()).toBe(404);
});

test("delete asks first, then removes the garment", async ({ page, makeSeller }) => {
  const seller = await makeSeller();
  const name = `Falda Borrar ${shortId()}`;
  const product = await seedProduct(seller, { name, status: "published", sizes: { M: 1 } });
  await logIn(page, seller);
  await page.goto(`/app/products/${product.id}`);
  await page.getByRole("button", { name: "Delete garment", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Delete this garment?" })).toBeVisible();
  await page.getByRole("button", { name: "Keep it", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Delete this garment?" })).toHaveCount(0);
  expect(await productRows(seller.storeId!, name)).toHaveLength(1);

  await page.getByRole("button", { name: "Delete garment", exact: true }).click();
  await page.getByRole("button", { name: "Delete", exact: true }).click();
  await page.waitForURL(/\/app\/garments$/);
  expect(await productRows(seller.storeId!, name)).toHaveLength(0);
});

test("delete draft asks first, then removes the draft", async ({ page, makeSeller }) => {
  const seller = await makeSeller();
  const name = `Borrador ${shortId()}`;
  const product = await seedProduct(seller, { name, status: "draft", sizes: { M: 1 }, photo: true });
  await logIn(page, seller);
  await page.goto(`/app/products/${product.id}`);
  await page.waitForURL(/\/review$/);
  const ask = page.getByRole("button", { name: "Delete draft", exact: true });
  const dialog = page.getByRole("dialog", { name: "Delete this draft?" });
  await ask.click();
  await expect(dialog).toBeVisible();
  await page.getByRole("button", { name: "Keep it", exact: true }).click();
  await expect(dialog).toHaveCount(0);
  expect(await productRows(seller.storeId!, name)).toHaveLength(1);

  await ask.click();
  await page.getByRole("button", { name: "Delete", exact: true }).dblclick();
  await page.waitForURL(/\/app\/garments$/);
  await expect(page.getByText("Your rack is empty")).toBeVisible();
  expect(await productRows(seller.storeId!, name)).toHaveLength(0);
});

test("delete draft explains a lost connection", async ({ page, makeSeller }) => {
  const seller = await makeSeller();
  const name = `Borrador ${shortId()}`;
  const product = await seedProduct(seller, { name, status: "draft", sizes: { M: 1 } });
  await logIn(page, seller);
  await page.goto(`/app/products/${product.id}/review`);
  const ask = page.getByRole("button", { name: "Delete draft", exact: true });
  const confirm = page.getByRole("button", { name: "Delete", exact: true });

  await page.route("**/review", (route) => (route.request().method() === "POST" ? route.abort() : route.continue()));
  await ask.click();
  await confirm.click();
  await expect(page.getByText("No connection. Check your signal and try again.")).toBeVisible();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  expect(await productRows(seller.storeId!, name)).toHaveLength(1);
});

test("an action after the session ends goes to the login", async ({ page, makeSeller }) => {
  const seller = await makeSeller();
  const name = `Borrador ${shortId()}`;
  const product = await seedProduct(seller, { name, status: "draft", sizes: { M: 1 } });
  await logIn(page, seller);
  await page.goto(`/app/products/${product.id}/review`);
  await page.getByRole("button", { name: "Delete draft", exact: true }).click();
  await page.context().clearCookies();
  await page.getByRole("button", { name: "Delete", exact: true }).click();
  await page.waitForURL(/\/login$/);
  expect(await productRows(seller.storeId!, name)).toHaveLength(1);
});

test("another seller cannot open or read a garment", async ({ page, makeSeller }) => {
  const owner = await makeSeller();
  const other = await makeSeller();
  const name = `Chaqueta Ajena ${shortId()}`;
  // Published photos are public by design, so the owner's garment stays a draft here.
  const product = await seedProduct(owner, { name, status: "draft", sizes: { M: 1 }, photo: true });
  await logIn(page, other);
  await page.goto(`/app/products/${product.id}`);
  await expect(page.getByText("This garment is gone")).toBeVisible();
  await expect(page.getByText(name)).toHaveCount(0);
  expect((await page.request.get(`/api/images/${product.imageId}`)).status()).toBe(404);
});

test("an unknown store link shows a not-found screen", async ({ page }) => {
  await page.goto(`/s/no-such-store-${shortId()}`);
  await expect(page.getByText("No store here")).toBeVisible();
});

test("an empty store says so", async ({ page, makeSeller }) => {
  const seller = await makeSeller();
  await page.goto(`/s/${seller.slug}`);
  await expect(page.getByText("Nothing on the rack yet")).toBeVisible();
});
