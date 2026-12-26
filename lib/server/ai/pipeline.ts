import "server-only";
import sharp from "sharp";
import {
  AiProviderError,
  type CutoutProvider,
  type ImageBytes,
  type OnModelProvider,
  type VisionProvider,
} from "@/lib/ai/types";
import { AVAILABLE_MODEL_IDS, DEFAULT_MODEL_ID, type ModelId } from "@/lib/shared/constants";
import { err, ok, type AiErrorCode, type Result } from "@/lib/shared/result";
import { productSuggestionSchema, uuidSchema } from "@/lib/shared/schemas";
import type { AiAdvance } from "@/lib/shared/types";
import type { Database, Json } from "../database.types";
import { sniffImage } from "../images";
import { logError } from "../log";
import { downloadImage, removeImages, uploadImage } from "../storage";
import type { Db } from "../supabase";
import { readProgress } from "./progress";

export type AiProviders = {
  cutout: () => CutoutProvider;
  onModel: () => OnModelProvider;
  vision: () => VisionProvider;
};
export type PipelineDeps = { db: Db; admin: Db; providers: AiProviders; providerTimeoutMs?: number };

type Job = Database["public"]["Tables"]["ai_jobs"]["Row"];
type JobPatch = Database["public"]["Tables"]["ai_jobs"]["Update"];
type Ctx = PipelineDeps & { job: Job; storeId: string; signal: AbortSignal };
type ProviderInfo = { readonly id: string; readonly isMock: boolean };

const LEASE_SECONDS = 50;
const PROVIDER_TIMEOUT_MS = 25_000;
const ON_MODEL_DEADLINE_MS = 180_000;
const MAX_TRIES = 3;
const POLL_DELAY_MS = 3_000;
const BUSY_DELAY_MS = 2_500;
const EXTENSIONS = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" } as const;

class StoreFailure extends Error {
  constructor(cause: unknown) {
    super("Could not save the AI image.", { cause });
  }
}

/** Runs one unit of work for a job the seller owns. A failed AI step is still an ok result. */
export async function advanceAiJob(jobId: string, deps: PipelineDeps): Promise<Result<AiAdvance>> {
  const { db, admin } = deps;
  if (!uuidSchema.safeParse(jobId).success) return err("NOT_FOUND");

  // Ownership is proven with the seller's client before the admin client touches the row.
  const own = await db.from("ai_jobs").select("product_id, products(store_id)").eq("id", jobId).maybeSingle();
  if (own.error) throw own.error;
  if (!own.data?.products) return err("NOT_FOUND");
  const productId = own.data.product_id;

  const claim = await admin.rpc("claim_ai_job", { p_job_id: jobId, p_lease_seconds: LEASE_SECONDS });
  if (claim.error) throw claim.error;
  const job = claim.data[0];

  let retryAfterMs: number | null = null;
  if (job) {
    const signal = AbortSignal.timeout(deps.providerTimeoutMs ?? PROVIDER_TIMEOUT_MS);
    retryAfterMs = await runJob({ ...deps, job, storeId: own.data.products.store_id, signal });
  }

  const progress = await readProgress(db, productId);
  if (!progress) return err("NOT_FOUND");
  if (!job) {
    const current = await db.from("ai_jobs").select("status").eq("id", jobId).maybeSingle();
    if (current.error) throw current.error;
    retryAfterMs = current.data && !["succeeded", "failed"].includes(current.data.status) ? BUSY_DELAY_MS : null;
  }
  return ok({ ...progress, retryAfterMs });
}

/** Returns when to call again, or null if the job is finished. */
async function runJob(ctx: Ctx): Promise<number | null> {
  // Only a crashed worker leaves a row running past its last try.
  if (ctx.job.status === "running" && ctx.job.tries > MAX_TRIES) return fail(ctx, "AI_UNAVAILABLE");
  try {
    if (ctx.job.step === "cutout") return await runCutout(ctx);
    if (ctx.job.step === "suggest") return await runSuggest(ctx);
    return ctx.job.status === "waiting" ? await pollOnModel(ctx) : await startOnModel(ctx);
  } catch (error) {
    return handleFailure(ctx, error);
  }
}

async function runCutout(ctx: Ctx): Promise<number | null> {
  const provider = ctx.providers.cutout();
  const original = await loadImage(ctx, "original");
  const image = await withSignal(provider.removeBackground(original, ctx.signal), ctx.signal);
  return saveImage(ctx, provider, image);
}

async function runSuggest(ctx: Ctx): Promise<number | null> {
  const provider = ctx.providers.vision();
  const original = await loadImage(ctx, "original");
  const answer = await withSignal(provider.suggest(original, ctx.signal), ctx.signal);
  const parsed = productSuggestionSchema.safeParse(answer);
  if (!parsed.success) return fail(ctx, "AI_INVALID_OUTPUT");
  await complete(ctx, provider, parsed.data, null);
  return null;
}

async function startOnModel(ctx: Ctx): Promise<number | null> {
  const input = ctx.job.input as { modelId?: string };
  // The database never queues this, but a garment must not leave the server after an opt-out.
  if (input.modelId === "none") return fail(ctx, "AI_NOT_CONFIGURED");
  // An extra view is exactly the model asked for; only an old main preview may fall back.
  const known = AVAILABLE_MODEL_IDS.find((m) => m === input.modelId);
  if (!known && ctx.job.step === "model_view") return fail(ctx, "AI_NOT_CONFIGURED");
  const modelId: ModelId = known ?? DEFAULT_MODEL_ID;
  const provider = ctx.providers.onModel();
  const garment = await garmentImage(ctx);
  const title = await suggestedName(ctx);
  const { providerJobId } = await withSignal(
    provider.start(
      { garment, modelId, idempotencyKey: `vlz-${ctx.job.id}`, ...(title ? { title } : {}) },
      ctx.signal,
    ),
    ctx.signal,
  );
  await release(ctx, {
    status: "waiting",
    provider_job_id: providerJobId,
    provider: provider.id,
    is_mock: provider.isMock,
    tries: 1,
    next_run_at: inMs(POLL_DELAY_MS),
  });
  return POLL_DELAY_MS;
}

async function pollOnModel(ctx: Ctx): Promise<number | null> {
  const provider = ctx.providers.onModel();
  const poll = await withSignal(provider.poll(ctx.job.provider_job_id!, ctx.signal), ctx.signal);
  if (poll.status === "failed") return fail(ctx, poll.code);
  if (poll.status === "succeeded") return saveImage(ctx, provider, poll.image);
  // The deadline is checked after asking, so a result that is ready is never thrown away.
  if (pastDeadline(ctx.job)) return fail(ctx, "AI_TIMEOUT");
  // While waiting, tries counts consecutive errors.
  await release(ctx, { tries: 1, next_run_at: inMs(POLL_DELAY_MS) });
  return POLL_DELAY_MS;
}

async function handleFailure(ctx: Ctx, error: unknown): Promise<number | null> {
  let transient = true;
  let code: AiErrorCode = "AI_UNAVAILABLE";
  let retryAfterMs: number | undefined;

  if (error instanceof AiProviderError) {
    ({ transient, code, retryAfterMs } = error);
  } else if (error instanceof StoreFailure) {
    logError("ai.store", error.cause);
    code = "AI_STORE_FAILED";
  } else if (ctx.signal.aborted) {
    code = "AI_TIMEOUT";
  } else {
    logError("ai.job", error);
    transient = false;
    code = "AI_PROVIDER_FAILED";
  }
  if (!transient) return fail(ctx, code);

  if (ctx.job.status === "waiting") {
    if (pastDeadline(ctx.job)) return fail(ctx, code === "AI_STORE_FAILED" ? code : "AI_TIMEOUT");
    const errors = ctx.job.tries + 1;
    if (errors > MAX_TRIES) return fail(ctx, code);
    const delay = retryAfterMs ?? 2 ** (errors - 1) * 1_000;
    await release(ctx, { tries: errors, next_run_at: inMs(delay) });
    return delay;
  }

  if (ctx.job.tries >= MAX_TRIES) return fail(ctx, code);
  const delay = retryAfterMs ?? 2 ** ctx.job.tries * 1_000;
  await release(ctx, { status: "queued", next_run_at: inMs(delay) });
  return delay;
}

const inMs = (ms: number) => new Date(Date.now() + ms).toISOString();

const pastDeadline = (job: Job) =>
  job.started_at !== null && Date.now() - Date.parse(job.started_at) > ON_MODEL_DEADLINE_MS;

/** Stops waiting on a provider that ignores the abort signal. */
function withSignal<T>(work: Promise<T>, signal: AbortSignal): Promise<T> {
  return new Promise((resolve, reject) => {
    const abort = () => reject(signal.reason);
    if (signal.aborted) abort();
    else signal.addEventListener("abort", abort, { once: true });
    work.then(resolve, reject).finally(() => signal.removeEventListener("abort", abort));
  });
}

/** Writes only while this run still holds the lease, and gives it up. */
async function release(ctx: Ctx, patch: JobPatch): Promise<void> {
  const { error } = await ctx.admin
    .from("ai_jobs")
    .update({ ...patch, lock_token: null, locked_until: null })
    .eq("id", ctx.job.id)
    .eq("lock_token", ctx.job.lock_token!);
  if (error) throw error;
}

async function fail(ctx: Ctx, code: AiErrorCode): Promise<null> {
  await release(ctx, { status: "failed", error_code: code, finished_at: new Date().toISOString() });
  return null;
}

async function complete(ctx: Ctx, provider: ProviderInfo, result: Json, image: Json): Promise<boolean> {
  const { data, error } = await ctx.admin.rpc("complete_ai_job", {
    p_job_id: ctx.job.id,
    p_lock_token: ctx.job.lock_token!,
    p_provider: provider.id,
    p_is_mock: provider.isMock,
    p_result: result,
    p_image: image,
  });
  if (error) throw error;
  return data;
}

async function saveImage(ctx: Ctx, provider: ProviderInfo, image: ImageBytes): Promise<null> {
  // Trust the bytes rather than the provider's description, without re-encoding them.
  const mimeType = sniffImage(image.bytes);
  if (!mimeType) return fail(ctx, "AI_PROVIDER_FAILED");
  const meta = await sharp(image.bytes)
    .metadata()
    .catch(() => null);
  if (!meta?.width || !meta.height) return fail(ctx, "AI_PROVIDER_FAILED");

  const path = `${ctx.storeId}/${ctx.job.product_id}/${ctx.job.id}.${EXTENSIONS[mimeType]}`;
  let saved: boolean;
  try {
    await uploadImage(ctx.admin, path, image.bytes, mimeType);
    saved = await complete(ctx, provider, null, {
      storagePath: path,
      mimeType,
      width: meta.width,
      height: meta.height,
    });
  } catch (error) {
    await removeIfOrphan(ctx, path);
    throw new StoreFailure(error);
  }
  if (!saved) await removeIfOrphan(ctx, path);
  return null;
}

// If the job row is gone the product was deleted; otherwise another worker may own this path.
async function removeIfOrphan(ctx: Ctx, path: string): Promise<void> {
  const { data, error } = await ctx.admin.from("ai_jobs").select("id").eq("id", ctx.job.id).maybeSingle();
  if (!error && !data) await removeImages(ctx.admin, [path]);
}

async function loadImage(ctx: Ctx, kind: "original" | "cutout"): Promise<ImageBytes> {
  const { data, error } = await ctx.admin
    .from("product_images")
    .select("storage_path, mime_type, width, height")
    .eq("product_id", ctx.job.product_id)
    .eq("kind", kind)
    .single();
  if (error) throw new StoreFailure(error);
  try {
    const bytes = await downloadImage(ctx.admin, data.storage_path);
    return { bytes, mimeType: data.mime_type as ImageBytes["mimeType"], width: data.width, height: data.height };
  } catch (cause) {
    throw new StoreFailure(cause);
  }
}

/** A real cutout flattened on white; a mock one would stamp its watermark on the try-on. */
async function garmentImage(ctx: Ctx): Promise<ImageBytes> {
  const { data, error } = await ctx.admin
    .from("product_images")
    .select("is_mock")
    .eq("product_id", ctx.job.product_id)
    .eq("kind", "cutout")
    .maybeSingle();
  if (error) throw new StoreFailure(error);
  if (!data || data.is_mock) return loadImage(ctx, "original");
  const cutout = await loadImage(ctx, "cutout");
  const { data: bytes, info } = await sharp(cutout.bytes)
    .flatten({ background: "#ffffff" })
    .jpeg({ quality: 90 })
    .toBuffer({ resolveWithObject: true });
  return { bytes: new Uint8Array(bytes), mimeType: "image/jpeg", width: info.width, height: info.height };
}

async function suggestedName(ctx: Ctx): Promise<string | null> {
  const { data, error } = await ctx.admin
    .from("ai_jobs")
    .select("result, is_mock")
    .eq("product_id", ctx.job.product_id)
    .eq("step", "suggest")
    .eq("status", "succeeded")
    .order("attempt", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error || !data || data.is_mock) return null;
  const parsed = productSuggestionSchema.safeParse(data.result);
  return parsed.success ? parsed.data.name : null;
}
