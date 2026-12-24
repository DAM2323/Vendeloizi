import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { AuthScreen } from "@/components/auth/auth-screen";
import { signUp } from "@/lib/server/actions/auth";
import { getSession } from "@/lib/server/queries";

export const metadata: Metadata = { title: "Create your account" };

export default async function Page() {
  if (await getSession()) redirect("/app");
  return <AuthScreen mode="signup" submit={signUp} />;
}
