import { InventoryScreen } from "@/components/inventory/inventory-screen";
import { InventoryError } from "@/components/panel/errors";
import { logOut } from "@/lib/server/actions/auth";
import { deleteProduct, setProductStatus } from "@/lib/server/actions/products";
import { titled } from "@/lib/server/i18n";
import { listProducts } from "@/lib/server/queries";
import { inventoryFilterSchema } from "@/lib/shared/schemas";
import { requireStore } from "../../require-store";
import { stockActions } from "../stock-actions";

export const generateMetadata = titled("inventory");

export default async function Page({ searchParams }: PageProps<"/app/garments">) {
  const { store, isDemo } = await requireStore();
  const filter = inventoryFilterSchema.parse(await searchParams);
  const result = await listProducts(filter);
  if (!result.ok) return <InventoryError error={result.error} />;
  return (
    <InventoryScreen
      store={store}
      isDemo={isDemo}
      products={result.data.products}
      truncated={result.data.truncated}
      filter={filter}
      stockActions={stockActions}
      setProductStatus={setProductStatus}
      deleteProduct={deleteProduct}
      logOut={logOut}
    />
  );
}
