import type { Page } from "@playwright/test";
import { expect, garmentJpeg, logIn, pickPhoto, productRows, seedProduct, shortId, test, waitForProcessing } from "./support";

const PAPER = { light: "rgb(255, 255, 255)", dark: "rgb(14, 18, 34)" };
const background = (page: Page) => page.evaluate(() => getComputedStyle(document.body).backgroundColor);

test.describe("language of the browser", () => {
  // Read from the raw answer: the first HTML must already be right, before any script runs.
  for (const [header, lang, text] of [
    ["es-PE,es;q=0.9,en;q=0.8", "es", "Empieza gratis"],
    ["en-US,en;q=0.9", "en", "Start free"],
    ["fr-FR,fr;q=0.9", "en", "Start free"],
  ]) {
    test(`${header} gets the home page in ${lang}`, async ({ playwright, baseURL }) => {
      const api = await playwright.request.newContext({ baseURL, extraHTTPHeaders: { "accept-language": header } });
      const response = await api.get("/");
      const html = await response.text();
      expect(html).toContain(`<html lang="${lang}"`);
      expect(html).not.toMatch(/<html[^>]*data-theme/);
      expect(html).toContain(text);
      expect(response.headers()["cache-control"]).toMatch(/no-store|private/);
      await api.dispose();
    });
  }

  test("the same store answers each buyer in their language", async ({ playwright, baseURL, makeSeller }) => {
    const seller = await makeSeller();
    for (const [header, text] of [["es", "Todavía no hay prendas"], ["en", "Nothing on the rack yet"], ["es", "Todavía no hay prendas"]]) {
      const api = await playwright.request.newContext({ baseURL, extraHTTPHeaders: { "accept-language": header } });
      expect(await (await api.get(`/s/${seller.slug}`)).text()).toContain(text);
      await api.dispose();
    }
  });
});

test("the language can be changed by hand, keeps what was typed and is remembered", async ({ page }) => {
  await page.goto("/signup");
  await page.getByLabel("Email", { exact: true }).fill("rosa@");
  await page.getByLabel("Password", { exact: true }).fill("corta");
  await page.getByRole("button", { name: "Create account", exact: true }).click();
  await expect(page.getByText("Enter a valid email.")).toBeVisible();

  await page.getByRole("button", { name: "Ver en español" }).click();
  await expect(page.getByRole("button", { name: "Crear cuenta", exact: true })).toBeVisible();
  await expect(page.getByLabel("Correo", { exact: true })).toHaveValue("rosa@");
  await expect(page.getByLabel("Contraseña", { exact: true })).toHaveValue("corta");
  await expect(page.getByText("Escribe un correo válido.")).toBeVisible();
  await expect(page).toHaveTitle("Crea tu cuenta | Vendeloizi");
  await expect(page.locator("html")).toHaveAttribute("lang", "es");

  await page.reload();
  await expect(page.getByRole("button", { name: "Crear cuenta", exact: true })).toBeVisible();
  await expect(page.locator("html")).toHaveAttribute("lang", "es");
  await page.getByRole("link", { name: "Vendeloizi" }).click();
  await expect(page.getByRole("link", { name: "Empieza gratis" }).first()).toBeVisible();

  await page.getByRole("button", { name: "View in English" }).click();
  await expect(page.getByRole("link", { name: "Start free" }).first()).toBeVisible();
  await expect(page).toHaveTitle("Vendeloizi: snap it, list it, sell it");
});

test("the language changes without a connection and nothing typed is lost", async ({ page, context }) => {
  await page.goto("/login");
  await page.getByLabel("Email", { exact: true }).fill("rosa@example.com");
  await context.setOffline(true);
  await page.getByRole("button", { name: "Ver en español" }).click();
  await expect(page.getByLabel("Correo", { exact: true })).toHaveValue("rosa@example.com");
  await page.getByLabel("Contraseña", { exact: true }).fill("Pw-offline-1");
  await page.getByRole("button", { name: "Iniciar sesión", exact: true }).click();
  await expect(page.getByText("Sin conexión. Revisa tu señal y vuelve a intentarlo.")).toBeVisible();
  await expect(page.getByLabel("Correo", { exact: true })).toHaveValue("rosa@example.com");
});

test.describe("in Spanish", () => {
  test.use({ locale: "es-PE" });

  test("a seller publishes and sells, and the buyer orders in Spanish", async ({ page, makeSeller }) => {
    const seller = await makeSeller();
    await page.goto("/login");
    await page.getByLabel("Correo", { exact: true }).fill(seller.email);
    await page.getByLabel("Contraseña", { exact: true }).fill(seller.password);
    await page.getByRole("button", { name: "Iniciar sesión", exact: true }).click();
    await page.waitForURL(/\/app$/);
    await page.getByRole("link", { name: "Tomar foto", exact: true }).click();
    await expect(page.getByText("Solo la prenda, sin personas")).toBeVisible();
    await pickPhoto(page, { buffer: await garmentJpeg() });
    const productId = await waitForProcessing(page);
    await expect(page.getByText("Listo. Simulación, no es IA real").first()).toBeVisible({ timeout: 30_000 });
    await page.getByRole("link", { name: "Revisar y publicar", exact: true }).click();
    await page.waitForURL(/\/review$/);
    await expect(page.getByText("Simulación, no es IA real").first()).toBeVisible();

    const name = `Chompa Ñusta ${shortId()}`;
    await page.getByLabel("Nombre", { exact: true }).fill(name);
    await page.getByLabel("Categoría", { exact: true }).selectOption({ label: "Chompas" });
    await page.getByRole("button", { name: "Publicar", exact: true }).click();
    await expect(page.getByText("Escribe un precio.")).toBeVisible();
    await expect(page.getByText("Agrega al menos una talla.")).toBeVisible();
    await page.getByLabel("Precio", { exact: true }).fill("89.90");
    await page.getByRole("button", { name: "M", exact: true }).click();
    await page.getByLabel("Unidades en talla M").fill("3");
    await page.getByRole("switch", { name: "Vistas con IA en mi catálogo" }).check({ force: true });
    await page.getByRole("button", { name: "Publicar", exact: true }).click();
    await page.waitForURL(/\?published=1$/);
    await expect(page.getByText("Publicada", { exact: true })).toBeVisible();
    // Stored values do not depend on the language.
    expect(await productRows(seller.storeId!, name)).toEqual([expect.objectContaining({ id: productId, status: "published", price: 89.9 })]);

    await page.getByRole("button", { name: "Vendí uno, talla M", exact: true }).click();
    await expect(page.getByText(`Vendiste 1, talla M: ${name}`)).toBeVisible();
    await expect(page.getByText("Quedan 2")).toBeVisible();

    await page.goto(`/s/${seller.slug}`);
    await expect(page.getByText("Simulación, no es IA real").first()).toBeVisible();
    const order = page.getByRole("link", { name: /Pedir por WhatsApp/ });
    const message = async () => new URL((await order.getAttribute("href")) ?? "").searchParams.get("text");
    expect(await message()).toBe(`¡Hola, ${seller.storeName}! Me interesa "${name}", talla M, S/ 89.90. ¿Está disponible?`);
  });

  test("the store follows the buyer, not the seller", async ({ page, browser, makeSeller }) => {
    const seller = await makeSeller();
    await seedProduct(seller, { name: "Blusa Crema", status: "published", sizes: { M: 2 } });
    await page.goto(`/s/${seller.slug}`);
    await expect(page.getByRole("link", { name: /Pedir por WhatsApp/ })).toBeVisible();

    const buyer = await browser.newContext({ locale: "en-GB", baseURL: new URL(page.url()).origin });
    const store = await buyer.newPage();
    await store.goto(`/s/${seller.slug}`);
    const href = await store.getByRole("link", { name: /Order on WhatsApp/ }).getAttribute("href");
    expect(new URL(href ?? "").searchParams.get("text")).toContain("Is it available?");
    await buyer.close();
  });
});

test.describe("theme", () => {
  test.describe("dark system", () => {
    test.use({ colorScheme: "dark" });

    test("is followed without a choice, and a light choice wins over it", async ({ page }) => {
      await page.goto("/login");
      expect(await background(page)).toBe(PAPER.dark);
      expect(await page.evaluate(() => getComputedStyle(document.documentElement).colorScheme)).toBe("dark");
      await page.getByRole("button", { name: "Use the light theme" }).click();
      expect(await background(page)).toBe(PAPER.light);
      await page.reload();
      expect(await background(page)).toBe(PAPER.light);
      await expect(page.getByRole("button", { name: "Use the dark theme" })).toBeVisible();
    });
  });

  test("a dark choice is in the first HTML and holds across pages and languages", async ({ page, makeSeller }) => {
    const seller = await makeSeller();
    await page.goto("/login");
    expect(await background(page)).toBe(PAPER.light);
    await page.getByRole("button", { name: "Use the dark theme" }).click();
    expect(await background(page)).toBe(PAPER.dark);
    await page.getByRole("button", { name: "Ver en español" }).click();
    await expect(page).toHaveTitle("Iniciar sesión | Vendeloizi");
    expect(await background(page)).toBe(PAPER.dark);
    const response = await page.goto(`/s/${seller.slug}`);
    expect(await response!.text()).toMatch(/<html[^>]*data-theme="dark"/);
    expect(await background(page)).toBe(PAPER.dark);
  });
});

test("language and theme are at hand on every public page and in the settings, 48 px each", async ({ page, makeSeller }) => {
  const seller = await makeSeller();
  const check = async (path: string) => {
    await page.goto(path);
    for (const name of ["Ver en español", "Use the dark theme"]) {
      const box = await page.getByRole("button", { name }).boundingBox();
      expect(box?.width, `${path} ${name}`).toBeGreaterThanOrEqual(48);
      expect(box?.height, `${path} ${name}`).toBeGreaterThanOrEqual(48);
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth), path).toBeLessThanOrEqual(360);
  };
  for (const path of ["/", "/login", "/signup", `/s/${seller.slug}`]) await check(path);
  await logIn(page, seller);
  await check("/app/settings");
});
