import "server-only";
import type { Currency } from "@/lib/shared/constants";
import type { Store } from "@/lib/shared/types";
import { DEFAULT_DEMO_STORE_SLUG, demoStoreSlug } from "./env";
import { logError } from "./log";
import { createUserClient, type Db } from "./supabase";

export type Seller = { db: Db; userId: string; email: string; isDemo: boolean };

/** null when signed out. getUser() verifies the token with the auth server. */
export async function currentSeller(): Promise<Seller | null> {
  const db = await createUserClient();
  const token = (await db.auth.getSession()).data.session?.access_token;
  if (!token) return null;
  const { data, error } = await db.auth.getUser(token);
  if (error || !data.user) return null;
  const userId = data.user.id;
  // A password proves it is the owner. Anything else on the demo store is a visitor.
  const isDemo = !signedInWithPassword(token) && (await ownsDemoStore(db, userId));
  return { db, userId, email: data.user.email ?? "", isDemo };
}

/** Reads the signed amr claim. Only call it with a token the auth server has accepted. */
function signedInWithPassword(token: string): boolean {
  try {
    const { amr } = JSON.parse(Buffer.from(token.split(".")[1], "base64url").toString("utf8"));
    return Array.isArray(amr) && amr.some((entry) => entry?.method === "password");
  } catch {
    return false;
  }
}

async function ownsDemoStore(db: Db, userId: string): Promise<boolean> {
  const { data, error } = await db.from("stores").select("slug").eq("owner_id", userId).maybeSingle();
  if (error) {
    logError("ownsDemoStore", error);
    throw new Error("Could not read the store.");
  }
  // Switching the demo off must not unlock visitors who are already signed in.
  return data?.slug === (demoStoreSlug() ?? DEFAULT_DEMO_STORE_SLUG);
}

export async function ownStore({ db, userId }: Pick<Seller, "db" | "userId">): Promise<Store | null> {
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
