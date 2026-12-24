import "server-only";
import { redirect } from "next/navigation";
import { getSession } from "@/lib/server/queries";
import type { Store } from "@/lib/shared/types";

/** Sends visitors without a session or without a store where they need to go. */
export async function requireStore(): Promise<Store> {
  const session = await getSession();
  if (!session) redirect("/login");
  if (!session.store) redirect("/onboarding");
  return session.store;
}
