import type { ReactNode } from "react";
import { requireStore } from "./require-store";
import { titled } from "@/lib/server/i18n";

export const generateMetadata = titled("inventory", { robots: { index: false } });

export default async function AppLayout({ children }: { children: ReactNode }) {
  await requireStore();
  return children;
}
