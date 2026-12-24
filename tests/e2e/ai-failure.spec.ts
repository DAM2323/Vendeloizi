import { admin, expect, fillAndPublish, garmentJpeg, logIn, pickPhoto, productRows, shortId, test, waitForProcessing } from "./support";

// Runs against the second server, where every AI step is forced to fail.
test("all three AI steps failing still publishes with the real photo", async ({ page, request, makeSeller }) => {
  const seller = await makeSeller();
  await logIn(page, seller);
  await page.goto("/app/new");
  await pickPhoto(page, { buffer: await garmentJpeg("#b45309") });
  const productId = await waitForProcessing(page);

  await expect(page.getByRole("link", { name: "Check and publish", exact: true })).toBeVisible({ timeout: 30_000 });
  await expect(page.getByText("Ready with your photo")).toBeVisible();
  await page.getByRole("link", { name: "Check and publish", exact: true }).click();
  await page.waitForURL(/\/review$/);
  await expect(page.getByText("AI preview skipped").first().or(page.getByText("No AI preview").first())).toBeVisible();

  const name = `Camisa Sin IA ${shortId()}`;
  await fillAndPublish(page, { name, price: "45", size: "L", pieces: "2" });

  const { data: jobs, error } = await admin()
    .from("ai_jobs")
    .select("step, status, error_code")
    .eq("product_id", productId);
  if (error) throw error;
  expect(jobs).toHaveLength(3);
  for (const job of jobs ?? []) {
    expect(job.status).toBe("failed");
    expect(job.error_code).toBe("AI_PROVIDER_FAILED");
  }

  const { data: images } = await admin().from("product_images").select("id, kind, is_mock").eq("product_id", productId);
  expect(images).toEqual([expect.objectContaining({ kind: "original", is_mock: false })]);
  const [row] = await productRows(seller.storeId!, name);
  expect(row.status).toBe("published");

  const photo = await request.get(`/api/images/${images![0].id}`);
  expect(photo.status()).toBe(200);
  expect(photo.headers()["content-type"]).toBe("image/jpeg");
});
