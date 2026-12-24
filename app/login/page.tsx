import { redirect } from "next/navigation";
import { AuthScreen } from "@/components/auth/auth-screen";
import { titled } from "@/lib/server/i18n";
import { logIn } from "@/lib/server/actions/auth";
import { getSession } from "@/lib/server/queries";

export const generateMetadata = titled("login");

export default async function Page() {
  if (await getSession()) redirect("/app");
  return <AuthScreen mode="login" submit={logIn} />;
}
