"use server";
import { revalidatePath } from "next/cache";
import type { ProductStatus } from "@/lib/shared/constants";
import { MESSAGES } from "@/lib/shared/messages";
import { err, ok, type Result } from "@/lib/shared/result";
import {
  adjustStockSchema,
  completeProductSchema,
  saveProductSchema,
  setStatusSchema,
  uuidSchema,
  type AdjustStockInput,
  type SaveProductInput,
  type SetStatusInput,
} from "@/lib/shared/schemas";
import type { Product } from "@/lib/shared/types";
import { currentSeller } from "../auth";
import { dbError, guard, validationError } from "../errors";
import { PRODUCT_SELECT, toProduct, type ProductRow } from "../products";
import { listProductImages, removeImages } from "../storage";
import { createAdminClient } from "../supabase";

export async function saveProduct(input: SaveProductInput, intent: "save" | "publish"): Promise<Result<Product>> {
  return guard("saveProduct", async () => {
    const seller = await currentSeller();
    if (!seller) return err("UNAUTHENTICATED");
    if (intent !== "save" && intent !== "publish") return err("VALIDATION");
    // The id is read on its own: which schema applies depends on the stored status.
    const id = uuidSchema.safeParse((input as { productId?: unknown } | null)?.productId);
    if (!id.success) return err("VALIDATION", { productId: MESSAGES.id });

    const current = await seller.db.from("products").select("status").eq("id", id.data).maybeSingle();
    if (current.error) return dbError("saveProduct", current.error);
    if (!current.data) return err("NOT_FOUND");
    if (seller.isDemo && current.data.status !== "draft") return err("DEMO_LOCKED");

    const mustBeComplete = intent === "publish" || current.data.status !== "draft";
    const parsed = (mustBeComplete ? completeProductSchema : saveProductSchema).safeParse(input);
    if (!parsed.success) return validationError(parsed.error);
    const p = parsed.data;

    // The SQL function accepts nulls on drafts; the generated argument types do not say so.
    const nullable = <T>(value: T | null) => value as T;
    const saved = await seller.db.rpc("save_product", {
      p_product_id: p.productId,
      p_name: nullable(p.name),
      p_category: nullable(p.category),
      p_color: nullable(p.color),
      p_price: nullable(p.price),
      p_show_cutout: p.showCutout,
      p_show_on_model: p.showOnModel,
      p_variants: p.variants,
      p_publish: intent === "publish",
    });
    if (saved.error) return dbError("saveProduct", saved.error);

    const { data, error } = await seller.db.from("products").select(PRODUCT_SELECT).eq("id", p.productId).maybeSingle();
    if (error) return dbError("saveProduct", error);
    revalidatePath("/app", "layout");
    if (!data) return err("NOT_FOUND"); // deleted by a parallel request
    return ok(toProduct(data as unknown as ProductRow));
  });
}

export async function setProductStatus(input: SetStatusInput): Promise<Result<{ status: ProductStatus }>> {
  return guard("setProductStatus", async () => {
    const seller = await currentSeller();
    if (!seller) return err("UNAUTHENTICATED");
    if (seller.isDemo) return err("DEMO_LOCKED");
    const parsed = setStatusSchema.safeParse(input);
    if (!parsed.success) return validationError(parsed.error);
    const { productId, status } = parsed.data;
    const { error } = await seller.db.rpc("set_product_status", { p_product_id: productId, p_status: status });
    if (error) return dbError("setProductStatus", error);
    revalidatePath("/app", "layout");
    return ok({ status });
  });
}

export async function adjustStock(input: AdjustStockInput): Promise<Result<{ quantity: number }>> {
  return guard("adjustStock", async () => {
    const seller = await currentSeller();
    if (!seller) return err("UNAUTHENTICATED");
    const parsed = adjustStockSchema.safeParse(input);
    if (!parsed.success) return validationError(parsed.error);
    const { data, error } = await seller.db.rpc("adjust_stock", {
      p_variant_id: parsed.data.variantId,
      p_delta: parsed.data.delta,
    });
    if (error) return dbError("adjustStock", error);
    revalidatePath("/app", "layout");
    return ok({ quantity: data });
  });
}

export async function deleteProduct(productId: string): Promise<Result<null>> {
  return guard("deleteProduct", async () => {
    const seller = await currentSeller();
    if (!seller) return err("UNAUTHENTICATED");
    if (!uuidSchema.safeParse(productId).success) return err("NOT_FOUND");

    if (seller.isDemo) {
      const current = await seller.db.from("products").select("status").eq("id", productId).maybeSingle();
      if (current.error) return dbError("deleteProduct", current.error);
      if (!current.data) return err("NOT_FOUND");
      if (current.data.status !== "draft") return err("DEMO_LOCKED");
    }

    const images = await seller.db.from("product_images").select("storage_path").eq("product_id", productId);
    if (images.error) return dbError("deleteProduct", images.error);
    let removal = seller.db.from("products").delete().eq("id", productId);
    // A garment published by another visitor since the check above must survive.
    if (seller.isDemo) removal = removal.eq("status", "draft");
    const deleted = await removal.select("id");
    if (deleted.error) return dbError("deleteProduct", deleted.error);
    if (deleted.data.length === 0) return err("NOT_FOUND");

    // The folder is listed too: an extra view may have been saved since the paths were read.
    const admin = createAdminClient();
    const paths = images.data.map((i) => i.storage_path);
    const folder = paths[0]?.slice(0, paths[0].lastIndexOf("/"));
    if (folder) paths.push(...(await listProductImages(admin, folder)));
    await removeImages(admin, [...new Set(paths)]);
    revalidatePath("/app", "layout");
    return ok(null);
  });
}
