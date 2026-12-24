import { InventoryError, InventoryScreen } from "@/components/inventory/inventory-screen";
import { logOut } from "@/lib/server/actions/auth";
import { adjustStock } from "@/lib/server/actions/products";
import { listProducts } from "@/lib/server/queries";
import { inventoryFilterSchema } from "@/lib/shared/schemas";
import { requireStore } from "../require-store";

export default async function Page({ searchParams }: PageProps<"/app">) {
  const { store, isDemo } = await requireStore();
  const filter = inventoryFilterSchema.parse(await searchParams);
  const result = await listProducts(filter);
  if (!result.ok) return <InventoryError store={store} error={result.error} />;
  return (
    <InventoryScreen
      store={store}
      isDemo={isDemo}
      products={result.data.products}
      truncated={result.data.truncated}
      filter={filter}
      adjustStock={adjustStock}
      logOut={logOut}
    />
  );
}
