import { randomBytes, randomUUID } from "node:crypto";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { test as base, expect, type Page } from "@playwright/test";
import sharp from "sharp";

export { expect };

export const BUCKET = "product-images";
export const PRODUCT_PATH = /\/app\/products\/([0-9a-f-]{36})/;

export type Seller = {
  email: string;
  password: string;
  userId: string;
  storeId?: string;
  storeName?: string;
  slug?: string;
};

function env(name: string): string {
  const value = process.env[name]?.trim();
  if (!value) throw new Error(`Missing environment variable: ${name}`);
  return value;
}

export function admin(): SupabaseClient {
  return createClient(env("SUPABASE_URL"), env("SUPABASE_SECRET_KEY"), {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

export const shortId = () => randomBytes(3).toString("hex");

/** A garment drawn in code: a plain tee on a light background. Never a photo of a person. */
export async function garmentJpeg(color = "#2f6fb5"): Promise<Buffer> {
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" width="900" height="1200">` +
    `<rect width="100%" height="100%" fill="#f4efe6"/>` +
    `<path d="M300 200 L120 330 L190 420 L270 370 L270 1040 L630 1040 L630 370 L710 420 L780 330 L600 200 Q450 300 300 200 Z" fill="${color}"/>` +
    `</svg>`;
  return sharp(Buffer.from(svg)).jpeg({ quality: 85 }).toBuffer();
}

async function findUserId(db: SupabaseClient, email: string): Promise<string | null> {
  const { data, error } = await db.auth.admin.listUsers({ page: 1, perPage: 1000 });
  if (error) throw error;
  return data.users.find((user) => user.email === email)?.id ?? null;
}

async function removeStoragePrefix(db: SupabaseClient, storeId: string): Promise<void> {
  const bucket = db.storage.from(BUCKET);
  const { data: folders } = await bucket.list(storeId, { limit: 1000 });
  for (const folder of folders ?? []) {
    const { data: files } = await bucket.list(`${storeId}/${folder.name}`, { limit: 1000 });
    const paths = (files ?? []).map((file) => `${storeId}/${folder.name}/${file.name}`);
    if (paths.length > 0) await bucket.remove(paths);
  }
}

/** Removes the account, its store, products and stored photos. Cascades do the rows. */
export async function purgeAccount(email: string): Promise<void> {
  const db = admin();
  const userId = await findUserId(db, email);
  if (!userId) return;
  const { data: stores } = await db.from("stores").select("id").eq("owner_id", userId);
  for (const store of stores ?? []) await removeStoragePrefix(db, store.id);
  const { error } = await db.auth.admin.deleteUser(userId);
  if (error) throw error;
}

/** Removes the owner of a store, for example one left behind by an interrupted run. */
export async function purgeStoreOwner(slug: string): Promise<void> {
  const db = admin();
  const { data: store, error } = await db.from("stores").select("id, owner_id").eq("slug", slug).maybeSingle();
  if (error) throw error;
  if (!store) return;
  await removeStoragePrefix(db, store.id);
  const { error: deleteError } = await db.auth.admin.deleteUser(store.owner_id);
  if (deleteError) throw deleteError;
}

export const demoSlug = () => env("DEMO_STORE_SLUG");

type SellerOptions = { store?: boolean; slug?: string };

export const test = base.extend<{ accounts: string[]; makeSeller: (options?: SellerOptions) => Promise<Seller> }>({
  accounts: async ({}, provide) => {
    const emails: string[] = [];
    await provide(emails);
    for (const email of emails) await purgeAccount(email).catch((error) => console.error("cleanup failed", error));
  },
  makeSeller: async ({ accounts }, provide) => {
    await provide(async ({ store = true, slug } = {}) => {
      const db = admin();
      const id = shortId();
      const email = `e2e-${id}@example.com`;
      const password = `Pw-${id}-2468`;
      const { data, error } = await db.auth.admin.createUser({ email, password, email_confirm: true });
      if (error || !data.user) throw error ?? new Error("user not created");
      accounts.push(email);
      const seller: Seller = { email, password, userId: data.user.id };
      if (store) {
        seller.storeName = `E2E Shop ${id}`;
        seller.slug = slug ?? `e2e-shop-${id}`;
        const { data: row, error: storeError } = await db
          .from("stores")
          .insert({ owner_id: data.user.id, name: seller.storeName, slug: seller.slug, whatsapp: "51987654321", currency: "PEN" })
          .select("id")
          .single();
        if (storeError) throw storeError;
        seller.storeId = row.id;
      }
      return seller;
    });
  },
});

/** Inserts a product straight into the database, for tests that are not about the capture flow. */
export async function seedProduct(
  seller: Seller,
  options: { name: string; status: "draft" | "published" | "hidden"; sizes: Record<string, number>; photo?: boolean },
): Promise<{ id: string; imageId?: string }> {
  const db = admin();
  const storeId = seller.storeId!;
  const id = randomUUID();
  const { error } = await db.from("products").insert({
    id,
    store_id: storeId,
    name: options.name,
    category: "shirt",
    color: "blue",
    price: 19.99,
    status: options.status,
  });
  if (error) throw error;
  const variants = Object.entries(options.sizes).map(([size, quantity]) => ({ product_id: id, size, quantity }));
  const { error: variantError } = await db.from("product_variants").insert(variants);
  if (variantError) throw variantError;
  if (!options.photo) return { id };
  const path = `${storeId}/${id}/original.jpg`;
  const { error: uploadError } = await db.storage
    .from(BUCKET)
    .upload(path, await garmentJpeg(), { contentType: "image/jpeg", upsert: true });
  if (uploadError) throw uploadError;
  const { data: image, error: imageError } = await db
    .from("product_images")
    .insert({ product_id: id, kind: "original", storage_path: path, mime_type: "image/jpeg", width: 900, height: 1200 })
    .select("id")
    .single();
  if (imageError) throw imageError;
  return { id, imageId: image.id };
}

export async function productRows(storeId: string, name?: string) {
  const query = admin().from("products").select("id, name, status, price").eq("store_id", storeId);
  const { data, error } = await (name ? query.eq("name", name) : query);
  if (error) throw error;
  return data;
}

export async function logIn(page: Page, seller: Seller): Promise<void> {
  await page.goto("/login");
  await page.getByLabel("Email", { exact: true }).fill(seller.email);
  await page.getByLabel("Password", { exact: true }).fill(seller.password);
  await page.getByRole("button", { name: "Log in", exact: true }).click();
  await page.waitForURL(/\/app$/);
}

/** Choose a photo the way a seller does on the capture screen. */
export async function pickPhoto(
  page: Page,
  file: { buffer: Buffer; name?: string; mimeType?: string },
  via: "camera" | "gallery" = "camera",
): Promise<void> {
  await page.getByTestId(`${via}-input`).setInputFiles({
    name: file.name ?? "garment.jpg",
    mimeType: file.mimeType ?? "image/jpeg",
    buffer: file.buffer,
  });
}

export async function waitForProcessing(page: Page): Promise<string> {
  await page.waitForURL(/\/app\/products\/[0-9a-f-]{36}\/processing$/, { timeout: 30_000 });
  const match = PRODUCT_PATH.exec(page.url());
  if (!match) throw new Error("no product id in the processing URL");
  return match[1];
}

/** Fills the review form the way a seller does and taps Publish. */
export async function fillAndPublish(
  page: Page,
  details: { name: string; price: string; size: string; pieces: string },
): Promise<void> {
  await page.getByLabel("Name", { exact: true }).waitFor();
  await page.getByLabel("Name", { exact: true }).fill(details.name);
  await page.getByLabel("Category", { exact: true }).selectOption("shirt");
  await page.getByLabel("Price", { exact: true }).fill(details.price);
  await page.getByRole("button", { name: details.size, exact: true }).click();
  await page.getByLabel(`Pieces in size ${details.size}`).fill(details.pieces);
  await page.getByRole("button", { name: "Publish", exact: true }).click();
  await page.waitForURL(/\?published=1$/);
}
