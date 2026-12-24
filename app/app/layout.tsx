import type { Metadata } from "next";
import type { ReactNode } from "react";
import { requireStore } from "./require-store";

export const metadata: Metadata = { title: "My garments", robots: { index: false } };

export default async function AppLayout({ children }: { children: ReactNode }) {
  await requireStore();
  return children;
}
