import "server-only";
import sharp from "sharp";
import { uuidSchema } from "@/lib/shared/schemas";
import { currentSeller } from "./auth";
import { downloadImage } from "./storage";
import { createAdminClient } from "./supabase";

const notFound = () => new Response(null, { status: 404, headers: { "Cache-Control": "no-store" } });

export async function serveImage(imageId: string, w: string | null): Promise<Response> {
  if (!uuidSchema.safeParse(imageId).success) return notFound();
  const admin = createAdminClient();

  const shared = await admin.rpc("get_public_image", { p_image_id: imageId });
  if (shared.error) throw shared.error;
  let image = shared.data[0];
  let cacheControl = "public, max-age=60, s-maxage=60";

  if (!image) {
    const seller = await currentSeller();
    if (!seller) return notFound();
    const own = await seller.db
      .from("product_images")
      .select("storage_path, mime_type, kind")
      .eq("id", imageId)
      .maybeSingle();
    if (own.error) throw own.error;
    if (!own.data) return notFound();
    image = own.data;
    cacheControl = "private, max-age=300";
  }

  let bytes = await downloadImage(admin, image.storage_path);
  const width = w === "480" ? 480 : w === "960" ? 960 : null;
  // AI previews keep their exact bytes so the provenance label inside them survives.
  if (width && image.kind !== "on_model" && image.kind !== "model_view") {
    bytes = new Uint8Array(await sharp(bytes).resize({ width, withoutEnlargement: true }).toBuffer());
  }
  return new Response(new Uint8Array(bytes), {
    headers: {
      "Content-Type": image.mime_type,
      "Cache-Control": cacheControl,
      "X-Content-Type-Options": "nosniff",
    },
  });
}
