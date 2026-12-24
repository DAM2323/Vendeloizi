import { CaptureScreen } from "@/components/capture/capture-screen";
import { requireStore } from "../require-store";
import { titled } from "@/lib/server/i18n";

export const generateMetadata = titled("capture");

export default async function Page() {
  await requireStore();
  return <CaptureScreen />;
}
