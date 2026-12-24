import "server-only";
import type { StockActions } from "@/components/inventory/use-stock";
import { adjustStock } from "@/lib/server/actions/products";
import { sellUnit, undoSale } from "@/lib/server/actions/sales";

export const stockActions: StockActions = { sellUnit, undoSale, adjustStock };
