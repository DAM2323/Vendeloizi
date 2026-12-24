"use server";
import { revalidatePath } from "next/cache";
import type { Currency } from "@/lib/shared/constants";
import { ERROR_MESSAGES, err, ok, type Result } from "@/lib/shared/result";
import {
  createStoreSchema,
  updateStoreSchema,
  type CreateStoreInput,
  type UpdateStoreInput,
} from "@/lib/shared/schemas";
import type { Store } from "@/lib/shared/types";
import { currentSeller } from "../auth";
import { dbError, guard, validationError } from "../errors";

export async function createStore(input: CreateStoreInput): Promise<Result<Store>> {
  return guard("createStore", async () => {
    const seller = await currentSeller();
    if (!seller) return err("UNAUTHENTICATED");
    const parsed = createStoreSchema.safeParse(input);
    if (!parsed.success) return validationError(parsed.error);

    const { data, error } = await seller.db
      .from("stores")
      .insert({ owner_id: seller.userId, ...parsed.data })
      .select("id, name, slug, whatsapp, currency")
      .single();
    if (error) {
      if (error.code === "23505" && error.message.includes("stores_slug_key")) {
        return err("SLUG_TAKEN", { slug: ERROR_MESSAGES.SLUG_TAKEN });
      }
      if (error.code === "23505" && error.message.includes("stores_owner_id_key")) return err("STORE_EXISTS");
      return dbError("createStore", error);
    }
    revalidatePath("/app", "layout");
    return ok({ ...data, currency: data.currency as Currency });
  });
}

export async function updateStore(input: UpdateStoreInput): Promise<Result<Store>> {
  return guard("updateStore", async () => {
    const seller = await currentSeller();
    if (!seller) return err("UNAUTHENTICATED");
    if (seller.isDemo) return err("DEMO_LOCKED");
    const parsed = updateStoreSchema.safeParse(input);
    if (!parsed.success) return validationError(parsed.error);

    const { data, error } = await seller.db
      .from("stores")
      .update(parsed.data)
      .eq("owner_id", seller.userId)
      .select("id, name, slug, whatsapp, currency")
      .maybeSingle();
    if (error) return dbError("updateStore", error);
    if (!data) return err("STORE_REQUIRED");
    revalidatePath("/app", "layout");
    return ok({ ...data, currency: data.currency as Currency });
  });
}
