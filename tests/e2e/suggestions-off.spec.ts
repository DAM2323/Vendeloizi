import { admin, expect, fillAndPublish, garmentJpeg, logIn, pickPhoto, productRows, shortId, test, waitForProcessing } from "./support";

// Runs against the third server, set up like production: name suggestions are switched off.
const PROMISES = /suggest|sugerir|sugerencia|Name, category and color/i;

for (const [locale, start, demo] of [
  ["en-US", "Start free", "Try the demo"],
  ["es-PE", "Empieza gratis", "Probar la demo"],
]) {
  test.describe(locale, () => {
    test.use({ locale });

    test("the home page promises no suggestions and shows its two actions without scrolling", async ({ page }) => {
      await page.goto("/");
      const main = page.getByRole("main");
      for (const action of [main.getByRole("link", { name: start }), main.getByRole("button", { name: demo })]) {
        await expect(action).toBeInViewport({ ratio: 1 });
      }
      await expect(page.locator("body")).not.toContainText(PROMISES);
      const pictures = main.getByRole("img");
      await expect(pictures).toHaveCount(2);
      for (const picture of await pictures.all()) {
        await expect.poll(() => picture.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBe(864);
      }
    });
  });
}

test("no screen between the photo and the store mentions suggestions, not even for a moment", async ({ page, makeSeller }) => {
  const seller = await makeSeller();
  await logIn(page, seller);
  await page.goto("/app/new");
  // The next screens open without a page load, so this watcher sees every change until the garment is published.
  await page.evaluate((source) => {
    const seen: string[] = [];
    Object.assign(window, { seen });
    new MutationObserver(() => {
      const found = document.body.innerText.match(new RegExp(source, "i"));
      if (found) seen.push(found[0]);
    }).observe(document.body, { childList: true, subtree: true, characterData: true });
  }, PROMISES.source);
  await pickPhoto(page, { buffer: await garmentJpeg("#7c3aed") });
  const productId = await waitForProcessing(page);
  await expect(page.getByRole("main").getByRole("listitem")).toHaveCount(2);
  await expect(page.getByText("Ready to check")).toBeVisible({ timeout: 30_000 });
  await page.getByRole("link", { name: "Check and publish", exact: true }).click();
  await page.waitForURL(/\/review$/);
  await expect(page.getByText("Add the name, price and sizes.")).toBeVisible();
  const name = `Blusa Manual ${shortId()}`;
  await fillAndPublish(page, { name, price: "30", size: "S", pieces: "1" });
  expect(await page.evaluate(() => (window as unknown as { seen: string[] }).seen)).toEqual([]);
  expect(await productRows(seller.storeId!, name)).toEqual([expect.objectContaining({ id: productId, status: "published" })]);

  // The hidden step still ends, so the garment is not left waiting.
  const { data } = await admin().from("ai_jobs").select("status, error_code").eq("product_id", productId).eq("step", "suggest");
  expect(data).toEqual([{ status: "failed", error_code: "AI_NOT_CONFIGURED" }]);
});
