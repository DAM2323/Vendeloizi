"use server";
import { revalidatePath } from "next/cache";
import { err, ok, type Result } from "@/lib/shared/result";
import { loginSchema, signUpSchema, type LoginInput, type SignUpInput } from "@/lib/shared/schemas";
import { ownStore } from "../auth";
import { guard, validationError } from "../errors";
import { logError } from "../log";
import { createUserClient } from "../supabase";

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
      if (error.code === "weak_password") return err("VALIDATION", { password: "Choose a stronger password." });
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
    const store = await ownStore({ db, userId: data.user.id, email: data.user.email ?? "" });
    revalidatePath("/app", "layout");
    return ok({ hasStore: store !== null });
  });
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
