import { redirect } from "next/navigation";
import { AuthScreen } from "@/components/auth/auth-screen";
import { titled } from "@/lib/server/i18n";
import { signUp } from "@/lib/server/actions/auth";
import { getSession } from "@/lib/server/queries";

export const generateMetadata = titled("signup");

export default async function Page() {
  if (await getSession()) redirect("/app");
  return <AuthScreen mode="signup" submit={signUp} />;
}
