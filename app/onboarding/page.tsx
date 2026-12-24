import { redirect } from "next/navigation";
import { OnboardingScreen } from "@/components/store/onboarding-screen";
import { titled } from "@/lib/server/i18n";
import { createStore } from "@/lib/server/actions/store";
import { getSession } from "@/lib/server/queries";

export const generateMetadata = titled("onboarding");

export default async function Page() {
  const session = await getSession();
  if (!session) redirect("/login");
  if (session.store) redirect("/app");
  return <OnboardingScreen createStore={createStore} />;
}
