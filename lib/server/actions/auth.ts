"use server";
import { revalidatePath } from "next/cache";
import { MESSAGES } from "@/lib/shared/messages";
import { err, ok, type Result } from "@/lib/shared/result";
import { loginSchema, signUpSchema, type LoginInput, type SignUpInput } from "@/lib/shared/schemas";
import { ownStore } from "../auth";
import { demoStoreSlug } from "../env";
import { dbError, guard, validationError } from "../errors";
import { logError } from "../log";
import { createAdminClient, createUserClient, type Db } from "../supabase";

const isRateLimit = (error: { status?: number; code?: string }) =>
  error.status === 429 || Boolean(error.code?.startsWith("over_"));

export async function signUp(input: SignUpInput): Promise<Result<{ needsEmailConfirmation: boolean }>> {
  return guard("signUp", async () => {
    const parsed = signUpSchema.safeParse(input);
    if (!parsed.success) return validationError(parsed.error);
    const db = await createUserClient();
    const { data, error } = await db.auth.signUp(parsed.data);
    if (error) {
      if (error.code === "user_already_exists" || error.code === "email_exists") return err("EMAIL_TAKEN");
      if (isRateLimit(error)) return err("AUTH_RATE_LIMITED");
      if (error.code === "weak_password") return err("VALIDATION", { password: MESSAGES.passwordWeak });
      logError("signUp", error);
      return err("INTERNAL");
    }
    // With email confirmation on, an existing account comes back as a user with no identities.
    if (!data.session && data.user?.identities?.length === 0) return err("EMAIL_TAKEN");
    revalidatePath("/app", "layout");
    return ok({ needsEmailConfirmation: !data.session });
  });
}

export async function logIn(input: LoginInput): Promise<Result<{ hasStore: boolean }>> {
  return guard("logIn", async () => {
    const parsed = loginSchema.safeParse(input);
    if (!parsed.success) return validationError(parsed.error);
    const db = await createUserClient();
    const { data, error } = await db.auth.signInWithPassword(parsed.data);
    if (error) {
      if (isRateLimit(error)) return err("AUTH_RATE_LIMITED");
      if (error.code === "invalid_credentials" || error.code === "email_not_confirmed") {
        return err("INVALID_CREDENTIALS");
      }
      logError("logIn", error);
      return err("INTERNAL");
    }
    const store = await ownStore({ db, userId: data.user.id });
    revalidatePath("/app", "layout");
    return ok({ hasStore: store !== null });
  });
}

// Each new link replaces the previous one, so visitors arriving together can collide.
const DEMO_ATTEMPTS = 8;

/** Signs the visitor in as the owner of the demo store, without sending any email. */
export async function enterDemo(): Promise<Result<null>> {
  return guard("enterDemo", async () => {
    const slug = demoStoreSlug();
    if (!slug) return err("DEMO_UNAVAILABLE");
    const admin = createAdminClient();
    const store = await admin.from("stores").select("owner_id").eq("slug", slug).maybeSingle();
    if (store.error) return dbError("enterDemo", store.error);
    if (!store.data) return err("DEMO_UNAVAILABLE");
    // The owner is looked up by id first: a link for an unknown address would create a user.
    const owner = await admin.auth.admin.getUserById(store.data.owner_id);
    const email = owner.data.user?.email;
    if (!email) return err("DEMO_UNAVAILABLE");

    const failure = await signInByLink(admin, await createUserClient(), email);
    if (failure) {
      if (isRateLimit(failure)) return err("AUTH_RATE_LIMITED");
      // Messages from the auth server are not logged: they can quote the address.
      logError("enterDemo", { name: failure.name, code: failure.code, message: "Demo sign-in failed." });
      return err("DEMO_UNAVAILABLE");
    }
    revalidatePath("/app", "layout");
    return ok(null);
  });
}

async function signInByLink(admin: Db, db: Db, email: string) {
  for (let attempt = 1; ; attempt++) {
    const link = await admin.auth.admin.generateLink({ type: "magiclink", email });
    const failure =
      link.error ??
      (await db.auth.verifyOtp({ token_hash: link.data.properties.hashed_token, type: "magiclink" })).error;
    if (!failure || isRateLimit(failure) || attempt === DEMO_ATTEMPTS) return failure;
    await new Promise((resolve) => setTimeout(resolve, Math.random() * 100 * attempt));
  }
}

export async function logOut(): Promise<Result<null>> {
  return guard("logOut", async () => {
    const db = await createUserClient();
    const { error } = await db.auth.signOut({ scope: "local" });
    if (error) {
      logError("logOut", error);
      return err("INTERNAL");
    }
    revalidatePath("/app", "layout");
    return ok(null);
  });
}
