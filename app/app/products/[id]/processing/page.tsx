import { ProcessingScreen } from "@/components/ai/processing-screen";
import { titled } from "@/lib/server/i18n";
import { retryAiJob } from "@/lib/server/actions/ai";
import { suggestionsEnabled } from "@/lib/server/env";
import { requireStore } from "../../../require-store";
import { loadProgress } from "../load";

export const generateMetadata = titled("processing");

export default async function Page({ params }: PageProps<"/app/products/[id]/processing">) {
  await requireStore();
  const { id } = await params;
  return (
    <ProcessingScreen initial={await loadProgress(id)} suggestions={suggestionsEnabled()} retry={retryAiJob} />
  );
}
