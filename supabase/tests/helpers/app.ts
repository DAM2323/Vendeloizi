import { execFileSync, spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { existsSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";
import sharp from "sharp";
import { POST as uploadRoute } from "@/app/api/products/route";
import { GET as imageRoute } from "@/app/api/images/[imageId]/route";
import { signUp } from "@/lib/server/actions/auth";
import { createStore } from "@/lib/server/actions/store";
import { advanceAiJob, type AiProviders } from "@/lib/server/ai/pipeline";
import type { Database } from "@/lib/server/database.types";
import { createAdminClient, createUserClient } from "@/lib/server/supabase";
import type { UploadModelChoice } from "@/lib/shared/constants";
import type { Result } from "@/lib/shared/result";
import type { Store } from "@/lib/shared/types";
import { withJar, type Jar } from "./next";

if (existsSync(".env.local")) process.loadEnvFile(".env.local");
if (!process.env.SUPABASE_URL?.startsWith("http://127.0.0.1")) {
  throw new Error("Database tests only run against a local Supabase (npm run db:start).");
}
// Generous defaults; the limit tests lower them.
for (const scope of ["STORE", "GLOBAL"]) {
  for (const step of ["CUTOUT", "SUGGEST", "ON_MODEL"]) process.env[`AI_${scope}_DAILY_LIMIT_${step}`] = "100000";
}

export const admin = createAdminClient();
export const BUCKET = "product-images";

export function restClient() {
  return createClient<Database>(process.env.SUPABASE_URL!, process.env.SUPABASE_PUBLISHABLE_KEY!, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

export function unwrap<T>(result: Result<T>): T {
  if (!result.ok) throw new Error(`Expected success, got ${result.error.code}`);
  return result.data;
}
export const codeOf = (result: Result<unknown>) => (result.ok ? "OK" : result.error.code);

export type Seller = {
  jar: Jar;
  userId: string;
  email: string;
  password: string;
  store: Store;
  /** Talks to Supabase directly with the seller's own token, skipping the app. */
  rest: ReturnType<typeof restClient>;
  run: <T>(work: () => Promise<T>) => Promise<T>;
};

const created: Seller[] = [];

export async function createSeller(): Promise<Seller> {
  const jar: Jar = new Map();
  const run = <T>(work: () => Promise<T>) => withJar(jar, work);
  const email = `seller-${randomUUID()}@example.test`;
  const password = randomUUID();
  unwrap(await run(() => signUp({ email, password })));
  const slug = `shop-${randomUUID().slice(0, 18)}`;
  const store = unwrap(await run(() => createStore({ name: "Test shop", slug, whatsapp: "987654321" })));
  const rest = restClient();
  const session = await rest.auth.signInWithPassword({ email, password });
  if (session.error) throw session.error;
  const seller = { jar, userId: session.data.user.id, email, password, store, rest, run };
  created.push(seller);
  return seller;
}

export async function cleanup(): Promise<void> {
  for (const seller of created.splice(0)) {
    const folders = await admin.storage.from(BUCKET).list(seller.store.id, { limit: 1000 });
    for (const folder of folders.data ?? []) {
      const prefix = `${seller.store.id}/${folder.name}`;
      const files = await admin.storage.from(BUCKET).list(prefix);
      const paths = (files.data ?? []).map((f) => `${prefix}/${f.name}`);
      if (paths.length) await admin.storage.from(BUCKET).remove(paths);
    }
    await admin.auth.admin.deleteUser(seller.userId);
  }
}

export async function photo(color = "#3366cc", width = 600, height = 800): Promise<Buffer> {
  return sharp({ create: { width, height, channels: 3, background: color } })
    .jpeg()
    .toBuffer();
}

type UploadOptions = {
  productId?: string;
  modelId?: UploadModelChoice;
  bytes?: Uint8Array;
  type?: string;
  origin?: string | null;
};

export async function upload(jar: Jar, options: UploadOptions = {}) {
  const productId = options.productId ?? randomUUID();
  const form = new FormData();
  const bytes = new Uint8Array(options.bytes ?? (await photo()));
  form.set("file", new File([bytes], "photo.jpg", { type: options.type ?? "image/jpeg" }));
  form.set("productId", productId);
  form.set("modelId", options.modelId ?? "womenswear");
  const headers: Record<string, string> = { host: "localhost:3000" };
  if (options.origin !== null) headers.origin = options.origin ?? "http://localhost:3000";
  const request = new Request("http://localhost:3000/api/products", { method: "POST", body: form, headers });
  const response = await withJar(jar, () => uploadRoute(request));
  return { status: response.status, body: (await response.json()) as Result<{ productId: string }>, productId };
}

export async function image(jar: Jar, imageId: string, query = "") {
  const request = new Request(`http://localhost:3000/api/images/${imageId}${query}`);
  const response = await withJar(jar, () => imageRoute(request, { params: Promise.resolve({ imageId }) }));
  return {
    status: response.status,
    cache: response.headers.get("cache-control"),
    type: response.headers.get("content-type"),
    nosniff: response.headers.get("x-content-type-options"),
    bytes: Buffer.from(await response.arrayBuffer()),
  };
}

export type Step = "cutout" | "suggest" | "on_model" | "model_view";

export async function jobsOf(productId: string) {
  const { data, error } = await admin.from("ai_jobs").select("*").eq("product_id", productId).order("attempt");
  if (error) throw error;
  return data;
}
export async function jobOf(productId: string, step: Step) {
  const jobs = (await jobsOf(productId)).filter((j) => j.step === step);
  return jobs[jobs.length - 1];
}
export async function makeDue(jobId: string, patch: { started_at?: string } = {}) {
  const { error } = await admin
    .from("ai_jobs")
    .update({ next_run_at: new Date().toISOString(), ...patch })
    .eq("id", jobId);
  if (error) throw error;
}

export function advance(seller: Seller, jobId: string, providers: AiProviders, providerTimeoutMs?: number) {
  return seller.run(async () =>
    advanceAiJob(jobId, { db: await createUserClient(), admin, providers, providerTimeoutMs }),
  );
}

export async function usage(scope: string, step: Step): Promise<number> {
  const { data, error } = await admin.from("ai_usage").select("used").eq("scope", scope).eq("step", step);
  if (error) throw error;
  return data.reduce((sum, row) => sum + row.used, 0);
}

export async function publish(seller: Seller, productId: string, quantity = 3) {
  const { saveProduct } = await import("@/lib/server/actions/products");
  return unwrap(
    await seller.run(() =>
      saveProduct(
        {
          productId,
          name: "Linen shirt",
          category: "shirt",
          color: "White",
          price: 59.9,
          showCutout: false,
          showOnModel: false,
          variants: [{ size: "M", quantity }],
        },
        "publish",
      ),
    ),
  );
}

const DB_CONTAINER = "supabase_db_vendeloizi";
const psqlArgs = ["exec", "-i", DB_CONTAINER, "psql", "-U", "postgres", "-d", "postgres", "-qtA"];

export const sql = (query: string) => execFileSync("docker", [...psqlArgs, "-c", query]).toString().trim();

export const lockVariant = (variantId: string) => lockRow("product_variants", variantId);

/** Holds a row lock from a separate connection until release() is called. */
export async function lockRow(table: "products" | "product_variants", id: string) {
  const child = spawn("docker", psqlArgs);
  const locked = new Promise<void>((resolve, reject) => {
    child.stdout.on("data", (chunk) => chunk.toString().includes("locked") && resolve());
    child.on("error", reject);
  });
  child.stdin.write(`begin; select id from public.${table} where id = '${id}' for update;\n`);
  child.stdin.write("select 'locked';\n");
  await locked;
  return async () => {
    child.stdin.end("commit;\n");
    await new Promise((resolve) => child.on("close", resolve));
  };
}
