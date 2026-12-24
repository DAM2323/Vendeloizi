import "server-only";
import { UPLOAD_MAX_BYTES } from "@/lib/shared/constants";
import { MESSAGES } from "@/lib/shared/messages";
import { err, ok, type Result } from "@/lib/shared/result";
import { uploadFieldsSchema } from "@/lib/shared/schemas";
import { currentSeller, ownStore } from "./auth";
import { aiLimits } from "./env";
import { dbError, validationError } from "./errors";
import { isSameOrigin, readBody } from "./http";
import { prepareUpload } from "./images";
import { removeImages, uploadImage } from "./storage";
import { createAdminClient } from "./supabase";

// Room for the multipart boundaries and the two text fields.
const MAX_BODY_BYTES = UPLOAD_MAX_BYTES + 16_000;

type Outcome = { result: Result<{ productId: string }>; status: 200 | 201 };
const done = (result: Outcome["result"], status: Outcome["status"] = 200): Outcome => ({ result, status });

export async function handleUpload(request: Request): Promise<Outcome> {
  if (!isSameOrigin(request)) return done(err("FORBIDDEN"));
  const seller = await currentSeller();
  if (!seller) return done(err("UNAUTHENTICATED"));
  const store = await ownStore(seller);
  if (!store) return done(err("STORE_REQUIRED"));

  const body = await readBody(request, MAX_BODY_BYTES);
  if (!body) return done(err("FILE_TOO_LARGE"));
  const form = await new Response(body, { headers: { "content-type": request.headers.get("content-type") ?? "" } })
    .formData()
    .catch(() => null);
  if (!form) return done(err("VALIDATION"));

  const fields = uploadFieldsSchema.safeParse({
    productId: form.get("productId") ?? undefined,
    modelId: form.get("modelId") ?? undefined,
  });
  if (!fields.success) return done(validationError(fields.error));
  const file = form.get("file");
  if (!(file instanceof Blob)) return done(err("VALIDATION", { file: MESSAGES.photo }));
  const productId = fields.data.productId.toLowerCase();

  const exists = async () => {
    const { data, error } = await seller.db.from("products").select("id").eq("id", productId).maybeSingle();
    if (error) throw error;
    return data !== null;
  };
  if (await exists()) return done(ok({ productId }));

  const photo = await prepareUpload(new Uint8Array(await file.arrayBuffer()));
  if (!photo.ok) return done(err(photo.code));

  const admin = createAdminClient();
  const path = `${store.id}/${productId}/original.jpg`;
  await uploadImage(admin, path, photo.bytes, "image/jpeg");
  const created = await admin.rpc("create_product_draft", {
    p_product_id: productId,
    p_store_id: store.id,
    p_storage_path: path,
    p_mime_type: "image/jpeg",
    p_width: photo.width,
    p_height: photo.height,
    p_model_id: fields.data.modelId,
    p_limits: aiLimits({ demo: seller.isDemo }),
  });
  if (created.error) {
    // A parallel retry of the same upload may already own this file.
    if (!(await exists())) await removeImages(admin, [path]);
    return done(dbError("create_product_draft", created.error));
  }
  return done(ok({ productId }), created.data ? 201 : 200);
}
