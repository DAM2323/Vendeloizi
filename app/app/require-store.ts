import "server-only";
import { redirect } from "next/navigation";
import { cache } from "react";
import { currentSeller, ownStore } from "@/lib/server/auth";
import type { Store } from "@/lib/shared/types";

/** Sends visitors without a session or without a store where they need to go. Layouts and pages share one answer. */
export const requireStore = cache(async (): Promise<{ store: Store; isDemo: boolean }> => {
  const seller = await currentSeller();
  if (!seller) redirect("/login");
  const store = await ownStore(seller);
  if (!store) redirect("/onboarding");
  return { store, isDemo: seller.isDemo };
});
