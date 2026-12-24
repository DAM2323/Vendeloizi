import "server-only";
import { redirect } from "next/navigation";
import { currentSeller, ownStore } from "@/lib/server/auth";
import type { Store } from "@/lib/shared/types";

/** Sends visitors without a session or without a store where they need to go. */
export async function requireStore(): Promise<{ store: Store; isDemo: boolean }> {
  const seller = await currentSeller();
  if (!seller) redirect("/login");
  const store = await ownStore(seller);
  if (!store) redirect("/onboarding");
  return { store, isDemo: seller.isDemo };
}
