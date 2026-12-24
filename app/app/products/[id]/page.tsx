import { redirect } from "next/navigation";
import { DetailScreen } from "@/components/product/detail-screen";
import { retryAiJob } from "@/lib/server/actions/ai";
import { adjustStock, deleteProduct, saveProduct, setProductStatus } from "@/lib/server/actions/products";
import { requireStore } from "../../require-store";
import { loadGarment } from "./load";

export default async function Page({ params, searchParams }: PageProps<"/app/products/[id]">) {
  const store = await requireStore();
  const { id } = await params;
  const { product, progress } = await loadGarment(id);
  if (product.status === "draft") redirect(`/app/products/${id}/review`);
  return (
    <DetailScreen
      product={product}
      progress={progress}
      store={store}
      justPublished={(await searchParams).published === "1"}
      saveProduct={saveProduct}
      setProductStatus={setProductStatus}
      adjustStock={adjustStock}
      deleteProduct={deleteProduct}
      retry={retryAiJob}
    />
  );
}
