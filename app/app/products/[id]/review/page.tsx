import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { ReviewScreen } from "@/components/product/review-screen";
import { retryAiJob } from "@/lib/server/actions/ai";
import { deleteProduct, saveProduct } from "@/lib/server/actions/products";
import { requireStore } from "../../../require-store";
import { loadGarment } from "../load";

export const metadata: Metadata = { title: "Check and publish" };

export default async function Page({ params }: PageProps<"/app/products/[id]/review">) {
  const { store } = await requireStore();
  const { id } = await params;
  const { product, progress } = await loadGarment(id);
  if (product.status !== "draft") redirect(`/app/products/${id}`);
  return (
    <ReviewScreen
      product={product}
      progress={progress}
      currency={store.currency}
      saveProduct={saveProduct}
      deleteProduct={deleteProduct}
      retry={retryAiJob}
    />
  );
}
