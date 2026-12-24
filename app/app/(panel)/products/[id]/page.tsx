import { redirect } from "next/navigation";
import { DetailScreen } from "@/components/product/detail-screen";
import { retryAiJob } from "@/lib/server/actions/ai";
import { logOut } from "@/lib/server/actions/auth";
import { deleteProduct, saveProduct, setProductStatus } from "@/lib/server/actions/products";
import { titled } from "@/lib/server/i18n";
import { loadGarment } from "../../../products/[id]/load";
import { requireStore } from "../../../require-store";
import { stockActions } from "../../stock-actions";

export const generateMetadata = titled("inventory");

export default async function Page({ params, searchParams }: PageProps<"/app/products/[id]">) {
  const { store, isDemo } = await requireStore();
  const { id } = await params;
  const { product, progress } = await loadGarment(id);
  if (product.status === "draft") redirect(`/app/products/${id}/review`);
  return (
    <DetailScreen
      product={product}
      progress={progress}
      store={store}
      isDemo={isDemo}
      justPublished={(await searchParams).published === "1"}
      saveProduct={saveProduct}
      setProductStatus={setProductStatus}
      stockActions={stockActions}
      deleteProduct={deleteProduct}
      logOut={logOut}
      retry={retryAiJob}
    />
  );
}
