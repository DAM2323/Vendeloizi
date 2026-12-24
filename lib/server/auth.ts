import "server-only";
import type { Currency } from "@/lib/shared/constants";
import type { Store } from "@/lib/shared/types";
import { logError } from "./log";
import { createUserClient, type Db } from "./supabase";

export type Seller = { db: Db; userId: string; email: string };

/** null when signed out. getUser() verifies the token with the auth server. */
export async function currentSeller(): Promise<Seller | null> {
  const db = await createUserClient();
  const { data, error } = await db.auth.getUser();
  if (error || !data.user) return null;
  return { db, userId: data.user.id, email: data.user.email ?? "" };
}

export async function ownStore({ db, userId }: Seller): Promise<Store | null> {
  const { data, error } = await db
    .from("stores")
    .select("id, name, slug, whatsapp, currency")
    .eq("owner_id", userId)
    .maybeSingle();
  if (error) {
    logError("ownStore", error);
    throw new Error("Could not read the store.");
  }
  return data ? { ...data, currency: data.currency as Currency } : null;
}
