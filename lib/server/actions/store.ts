"use server";
import { revalidatePath } from "next/cache";
import type { Currency } from "@/lib/shared/constants";
import { ERROR_MESSAGES, err, ok, type Result } from "@/lib/shared/result";
import { createStoreSchema, type CreateStoreInput } from "@/lib/shared/schemas";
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
