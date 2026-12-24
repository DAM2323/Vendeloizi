import type { Metadata } from "next";
import { ProcessingScreen } from "@/components/ai/processing-screen";
import { retryAiJob } from "@/lib/server/actions/ai";
import { requireStore } from "../../../require-store";
import { loadProgress } from "../load";

export const metadata: Metadata = { title: "Getting it ready" };

export default async function Page({ params }: PageProps<"/app/products/[id]/processing">) {
  await requireStore();
  const { id } = await params;
  return <ProcessingScreen initial={await loadProgress(id)} retry={retryAiJob} />;
}
