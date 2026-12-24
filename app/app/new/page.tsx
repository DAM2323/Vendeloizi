import type { Metadata } from "next";
import { CaptureScreen } from "@/components/capture/capture-screen";
import { requireStore } from "../require-store";

export const metadata: Metadata = { title: "New garment" };

export default async function Page() {
  await requireStore();
  return <CaptureScreen />;
}
