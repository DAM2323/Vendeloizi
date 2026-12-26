import type { Page } from "@playwright/test";
import {
  admin,
  BUCKET,
  expect,
  fillAndPublish,
  garmentJpeg,
  logIn,
  pickPhoto,
  seedProduct,
  shortId,
  test,
  waitForProcessing,
  type Seller,
} from "./support";

const viewJobs = async (productId: string) => {
  const { data, error } = await admin().from("ai_jobs").select("id, status").eq("product_id", productId).eq("step", "model_view");
  if (error) throw error;
  return data;
};

/** A garment with finished previews, without going through the AI. */
async function seedWithViews(seller: Seller, name: string, views: Record<string, "on_model" | "model_view">, visible = true) {
  const db = admin();
  const { id } = await seedProduct(seller, { name, status: "published", sizes: { M: 2 }, photo: true });
  for (const [modelId, kind] of Object.entries(views)) {
    const path = `${seller.storeId}/${id}/${kind}-${modelId}.jpg`;
    const { error: uploadError } = await db.storage
      .from(BUCKET)
      .upload(path, await garmentJpeg(modelId === "menswear" ? "#1d4ed8" : "#b91c1c"), { contentType: "image/jpeg" });
    if (uploadError) throw uploadError;
    const { error } = await db.from("product_images").insert({
      product_id: id,
      kind,
      model_id: modelId,
      storage_path: path,
      mime_type: "image/jpeg",
      width: 900,
      height: 1200,
    });
    if (error) throw error;
  }
  const { error } = await db.from("products").update({ show_on_model: visible }).eq("id", id);
  if (error) throw error;
  return id;
}
const card = (page: Page, name: string) => page.getByRole("article").filter({ has: page.getByRole("heading", { name, exact: true }) });

test("the seller asks for a second preview once, leaves while it is made, and it is there", async ({ page, makeSeller }) => {
  const seller = await makeSeller();
  await logIn(page, seller);
  await page.goto("/app/new");
  await pickPhoto(page, { buffer: await garmentJpeg() });
  const productId = await waitForProcessing(page);
  await page.getByRole("link", { name: "Check and publish", exact: true }).click();
  await page.waitForURL(/\/review$/);
  await fillAndPublish(page, { name: `Polo ${shortId()}`, price: "25", size: "M", pieces: "2" });

  const section = page.getByRole("region", { name: "Models", exact: true });
  await expect(section.getByText(/^Uses 1 AI preview\. \d+ left today\.$/)).toBeVisible();
  const make = section.getByRole("button", { name: "Make preview Luis, man with short hair. Uses 1", exact: true });
  await expect(section.getByRole("button")).toHaveCount(1);
  // Two taps before the screen can change.
  await make.evaluate((button: HTMLElement) => {
    button.click();
    button.click();
  });
  await expect(section.getByText("Making it...")).toBeVisible();
  await expect.poll(async () => (await viewJobs(productId)).length).toBe(1);

  await page.goto("/app/garments");
  await page.goto(`/app/products/${productId}`);
  const preview = section.getByRole("img", { name: /on a model: Luis, man with short hair$/ });
  await expect(preview).toBeVisible({ timeout: 30_000 });
  await expect(section.getByText("Mock preview, not real AI")).toHaveCount(2);
  await expect(section.getByRole("button")).toHaveCount(0);
  await page.reload();
  await expect(preview).toBeVisible();
  expect(await viewJobs(productId)).toEqual([expect.objectContaining({ status: "succeeded" })]);

  // Customers see it only after the seller says so.
  await expect(section.getByText("Your customers don't see these previews yet.")).toBeVisible();
  await section.getByText("Show AI previews in my catalog").click();
  await page.getByRole("button", { name: "Save changes", exact: true }).click();
  await expect(page.getByText("Changes saved.")).toBeVisible();
  await page.goto(`/s/${seller.slug}`);
  await expect(page.getByRole("radiogroup", { name: "See it on someone like you" }).getByRole("radio")).toHaveCount(3);
});

test("the customer chooses a model with the keyboard, and the choice stays after reloading", async ({ page, makeSeller }) => {
  const problems: string[] = [];
  page.on("console", (message) => message.type() === "error" && problems.push(message.text()));
  page.on("pageerror", (error) => problems.push(String(error)));
  const seller = await makeSeller();
  await seedWithViews(seller, "Polo Doble", { womenswear: "on_model", menswear: "model_view" });
  await seedWithViews(seller, "Polo Simple", { womenswear: "on_model" });
  await page.goto(`/s/${seller.slug}`);

  const group = page.getByRole("radiogroup", { name: "See it on someone like you" });
  const both = card(page, "Polo Doble");
  const single = card(page, "Polo Simple");
  await expect(group.getByRole("radio", { name: "Any model", exact: true })).toBeChecked();
  await expect(both.getByRole("img", { name: "AI-generated preview of Polo Doble on a model: Ana, woman with brown hair" })).toBeVisible();
  await expect(single.getByRole("img", { name: "AI-generated preview of Polo Simple on a model: Ana, woman with brown hair" })).toBeVisible();

  await group.getByRole("radio", { name: "Any model", exact: true }).focus();
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("ArrowRight");
  const check = async () => {
    await expect(group.getByRole("radio", { name: "Luis , man with short hair", exact: true })).toBeChecked();
    await expect(both.getByRole("img")).toHaveCount(2);
    await expect(both.getByRole("img", { name: "AI-generated preview of Polo Doble on a model: Luis, man with short hair" })).toBeVisible();
    await expect(both.getByRole("img", { name: "Real photo of Polo Doble" })).toBeVisible();
    await expect(both.getByText("AI preview", { exact: true })).toBeVisible();
    await expect(single.getByRole("img")).toHaveCount(1);
    await expect(single.getByRole("img", { name: "Real photo of Polo Simple" })).toBeVisible();
    await expect(
      page.getByRole("status").filter({ hasText: "1 of 2 garments is shown on this model. The rest show the real photo." }),
    ).toBeVisible();
  };
  await check();
  // The server already knows the choice: the first HTML has it, so nothing flickers.
  const html = await (await page.request.get(`/s/${seller.slug}`)).text();
  expect(html).toContain("Polo Doble on a model: Luis, man with short hair");
  expect(html).not.toContain("Polo Doble on a model: Ana, woman with brown hair");
  await page.reload();
  await check();

  await group.getByRole("radio", { name: "Any model", exact: true }).check();
  await page.reload();
  await expect(single.getByRole("img", { name: /on a model: Ana, woman with brown hair$/ })).toBeVisible();
  expect(problems).toEqual([]);
});

test("without permission from the seller, or with one model only, the store has nothing new", async ({ page, makeSeller }) => {
  const seller = await makeSeller();
  await seedWithViews(seller, "Polo Privado", { womenswear: "on_model", menswear: "model_view" }, false);
  await seedWithViews(seller, "Polo Simple", { womenswear: "on_model" });
  await page.context().addCookies([{ name: "model", value: "menswear", url: new URL(test.info().project.use.baseURL!).origin }]);
  await page.goto(`/s/${seller.slug}`);
  await expect(card(page, "Polo Privado").getByRole("img")).toHaveCount(1);
  await expect(card(page, "Polo Privado").getByRole("img", { name: "Real photo of Polo Privado" })).toBeVisible();
  // A choice made in another store does not hide the only preview of this one.
  await expect(card(page, "Polo Simple").getByRole("img", { name: /on a model: Ana, woman with brown hair$/ })).toBeVisible();
  await expect(page.getByText("See it on someone like you")).toHaveCount(0);
});

test("a main preview that failed for good can be asked for again, and online sales cannot be undone", async ({ page, makeSeller }) => {
  const seller = await makeSeller();
  const { id } = await seedProduct(seller, { name: "Polo Fallido", status: "published", sizes: { M: 2 }, photo: true });
  const db = admin();
  const { error } = await db.from("ai_jobs").insert({
    product_id: id,
    step: "on_model",
    status: "failed",
    error_code: "AI_LIMIT_REACHED",
    input: { modelId: "womenswear" },
  });
  if (error) throw error;
  const sales = await db.from("sales").insert([
    { id: crypto.randomUUID(), store_id: seller.storeId, name: "En persona", size: "M", price: 10, channel: "manual" },
    { id: crypto.randomUUID(), store_id: seller.storeId, name: "Por internet", size: "M", price: 10, channel: "online" },
  ]);
  if (sales.error) throw sales.error;
  await logIn(page, seller);
  await page.goto(`/app/products/${id}`);
  const section = page.getByRole("region", { name: "Models", exact: true });
  await section.getByRole("button", { name: "Make preview Ana, woman with brown hair. Uses 1", exact: true }).click();
  await expect(section.getByRole("img", { name: /on a model: Ana, woman with brown hair$/ })).toBeVisible({ timeout: 30_000 });
  expect(await viewJobs(id)).toHaveLength(1);

  await page.goto("/app/sales");
  await expect(page.getByText("Por internet")).toBeVisible();
  await expect(page.getByRole("button", { name: /^Undo/ })).toHaveCount(1);
});
