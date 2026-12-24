import { redirect } from "next/navigation";
import { ReviewScreen } from "@/components/product/review-screen";
import { titled } from "@/lib/server/i18n";
import { retryAiJob } from "@/lib/server/actions/ai";
import { deleteProduct, saveProduct } from "@/lib/server/actions/products";
import { suggestionsEnabled } from "@/lib/server/env";
import { requireStore } from "../../../require-store";
import { loadGarment } from "../load";

export const generateMetadata = titled("review");

export default async function Page({ params }: PageProps<"/app/products/[id]/review">) {
  const { store } = await requireStore();
  const { id } = await params;
  const { product, progress } = await loadGarment(id);
  if (product.status !== "draft") redirect(`/app/products/${id}`);
  return (
    <ReviewScreen
      product={product}
      progress={progress}
      suggestions={suggestionsEnabled()}
      currency={store.currency}
      saveProduct={saveProduct}
      deleteProduct={deleteProduct}
      retry={retryAiJob}
    />
  );
}
