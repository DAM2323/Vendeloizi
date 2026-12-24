import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { OnboardingScreen } from "@/components/store/onboarding-screen";
import { createStore } from "@/lib/server/actions/store";
import { getSession } from "@/lib/server/queries";

export const metadata: Metadata = { title: "Create your store" };

export default async function Page() {
  const session = await getSession();
  if (!session) redirect("/login");
  if (session.store) redirect("/app");
  return <OnboardingScreen createStore={createStore} />;
}
