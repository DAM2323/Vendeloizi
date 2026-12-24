// Creates a demo seller with eight illustrated garments. Safe to run again. Never calls the AI.
import { createClient } from "@supabase/supabase-js";
import sharp from "sharp";
import type { Database } from "../../lib/server/database.types";
import { normalizeWhatsapp } from "../../lib/shared/whatsapp";
import { GARMENTS, toSvg } from "./garments";

const SLUG = "demo-store";
const BUCKET = "product-images";
const productId = (index: number) => `00000000-0000-4000-8000-${String(index + 1).padStart(12, "0")}`;

function required(name: string): string {
  const value = process.env[name]?.trim();
  if (!value) throw new Error(`Set ${name} in .env.local (see .env.example).`);
  return value;
}

// No default: any made-up number could belong to a real person.
function demoWhatsapp(): string {
  const digits = normalizeWhatsapp(required("SEED_DEMO_WHATSAPP"));
  if (!digits) throw new Error("SEED_DEMO_WHATSAPP is not a valid WhatsApp number (see .env.example).");
  return digits;
}

function check<T>({ data, error }: { data: T; error: { message: string } | null }): T {
  if (error) throw new Error(error.message);
  return data;
}

const url = required("SUPABASE_URL");
if (!["127.0.0.1", "localhost"].includes(new URL(url).hostname) && !process.env.SEED_ALLOW_REMOTE) {
  throw new Error("The seed only runs against a local Supabase. Set SEED_ALLOW_REMOTE=1 to override.");
}
const email = required("SEED_DEMO_EMAIL").toLowerCase();
const password = required("SEED_DEMO_PASSWORD");
const whatsapp = demoWhatsapp();

const db = createClient<Database>(url, required("SUPABASE_SECRET_KEY"), {
  auth: { persistSession: false, autoRefreshToken: false },
});

async function demoUserId(): Promise<string> {
  const created = await db.auth.admin.createUser({ email, password, email_confirm: true });
  if (!created.error) return created.data.user.id;
  for (let page = 1; ; page++) {
    const { data, error } = await db.auth.admin.listUsers({ page, perPage: 200 });
    if (error) throw new Error(error.message);
    const user = data.users.find((u) => u.email === email);
    if (user) {
      // Keep the sign-in in step with .env.local.
      const updated = await db.auth.admin.updateUserById(user.id, { password });
      if (updated.error) throw new Error(updated.error.message);
      return user.id;
    }
    if (data.users.length === 0) throw new Error(created.error.message);
  }
}

const ownerId = await demoUserId();
const taken = check(await db.from("stores").select("owner_id").eq("slug", SLUG).maybeSingle());
if (taken && taken.owner_id !== ownerId) throw new Error(`Another account already owns "${SLUG}".`);
if (!taken) {
  check(
    await db
      .from("stores")
      .insert({ owner_id: ownerId, name: "Demo Store", slug: SLUG, whatsapp, currency: "PEN" }),
  );
} else {
  check(await db.from("stores").update({ whatsapp }).eq("owner_id", ownerId));
}
const store = check(await db.from("stores").select("id, slug").eq("owner_id", ownerId).single())!;
if (store.slug !== SLUG) throw new Error("The demo account already has a different store.");

check(await db.from("products").delete().eq("store_id", store.id).in("id", GARMENTS.map((_, i) => productId(i))));

const newest = Date.now();
for (const [index, garment] of GARMENTS.entries()) {
  const id = productId(index);
  const { data, info } = await sharp(Buffer.from(toSvg(garment)))
    .jpeg({ quality: 85 })
    .toBuffer({ resolveWithObject: true });
  const path = `${store.id}/${id}/original.jpg`;
  check(await db.storage.from(BUCKET).upload(path, data, { contentType: "image/jpeg", upsert: true }));
  check(
    await db.from("products").insert({
      id,
      store_id: store.id,
      name: garment.name,
      category: garment.category,
      color: garment.color,
      price: garment.price,
      status: "published",
      created_at: new Date(newest - index * 60_000).toISOString(),
    }),
  );
  check(
    await db
      .from("product_variants")
      .insert(garment.variants.map(([size, quantity]) => ({ product_id: id, size, quantity }))),
  );
  check(
    await db.from("product_images").insert({
      product_id: id,
      kind: "original",
      storage_path: path,
      mime_type: "image/jpeg",
      width: info.width,
      height: info.height,
    }),
  );
}

console.log(`Seeded ${GARMENTS.length} illustrated garments. Catalogue: /s/${SLUG}`);
console.log("Sign in with SEED_DEMO_EMAIL and SEED_DEMO_PASSWORD from your .env.local.");
