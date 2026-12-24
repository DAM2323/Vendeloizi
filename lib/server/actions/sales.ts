"use server";
import { revalidatePath } from "next/cache";
import { err, ok, type Result } from "@/lib/shared/result";
import { sellUnitSchema, undoSaleSchema, type SellUnitInput, type UndoSaleInput } from "@/lib/shared/schemas";
import { currentSeller } from "../auth";
import { dbError, guard, validationError } from "../errors";

// Demo visitors share one store: they may only take back what was just sold.
const DEMO_UNDO_WINDOW_MS = 10 * 60_000;

export async function sellUnit(input: SellUnitInput): Promise<Result<{ quantity: number }>> {
  return guard("sellUnit", async () => {
    const seller = await currentSeller();
    if (!seller) return err("UNAUTHENTICATED");
    const parsed = sellUnitSchema.safeParse(input);
    if (!parsed.success) return validationError(parsed.error);
    const { data, error } = await seller.db.rpc("sell_unit", {
      p_sale_id: parsed.data.saleId,
      p_variant_id: parsed.data.variantId,
    });
    if (error) return dbError("sellUnit", error);
    revalidatePath("/app", "layout");
    return ok({ quantity: data });
  });
}

/** quantity is null when the size no longer exists. */
export async function undoSale(input: UndoSaleInput): Promise<Result<{ quantity: number | null }>> {
  return guard("undoSale", async () => {
    const seller = await currentSeller();
    if (!seller) return err("UNAUTHENTICATED");
    const parsed = undoSaleSchema.safeParse(input);
    if (!parsed.success) return validationError(parsed.error);
    const { saleId } = parsed.data;

    if (seller.isDemo) {
      const sale = await seller.db.from("sales").select("sold_at").eq("id", saleId).maybeSingle();
      if (sale.error) return dbError("undoSale", sale.error);
      if (!sale.data) return err("NOT_FOUND");
      if (Date.now() - Date.parse(sale.data.sold_at) > DEMO_UNDO_WINDOW_MS) return err("DEMO_LOCKED");
    }

    const { data, error } = await seller.db.rpc("undo_sale", { p_sale_id: saleId });
    if (error) return dbError("undoSale", error);
    revalidatePath("/app", "layout");
    // The generated types do not say a function may return null.
    return ok({ quantity: data as number | null });
  });
}
