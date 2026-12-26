import { redirect } from "next/navigation";
import { DetailScreen } from "@/components/product/detail-screen";
import { requestModelView, retryAiJob } from "@/lib/server/actions/ai";
import { logOut } from "@/lib/server/actions/auth";
import { deleteProduct, saveProduct, setProductStatus } from "@/lib/server/actions/products";
import { titled } from "@/lib/server/i18n";
import { getModelViews } from "@/lib/server/queries";
import { loadGarment } from "../../../products/[id]/load";
import { requireStore } from "../../../require-store";
import { stockActions } from "../../stock-actions";

export const generateMetadata = titled("inventory");

export default async function Page({ params, searchParams }: PageProps<"/app/products/[id]">) {
  const { store, isDemo } = await requireStore();
  const { id } = await params;
  const [{ product, progress }, modelViews] = await Promise.all([loadGarment(id), getModelViews(id)]);
  if (product.status === "draft") redirect(`/app/products/${id}/review`);
  return (
    <DetailScreen
      product={product}
      progress={progress}
      // Without them the garment still opens: they are an extra.
      modelViews={modelViews.ok ? modelViews.data : null}
      store={store}
      isDemo={isDemo}
      justPublished={(await searchParams).published === "1"}
      saveProduct={saveProduct}
      setProductStatus={setProductStatus}
      stockActions={stockActions}
      deleteProduct={deleteProduct}
      logOut={logOut}
      requestModelView={requestModelView}
      retry={retryAiJob}
    />
  );
}
